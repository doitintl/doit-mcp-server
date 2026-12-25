import { HttpResponse, http } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateTools } from "../../../src/tools/generated/generateTools.js";
import { loadGeneratedToolsSpec } from "../../../src/tools/generated/loadSpec.js";
import { COVERED_ENDPOINTS } from "../../../src/tools/handWrittenTools.js";
import { APPROVAL_GATED_DESCRIPTION } from "../../../src/utils/approval.js";
import { WRITE_GATED_SUMMARIES } from "../../../src/utils/toolsHandler.js";
import { createTestClient, getTextContent } from "../helpers.js";
import { mswServer } from "../setup.js";

// This suite intentionally uses `rawClient` to bypass the test helper's
// auto-confirm wrapper, so we can observe the two-phase approval envelope
// emitted by the server directly. `delete_alert` is a generated DELETE tool;
// every generated DELETE operation is write-gated (see generateTools.ts).
describe("Write-gated tool approval flow (stdio)", () => {
    let rawClient: { callTool: (p: { name: string; arguments: Record<string, unknown> }) => Promise<any> };
    let cleanup: () => Promise<void>;
    let deleteCalls: string[];

    beforeEach(async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        deleteCalls = [];
        mswServer.use(
            http.delete("https://api.doit.com/analytics/v1/alerts/:id", ({ params }) => {
                deleteCalls.push(String(params.id));
                return new HttpResponse(null, { status: 204 });
            })
        );
        ({ rawClient, cleanup } = await createTestClient());
    });

    afterEach(async () => {
        await cleanup();
        vi.restoreAllMocks();
    });

    it("lists confirm_action and describes the two-step flow on gated DELETE tools", async () => {
        const { client, cleanup: cleanupListed } = await createTestClient();
        try {
            const { tools } = await client.listTools();
            const confirm = tools.find((tool) => tool.name === "confirm_action");
            expect(confirm?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
            const gated = new Set([
                ...generateTools(loadGeneratedToolsSpec(), COVERED_ENDPOINTS)
                    .filter((tool) => tool.summary)
                    .map((tool) => tool.name),
                ...Object.keys(WRITE_GATED_SUMMARIES),
            ]);
            expect(gated).toContain("delete_alert");
            expect(gated).toContain("delete_datahub_events_by_filter");
            expect(gated).toContain("remove_cloud_connection");
            expect(gated).toContain("create_composer_recipe");
            for (const tool of tools) {
                expect(tool.description?.includes(APPROVAL_GATED_DESCRIPTION), tool.name).toBe(gated.has(tool.name));
            }
            expect(tools.filter((tool) => gated.has(tool.name))).toHaveLength(gated.size);
        } finally {
            await cleanupListed();
        }
    });

    it("confirms the saved target, not arguments sent with confirm_action", async () => {
        const staged = await rawClient.callTool({ name: "delete_alert", arguments: { id: "alert-1" } });
        const { approvalToken } = JSON.parse(getTextContent(staged));

        const confirmed = await rawClient.callTool({
            name: "confirm_action",
            arguments: { approvalToken: approvalToken, id: "alert-other" } as Record<string, unknown>,
        });

        expect(deleteCalls).toEqual(["alert-1"]);
        expect(confirmed.isError).not.toBe(true);
    });

    it("returns the original DELETE error after confirmation", async () => {
        mswServer.use(
            http.delete("https://api.doit.com/analytics/v1/alerts/missing", () =>
                HttpResponse.json({ error: "alert not found" }, { status: 404 })
            )
        );
        const staged = await rawClient.callTool({ name: "delete_alert", arguments: { id: "missing" } });
        const { approvalToken } = JSON.parse(getTextContent(staged));

        const confirmed = await rawClient.callTool({
            name: "confirm_action",
            arguments: { approvalToken: approvalToken },
        });

        expect(confirmed.isError).toBe(true);
        expect(getTextContent(confirmed)).toContain("404");
    });

    it("emits an approval_required envelope on the first call and does not hit the API", async () => {
        const result = await rawClient.callTool({ name: "delete_alert", arguments: { id: "alert-1" } });
        const body = JSON.parse(getTextContent(result));

        expect(body.status).toBe("approval_required");
        expect(body.approvalToken).toMatch(/^[0-9a-f-]{36}$/i);
        expect(body.summary).toBe(
            'Delete an alert (id="alert-1"). This cannot be undone: DELETE /analytics/v1/alerts/alert-1.'
        );
        expect(body.next).toContain("confirm_action");
        expect(deleteCalls).toEqual([]);
    });

    it("confirm_action with the minted token executes the staged DELETE", async () => {
        const first = await rawClient.callTool({ name: "delete_alert", arguments: { id: "alert-1" } });
        const { approvalToken } = JSON.parse(getTextContent(first));

        const second = await rawClient.callTool({
            name: "confirm_action",
            arguments: { approvalToken: approvalToken },
        });

        expect(second.isError).not.toBe(true);
        expect(deleteCalls).toEqual(["alert-1"]);
    });

    it("approval tokens are single-use — replaying a consumed token errors out", async () => {
        const first = await rawClient.callTool({ name: "delete_alert", arguments: { id: "alert-1" } });
        const { approvalToken } = JSON.parse(getTextContent(first));

        await rawClient.callTool({ name: "confirm_action", arguments: { approvalToken: approvalToken } });
        const replay = await rawClient.callTool({
            name: "confirm_action",
            arguments: { approvalToken: approvalToken },
        });

        expect(getTextContent(replay)).toContain("Approval token unknown or expired");
        expect(deleteCalls).toEqual(["alert-1"]);
    });

    it("confirm_action with an unknown token returns the canonical error", async () => {
        const result = await rawClient.callTool({
            name: "confirm_action",
            arguments: { approvalToken: "00000000-0000-0000-0000-000000000000" },
        });
        expect(getTextContent(result)).toContain("Approval token unknown or expired");
    });

    it("calling a write-gated tool twice mints two distinct tokens (idempotent on LLM misbehavior)", async () => {
        const r1 = await rawClient.callTool({ name: "delete_alert", arguments: { id: "alert-1" } });
        const r2 = await rawClient.callTool({ name: "delete_alert", arguments: { id: "alert-1" } });

        const t1 = JSON.parse(getTextContent(r1)).approvalToken;
        const t2 = JSON.parse(getTextContent(r2)).approvalToken;
        expect(t1).not.toBe(t2);
        expect(deleteCalls).toEqual([]);
    });

    it("stages destructive POST delete_datahub_events_by_filter with body details and runs only on confirm_action", async () => {
        let postCalls = 0;
        mswServer.use(
            http.post("https://api.doit.com/datahub/v1/events/delete", () => {
                postCalls += 1;
                return HttpResponse.json({ deleted: 3 });
            })
        );

        const staged = await rawClient.callTool({
            name: "delete_datahub_events_by_filter",
            arguments: {
                dataset: "Datadog",
                startTime: "2024-03-10T00:00:00Z",
                endTime: "2024-03-12T00:00:00Z",
            },
        });
        const envelope = JSON.parse(getTextContent(staged));
        expect(envelope.status).toBe("approval_required");
        expect(envelope.summary).toContain("POST /datahub/v1/events/delete with body");
        expect(envelope.summary).toContain('"dataset":"Datadog"');
        expect(postCalls).toBe(0);

        const confirmed = await rawClient.callTool({
            name: "confirm_action",
            arguments: { approvalToken: envelope.approvalToken },
        });
        expect(confirmed.isError).not.toBe(true);
        expect(postCalls).toBe(1);
    });

    describe("create_composer_recipe", () => {
        const stateFilter = {
            group: 0,
            conditions: [[{ negate: false, operator: "=", value: "running" }]],
            timespan: { relation: "last", value: 7, unit: "day" },
            unlistedField: "kept",
        };
        const body = {
            isPublic: false,
            recipe: {
                title: "Running EC2 instances",
                pillar: ["Operations"],
                query: {
                    instance: {
                        id: "instance",
                        title: "EC2 instance",
                        resourceClass: "awsEC2Instance",
                        filtersGroups: { id: 0, operator: "and", childrenGroups: [] },
                        properties: { "Instances[item]/State.Name": stateFilter },
                    },
                },
            },
        };
        let requests: { dryRun: string | null; body: unknown }[];

        beforeEach(() => {
            requests = [];
            mswServer.use(
                http.post("https://api.doit.com/insights/v2/recipes", async ({ request }) => {
                    const dryRun = new URL(request.url).searchParams.get("dryRun");
                    requests.push({ dryRun, body: await request.json() });
                    return HttpResponse.json(dryRun === "true" ? { valid: true } : { recipeId: "recipe-1" });
                })
            );
        });

        it("runs a dry run right away and sends every filter field", async () => {
            const result = await rawClient.callTool({
                name: "create_composer_recipe",
                arguments: { ...body, dryRun: true },
            });

            expect(result.isError).not.toBe(true);
            expect(getTextContent(result)).not.toContain("approval_required");
            expect(requests).toEqual([{ dryRun: "true", body }]);
        });

        it("saves only after confirm_action", async () => {
            const staged = await rawClient.callTool({ name: "create_composer_recipe", arguments: body });
            const envelope = JSON.parse(getTextContent(staged));

            expect(envelope.status).toBe("approval_required");
            expect(envelope.summary).toContain('"title":"Running EC2 instances"');
            expect(requests).toEqual([]);

            const confirmed = await rawClient.callTool({
                name: "confirm_action",
                arguments: { approvalToken: envelope.approvalToken },
            });

            expect(confirmed.isError).not.toBe(true);
            expect(requests).toHaveLength(1);
            expect(requests[0].dryRun).not.toBe("true");
            expect(requests[0].body).toEqual(body);
        });

        it("refuses dryRun as a string and sends nothing", async () => {
            const result = await rawClient.callTool({
                name: "create_composer_recipe",
                arguments: { ...body, dryRun: "true" },
            });

            expect(result.isError).toBe(true);
            expect(requests).toEqual([]);
        });

        it.each([
            ["a misspelled dryRun", { DryRun: true }],
            ["dryRun false", { dryRun: false }],
        ])("stages a save and sends nothing on the first call with %s", async (_label, flag) => {
            const staged = await rawClient.callTool({
                name: "create_composer_recipe",
                arguments: { ...body, ...flag },
            });
            const envelope = JSON.parse(getTextContent(staged));

            expect(envelope.status).toBe("approval_required");
            expect(envelope.summary).toMatch(/^Save a Composer recipe[ .]/);
            expect(requests).toEqual([]);
        });

        it("says a failed dry run can be tried again", async () => {
            mswServer.use(
                http.post("https://api.doit.com/insights/v2/recipes", () => new HttpResponse(null, { status: 503 }))
            );

            const result = await rawClient.callTool({
                name: "create_composer_recipe",
                arguments: { ...body, dryRun: true },
            });

            expect(result.isError).toBe(true);
            expect(getTextContent(result)).toContain("Try again later.");
            expect(getTextContent(result)).not.toContain("may already have been applied");
        });

        it("warns that a failed save may already have been applied", async () => {
            mswServer.use(
                http.post("https://api.doit.com/insights/v2/recipes", () => new HttpResponse(null, { status: 503 }))
            );
            const staged = await rawClient.callTool({ name: "create_composer_recipe", arguments: body });
            const { approvalToken } = JSON.parse(getTextContent(staged));

            const confirmed = await rawClient.callTool({ name: "confirm_action", arguments: { approvalToken } });

            expect(confirmed.isError).toBe(true);
            expect(getTextContent(confirmed)).toContain("The operation may already have been applied.");
        });
    });

    it("the auto-confirm test helper transparently completes a gated DELETE", async () => {
        const { client, cleanup: cleanupWrapped } = await createTestClient();
        try {
            const result = await client.callTool({ name: "delete_alert", arguments: { id: "alert-2" } });
            expect(result.isError).not.toBe(true);
            expect(deleteCalls).toEqual(["alert-2"]);
        } finally {
            await cleanupWrapped();
        }
    });
});
