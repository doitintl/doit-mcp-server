import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

const SERVER_ENTRY = fileURLToPath(new URL("../../../dist/index.js", import.meta.url));
const text = (result: any) => result.content.find((part: any) => part.type === "text")?.text ?? "";
const awsScope = { provider: "aws", kind: "aws_account", accountId: "123456789012" };

describe.skipIf(!existsSync(SERVER_ENTRY) && !process.env.CI)("built Cloud Connect lifecycle", () => {
    let api: Server;
    let client: Client;
    let records: Map<string, any>;
    let requestCount: number;
    let encoding: "identity" | "gzip" | "br";
    beforeEach(async () => {
        encoding = "identity";
        records = new Map();
        requestCount = 0;
        api = createServer(async (req, res) => {
            const requestId = `fixture-${++requestCount}`;
            let raw = "";
            for await (const chunk of req) raw += chunk;
            const body = raw ? JSON.parse(raw) : {};
            const url = new URL(req.url ?? "/", "http://localhost");
            const reply = (status: number, data: any, etag?: string, extraHeaders: Record<string, string> = {}) => {
                res.writeHead(status, {
                    "Content-Type": status >= 400 ? "application/problem+json" : "application/json",
                    "Request-Id": requestId,
                    ...(etag ? { ETag: encoding === "identity" ? etag : `W/${etag}` } : {}),
                    ...(status !== 204 && encoding !== "identity" ? { "Content-Encoding": encoding } : {}),
                    ...extraHeaders,
                });
                if (status === 204) return res.end();
                const payload = Buffer.from(JSON.stringify(data));
                res.end(
                    encoding === "gzip" ? gzipSync(payload) : encoding === "br" ? brotliCompressSync(payload) : payload
                );
            };
            const problem = (status: number, code: string) =>
                reply(status, {
                    type: `https://developer.doit.com/errors/${code}`,
                    title: code,
                    status,
                    detail: code,
                    instance: `https://api.doit.com/requests/${requestId}`,
                    code,
                    retryable: false,
                });
            if (
                req.headers.authorization !== "Bearer disposable-fixture-key" ||
                req.headers["x-tenant-id"] !== "fixture-customer"
            )
                return problem(401, "unauthorized");
            if (!url.pathname.startsWith("/onboarding/v2/cloud-connect/")) return problem(404, "wrong_route");
            const parts = url.pathname.split("/").slice(4);
            const provider = parts[0];
            const family = parts[1];
            const id = decodeURIComponent(parts[2] ?? "");
            if (provider !== "aws") return problem(404, "wrong_provider");
            if (family === "requirements")
                return reply(200, {
                    catalogVersion: "fixture-current",
                    scopeKind: body.scopeKind,
                    ...(body.accountId ? { accountId: body.accountId } : {}),
                    ...(body.managementAccountId ? { managementAccountId: body.managementAccountId } : {}),
                    ...(body.targetId ? { targetId: body.targetId } : {}),
                    features: (body.featureIds ?? ["core"]).map((featureId: string) => ({
                        id: featureId,
                        status: "available",
                        requirementsSatisfied: !!body.featureIds,
                    })),
                    artifacts:
                        body.scopeKind === "aws_organization"
                            ? [
                                  {
                                      artifactId: "aws-cloudformation-organization",
                                      kind: "cloudformation",
                                      registration: "callback",
                                      requirementsSatisfied: !!body.featureIds,
                                      entrypoint: "management.yml",
                                      files: [
                                          {
                                              path: "management.yml",
                                              url: "https://example.com/management.yml",
                                              sha256: "1".repeat(64),
                                          },
                                          {
                                              path: "member.yml",
                                              url: "https://example.com/member.yml",
                                              sha256: "2".repeat(64),
                                          },
                                      ],
                                      parameters: body.featureIds
                                          ? {
                                                DeploymentTargetID: body.targetId,
                                                SourceTemplateURL: "https://example.com/member.yml",
                                            }
                                          : {},
                                  },
                              ]
                            : [
                                  {
                                      artifactId: "fixture-controller",
                                      registration: "manual",
                                      requirementsSatisfied: !!body.featureIds,
                                  },
                              ],
                });
            if (family !== "accounts") return problem(404, "wrong_collection");
            if (parts[3] === "actions" && parts[4] === "verify")
                return reply(200, {
                    catalogVersion: "fixture-current",
                    connectionRevision: records.get(id)?.revision,
                    authentication: { status: "passed" },
                    checks: [
                        {
                            featureId: "core",
                            kind: "feature_health_check",
                            status: "passed",
                            coverage: { complete: true, truncated: false, sampledResources: [] },
                        },
                    ],
                    recorded: true,
                });
            if (req.method === "GET") {
                if (!id) return reply(200, { items: [...records.values()], pageToken: null });
                const record = records.get(id);
                return record ? reply(200, record, record.etag) : problem(404, "not_found");
            }
            if (!req.headers["idempotency-key"]) return problem(400, "idempotency_key_required");
            const catalogVersionHeader = req.headers["if-catalog-version"];
            if (body.catalogVersion !== undefined) return problem(400, "malformed_request");
            if (catalogVersionHeader && catalogVersionHeader !== "fixture-current")
                return problem(409, "onboarding.catalog_version_stale");
            if (req.method !== "POST") {
                if (!records.has(id)) return problem(404, "not_found");
                if (!req.headers["if-match"]) return problem(428, "precondition_required");
                if (req.headers["if-match"] !== records.get(id).etag) return problem(412, "precondition_failed");
            }
            if (req.method === "PATCH" && req.headers["content-type"] !== "application/merge-patch+json")
                return problem(415, "unsupported_media_type");
            if (url.searchParams.get("dryRun") === "true") {
                if (req.method === "POST") {
                    return reply(
                        200,
                        {
                            id: null,
                            etag: null,
                            revision: null,
                            accountId: body.accountId,
                            roleArn: body.roleArn,
                            featureIds: body.featureIds,
                            ...(body.featureInputs ? { featureInputs: body.featureInputs } : {}),
                            catalogVersion:
                                typeof catalogVersionHeader === "string" ? catalogVersionHeader : "fixture-current",
                            baselineChecks: { status: "not_checked" },
                            followUps: [],
                        },
                        undefined,
                        { "X-Dry-Run": "true" }
                    );
                }
                if (req.method === "PATCH") {
                    const current = records.get(id);
                    return reply(
                        200,
                        {
                            ...current,
                            featureIds: body.featureIds ?? current.featureIds,
                            featureInputs: body.featureInputs ?? current.featureInputs,
                        },
                        current.etag,
                        { "X-Dry-Run": "true" }
                    );
                }
                return reply(
                    200,
                    {
                        operation: "delete",
                        wouldApply: true,
                        preconditions: [{ kind: "aws_account_associated", status: "satisfied" }],
                        plannedFollowUps: [
                            {
                                featureId: "real-time-data",
                                kind: "deconfigure_cloudtrail_bucket",
                                status: "would_run",
                            },
                        ],
                        cloudCleanup: {
                            scope: "doit_only",
                            resources: [
                                {
                                    kind: "aws_iam_role",
                                    disposition: "review_before_remove",
                                    resource: "arn:aws:iam::123456789012:role/fixture",
                                },
                            ],
                        },
                        findings: [],
                    },
                    undefined,
                    { "X-Dry-Run": "true" }
                );
            }
            if (req.method === "POST") {
                const connectionId = "amazon-web-services-fixture";
                if (records.has(connectionId)) return problem(409, "onboarding.connection_exists");
                const record = {
                    id: connectionId,
                    etag: '"1.fixture"',
                    revision: "1",
                    accountId: body.accountId,
                    roleArn: body.roleArn,
                    featureIds: body.featureIds,
                    followUps: [{ featureId: "core", kind: "fixture", status: "succeeded" }],
                };
                records.set(connectionId, record);
                return reply(201, record, record.etag);
            }
            if (req.method === "PATCH") {
                const current = records.get(id);
                const record = {
                    ...current,
                    revision: "2",
                    etag: '"2.fixture"',
                    featureIds: body.featureIds ?? current.featureIds,
                };
                records.set(id, record);
                return reply(200, record, record.etag);
            }
            if (req.method === "DELETE") {
                if (url.searchParams.get("cleanupScope") !== "doit_only") return problem(400, "cleanup_scope_required");
                records.delete(id);
                return reply(204, undefined);
            }
            return problem(405, "unsupported");
        });
        await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));
        const address = api.address();
        if (!address || typeof address === "string") throw new Error("Fixture did not start");
        client = new Client(
            { name: "cloud-connect-fixture", version: "1" },
            {
                capabilities: { extensions: { "io.modelcontextprotocol/skills": {} } },
                versionNegotiation: { mode: { pin: "2026-07-28" } },
            }
        );
        await client.connect(
            new StdioClientTransport({
                command: process.execPath,
                args: [SERVER_ENTRY],
                cwd: tmpdir(),
                stderr: "ignore",
                env: {
                    DOIT_API_KEY: "disposable-fixture-key",
                    DOIT_API_BASE: `http://127.0.0.1:${address.port}`,
                    CUSTOMER_CONTEXT: "fixture-customer",
                },
            })
        );
    });
    afterEach(async () => {
        await client?.close();
        await new Promise<void>((resolve, reject) => api.close((error) => (error ? reject(error) : resolve())));
    });

    it("preserves flat organization artifact files through the packaged MCP server", async () => {
        const orgScope = {
            provider: "aws",
            kind: "aws_organization",
            managementAccountId: "123456789012",
            targetId: "ou-ab12-cdef3456",
        };
        const discovery = await client.callTool({
            name: "get_cloud_connect_requirements",
            arguments: { scope: orgScope },
        });
        expect(discovery.isError, text(discovery)).not.toBe(true);
        expect(JSON.parse(text(discovery)).artifacts[0]).toMatchObject({
            requirementsSatisfied: false,
            parameters: {},
        });
        const result = await client.callTool({
            name: "get_cloud_connect_requirements",
            arguments: { scope: orgScope, featureIds: ["core", "quotas"] },
        });
        expect(result.isError, text(result)).not.toBe(true);
        const artifact = JSON.parse(text(result)).artifacts[0];
        expect(artifact).toEqual({
            artifactId: "aws-cloudformation-organization",
            kind: "cloudformation",
            registration: "callback",
            requirementsSatisfied: true,
            entrypoint: "management.yml",
            files: [
                {
                    path: "management.yml",
                    url: "https://example.com/management.yml",
                    sha256: "1".repeat(64),
                },
                {
                    path: "member.yml",
                    url: "https://example.com/member.yml",
                    sha256: "2".repeat(64),
                },
            ],
            parameters: {
                DeploymentTargetID: orgScope.targetId,
                SourceTemplateURL: "https://example.com/member.yml",
            },
        });
        expect(artifact.parameters.SourceTemplateURL).toBe(
            artifact.files.find((file: { path: string }) => file.path === "member.yml").url
        );
        const calls = requestCount;
        const rejected = await client.callTool({
            name: "register_cloud_connection",
            arguments: {
                provider: "aws",
                accountId: "123456789012",
                roleArn: "arn:aws:iam::123456789012:role/fixture",
                targetId: orgScope.targetId,
                featureIds: ["core"],
            },
        });
        expect(rejected.isError).toBe(true);
        expect(requestCount).toBe(calls);
        expect(records.size).toBe(0);
    });

    it.each(["identity", "gzip", "br"] as const)("round-trips connection etags with %s responses", async (value) => {
        encoding = value;
        const call = async (name: string, args: any) => {
            const result = await client.callTool({ name, arguments: args });
            expect(result.isError, text(result)).not.toBe(true);
            return JSON.parse(text(result));
        };
        const failure = async (name: string, args: any) => {
            const result = await client.callTool({ name, arguments: args });
            expect(result.isError).toBe(true);
            return JSON.parse(text(result));
        };
        const discovery = await call("get_cloud_connect_requirements", { scope: awsScope });
        expect(discovery.artifacts[0].requirementsSatisfied).toBe(false);
        const requirements = await call("get_cloud_connect_requirements", { scope: awsScope, featureIds: ["core"] });
        expect(requirements.artifacts[0]).toMatchObject({ registration: "manual", requirementsSatisfied: true });
        const registration = {
            provider: "aws",
            accountId: "123456789012",
            roleArn: "arn:aws:iam::123456789012:role/fixture",
            featureIds: ["core"],
            catalogVersion: requirements.catalogVersion,
        };
        const createPreview = await call("dry_run_cloud_connection_change", { operation: "register", ...registration });
        expect(createPreview).toMatchObject({
            dryRun: true,
            id: null,
            etag: null,
            revision: null,
            accountId: "123456789012",
            featureIds: ["core"],
        });
        expect(records.size).toBe(0);
        const connection = await call("register_cloud_connection", registration);
        expect(connection.idempotencyKey).toBeTruthy();
        const duplicate = await failure("register_cloud_connection", registration);
        expect(duplicate).toMatchObject({ status: 409, code: "onboarding.connection_exists" });
        expect(records.size).toBe(1);
        const read = await call("get_cloud_connection", { provider: "aws", connectionId: connection.id });
        expect(read.etag).toBe('"1.fixture"');
        expect(read.etag).toBe(connection.etag);
        expect(read.accountId).toBe("123456789012");
        expect(read.featureIds).toEqual(["core"]);
        const listed = await call("list_cloud_connections", { scope: awsScope, featureId: "core" });
        expect(listed.items).toHaveLength(1);
        const patch = {
            provider: "aws",
            connectionId: connection.id,
            expectedEtag: read.etag,
            catalogVersion: requirements.catalogVersion,
            featureIds: ["core", "quotas"],
        };
        const projected = await call("dry_run_cloud_connection_change", { operation: "update", ...patch });
        expect(projected.dryRun).toBe(true);
        expect(projected.featureIds).toEqual(["core", "quotas"]);
        const changed = await call("update_cloud_connection", patch);
        expect(changed.etag).toBe('"2.fixture"');
        const stale = await failure("update_cloud_connection", patch);
        expect(stale).toMatchObject({ status: 412, code: "precondition_failed", requestId: expect.any(String) });
        const verified = await call("verify_cloud_connect", { provider: "aws", connectionId: connection.id });
        expect(verified.checks[0].coverage.complete).toBe(true);
        const remove = {
            provider: "aws",
            connectionId: connection.id,
            expectedEtag: changed.etag,
            cleanupScope: "doit_only",
        };
        const preview = await call("dry_run_cloud_connection_change", { operation: "remove", ...remove });
        expect(preview.dryRun).toBe(true);
        expect(preview.operation).toBe("delete");
        expect(preview.plannedFollowUps).toHaveLength(1);
        expect(preview.cloudCleanup.resources).toHaveLength(1);
        expect(records.size).toBe(1);
        const stagedRemove = await call("remove_cloud_connection", remove);
        expect(stagedRemove).toMatchObject({ status: "approval_required", approvalToken: expect.any(String) });
        expect(stagedRemove.summary).toContain(connection.id);
        expect(records.size).toBe(1);
        expect(await call("confirm_action", { approvalToken: stagedRemove.approvalToken })).toMatchObject({
            deleted: true,
        });
        expect((await call("list_cloud_connections", { scope: awsScope })).items).toEqual([]);
    });

    it("serves the Skills extension manifest and prompt with digest-verifiable resources", async () => {
        const listed = await client.request({ method: "skills/list", params: {} }, z.any());
        const skill = listed.skills.find(
            (entry: { uri: string }) => entry.uri === "skill://doit-cloud-connect/SKILL.md"
        );
        expect(skill).toBeDefined();
        const fetched = await client.request({ method: "skills/get", params: { uri: skill.uri } }, z.any());
        expect((fetched as any).skill).toEqual(skill);
        for (const resource of skill.resources) {
            const response = await client.readResource({ uri: resource.uri });
            const raw = Buffer.from((response.contents[0] as any).text);
            expect(`sha256:${createHash("sha256").update(raw).digest("hex")}`).toBe(resource.digest);
            expect(raw.length).toBe(resource.size);
        }
        const prompt = await client.getPrompt({ name: "connect_cloud" });
        expect(JSON.stringify(prompt)).toContain("skill://doit-cloud-connect/references/aws.md");
        expect(requestCount).toBe(0);
    });
});
