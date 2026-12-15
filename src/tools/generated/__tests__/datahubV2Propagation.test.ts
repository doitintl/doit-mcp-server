import type { OpenAPIV3 } from "openapi-types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generatedToolsOpenApiSpec } from "../../../core.js";
import { COVERED_ENDPOINTS } from "../../handWrittenTools.js";
import { handleGeneratedOperationRequest } from "../callOperation.js";
import { generateTools } from "../generateTools.js";
import { loadGeneratedToolsSpec } from "../loadSpec.js";
import { mergeOpenApiSpecs } from "../mergeSpecs.js";
import { schemaToZod } from "../schemaToZod.js";

function buildDatahubV2Document(): OpenAPIV3.Document {
    const idempotencyKeyParam = {
        name: "Idempotency-Key",
        in: "header",
        required: true,
        schema: { type: "string", format: "uuid" },
    };
    const ifMatchParam = {
        name: "If-Match",
        in: "header",
        required: true,
        schema: { type: "string" },
    };
    const dryRunParam = {
        name: "dryRun",
        in: "query",
        required: false,
        schema: { type: "boolean" },
    };
    const integrationIdParam = {
        name: "id",
        in: "path",
        required: true,
        schema: { type: "string" },
    };

    return {
        openapi: "3.1.0",
        info: { title: "DataHub v2 Warehouse Integrations", version: "2.0.0" },
        tags: [{ name: "DataHub", description: "DataHub warehouse integrations." }],
        paths: {
            "/datahub/v2/warehouse-integrations": {
                get: {
                    operationId: "listDatahubWarehouseIntegrations",
                    summary: "List DataHub warehouse integrations",
                    tags: ["DataHub"],
                    parameters: [
                        { name: "maxResults", in: "query", schema: { type: "integer", minimum: 1, maximum: 250 } },
                        { name: "pageToken", in: "query", schema: { type: "string" } },
                        { name: "filter", in: "query", schema: { type: "string" } },
                        { name: "sortBy", in: "query", schema: { type: "string" } },
                        { name: "sortOrder", in: "query", schema: { type: "string", enum: ["asc", "desc"] } },
                        { name: "fields", in: "query", schema: { type: "string" } },
                    ],
                },
                post: {
                    operationId: "createDatahubWarehouseIntegration",
                    summary: "Create a DataHub warehouse integration",
                    tags: ["DataHub"],
                    parameters: [idempotencyKeyParam, dryRunParam],
                    requestBody: {
                        required: true,
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    additionalProperties: false,
                                    required: ["dataset", "warehouseType", "bigquery"],
                                    properties: {
                                        dataset: { type: "string", minLength: 1, maxLength: 128 },
                                        warehouseType: { type: "string", enum: ["bigquery"] },
                                        lookbackDays: { type: "integer", minimum: 1, maximum: 30 },
                                        runCadenceHours: { type: "integer", minimum: 1, maximum: 168 },
                                        bigquery: {
                                            type: "object",
                                            additionalProperties: false,
                                            required: ["projectId"],
                                            properties: {
                                                projectId: { type: "string", minLength: 1 },
                                                dataset: { type: "string", minLength: 1 },
                                                view: { type: "string", minLength: 1 },
                                                billingProjectId: { type: ["string", "null"] },
                                                connectionId: { type: ["string", "null"] },
                                                location: { type: ["string", "null"] },
                                                maxBytesBilled: { type: ["integer", "null"], minimum: 1 },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            },
            "/datahub/v2/warehouse-integrations/{id}": {
                parameters: [integrationIdParam],
                get: {
                    operationId: "getDatahubWarehouseIntegration",
                    summary: "Get a DataHub warehouse integration",
                    tags: ["DataHub"],
                    parameters: [{ name: "fields", in: "query", schema: { type: "string" } }],
                },
                patch: {
                    operationId: "updateDatahubWarehouseIntegration",
                    summary: "Update a DataHub warehouse integration",
                    tags: ["DataHub"],
                    parameters: [idempotencyKeyParam, ifMatchParam, dryRunParam],
                    requestBody: {
                        required: true,
                        content: {
                            "application/merge-patch+json": {
                                schema: {
                                    type: "object",
                                    additionalProperties: false,
                                    properties: {
                                        lookbackDays: { type: "integer", minimum: 1, maximum: 30 },
                                        runCadenceHours: { type: "integer", minimum: 1, maximum: 168 },
                                        bigquery: {
                                            type: ["object", "null"],
                                            additionalProperties: false,
                                            properties: {
                                                billingProjectId: { type: ["string", "null"] },
                                                connectionId: { type: ["string", "null"] },
                                                location: { type: ["string", "null"] },
                                                maxBytesBilled: { type: ["integer", "null"], minimum: 1 },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
                delete: {
                    operationId: "deleteDatahubWarehouseIntegration",
                    summary: "Delete a DataHub warehouse integration",
                    tags: ["DataHub"],
                    parameters: [idempotencyKeyParam, ifMatchParam, dryRunParam],
                },
            },
            "/datahub/v2/warehouse-integrations/{id}/actions/pause": {
                parameters: [integrationIdParam],
                post: {
                    operationId: "pauseDatahubWarehouseIntegration",
                    summary: "Pause a DataHub warehouse integration",
                    tags: ["DataHub"],
                    parameters: [idempotencyKeyParam, ifMatchParam, dryRunParam],
                },
            },
            "/datahub/v2/warehouse-integrations/{id}/actions/resume": {
                parameters: [integrationIdParam],
                post: {
                    operationId: "resumeDatahubWarehouseIntegration",
                    summary: "Resume a DataHub warehouse integration",
                    tags: ["DataHub"],
                    parameters: [idempotencyKeyParam, ifMatchParam, dryRunParam],
                },
            },
            "/datahub/v2/warehouse-integrations/{id}/actions/run": {
                parameters: [integrationIdParam],
                post: {
                    operationId: "runDatahubWarehouseIntegration",
                    summary: "Run a DataHub warehouse integration",
                    tags: ["DataHub"],
                    parameters: [idempotencyKeyParam, dryRunParam],
                },
            },
            "/datahub/v2/warehouse-integrations/{id}/actions/backfill": {
                parameters: [integrationIdParam],
                post: {
                    operationId: "backfillDatahubWarehouseIntegration",
                    summary: "Backfill a DataHub warehouse integration",
                    tags: ["DataHub"],
                    parameters: [idempotencyKeyParam, dryRunParam],
                    requestBody: {
                        required: true,
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    additionalProperties: false,
                                    required: ["startDate", "endDate"],
                                    properties: {
                                        startDate: { type: "string", format: "date" },
                                        endDate: { type: "string", format: "date" },
                                    },
                                },
                            },
                        },
                    },
                },
            },
            "/datahub/v2/operations/{id}": {
                get: {
                    operationId: "getDatahubOperation",
                    summary: "Get a DataHub operation",
                    tags: ["DataHub"],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
                },
            },
        },
    } as unknown as OpenAPIV3.Document;
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
});

describe("DataHub v2 OpenAPI 3.1.0 tool propagation (D1)", () => {
    const tools = generateTools(buildDatahubV2Document(), COVERED_ENDPOINTS);
    const byName = new Map(tools.map((tool) => [tool.name, tool]));

    it("generates all ten DataHub v2 warehouse integration and operation tools", () => {
        expect(tools.map((tool) => tool.name).sort()).toEqual([
            "backfill_datahub_warehouse_integration",
            "create_datahub_warehouse_integration",
            "delete_datahub_warehouse_integration",
            "get_datahub_operation",
            "get_datahub_warehouse_integration",
            "list_datahub_warehouse_integrations",
            "pause_datahub_warehouse_integration",
            "resume_datahub_warehouse_integration",
            "run_datahub_warehouse_integration",
            "update_datahub_warehouse_integration",
        ]);
    });

    it("preserves OpenAPI 3.1.0 nullable types and strict objects on PATCH merge-patch schemas", () => {
        const patchTool = byName.get("update_datahub_warehouse_integration");
        expect(patchTool).toBeDefined();
        expect(patchTool?.metadata.contentType).toBe("application/merge-patch+json");
        expect(patchTool?.metadata.headerParams).toEqual(["Idempotency-Key", "If-Match"]);

        const clearFields = patchTool?.zodSchema.safeParse({
            id: "int-123",
            "Idempotency-Key": "11111111-1111-4111-8111-111111111111",
            "If-Match": '"abc123def456"',
            dryRun: true,
            lookbackDays: 7,
            bigquery: {
                billingProjectId: null,
                location: "US",
                maxBytesBilled: null,
            },
        });
        expect(clearFields?.success).toBe(true);

        const wrongNestedType = patchTool?.zodSchema.safeParse({
            id: "int-123",
            "Idempotency-Key": "11111111-1111-4111-8111-111111111111",
            "If-Match": '"abc123def456"',
            bigquery: { maxBytesBilled: "ten-gb" },
        });
        expect(wrongNestedType?.success).toBe(false);

        const unknownNestedProp = patchTool?.zodSchema.safeParse({
            id: "int-123",
            "Idempotency-Key": "11111111-1111-4111-8111-111111111111",
            "If-Match": '"abc123def456"',
            bigquery: { projectId: "cannot-mutate-immutable" },
        });
        expect(unknownNestedProp?.success).toBe(false);
    });

    it("marks delete_datahub_warehouse_integration as approval-gated and preserves headers on PATCH calls", async () => {
        const deleteTool = byName.get("delete_datahub_warehouse_integration");
        expect(deleteTool?.summary).toBeDefined();
        expect(
            deleteTool?.summary?.({
                id: "int-123",
                "Idempotency-Key": "22222222-2222-4222-8222-222222222222",
                "If-Match": '"abc123def456"',
            })
        ).toContain("DELETE /datahub/v2/warehouse-integrations/int-123.");

        const patchTool = byName.get("update_datahub_warehouse_integration");
        if (!patchTool) throw new Error("Missing update tool");

        const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "int-123" }), { status: 200 }));
        vi.stubGlobal("fetch", fetchMock);

        await handleGeneratedOperationRequest(
            patchTool,
            {
                id: "int-123",
                "Idempotency-Key": "33333333-3333-4333-8333-333333333333",
                "If-Match": '"abc123def456"',
                dryRun: true,
                bigquery: { location: null },
            },
            "test-token"
        );

        const [url, init] = fetchMock.mock.calls[0];
        expect(new URL(url).pathname).toBe("/datahub/v2/warehouse-integrations/int-123");
        expect(new URL(url).searchParams.get("dryRun")).toBe("true");
        expect(init.method).toBe("PATCH");
        expect(init.headers["Content-Type"]).toBe("application/merge-patch+json");
        expect(init.headers["Idempotency-Key"]).toBe("33333333-3333-4333-8333-333333333333");
        expect(init.headers["If-Match"]).toBe('"abc123def456"');
        expect(JSON.parse(init.body)).toEqual({ bigquery: { location: null } });
    });

    it("handles OpenAPI 3.1 nullable enums and type-array edge cases in schemaToZod", () => {
        const nullableEnum = schemaToZod({ type: ["string", "null"], enum: ["active", "paused", null] });
        expect(nullableEnum.safeParse("active").success).toBe(true);
        expect(nullableEnum.safeParse(null).success).toBe(true);
        expect(nullableEnum.safeParse("invalid").success).toBe(false);

        const typelessNullableEnum = schemaToZod({ enum: ["a", "b", null] });
        expect(typelessNullableEnum.safeParse("a").success).toBe(true);
        expect(typelessNullableEnum.safeParse(null).success).toBe(true);
        expect(typelessNullableEnum.safeParse("c").success).toBe(false);

        const nullOnly = schemaToZod({ type: ["null"] });
        expect(nullOnly.safeParse(null).success).toBe(true);
        expect(nullOnly.safeParse("x").success).toBe(false);

        const emptyTypeArray = schemaToZod({ type: [] });
        expect(emptyTypeArray.safeParse("anything").success).toBe(true);

        const dupTypeArray = schemaToZod({ type: ["string", "string"] });
        expect(dupTypeArray.safeParse("ok").success).toBe(true);
        expect(dupTypeArray.safeParse(42).success).toBe(false);

        const multiType = schemaToZod({ type: ["string", "number"], description: "Union field" });
        expect(multiType.description).toBe("Union field");
        expect(multiType.safeParse("ok").success).toBe(true);
        expect(multiType.safeParse(42).success).toBe(true);
        expect(multiType.safeParse(true).success).toBe(false);
    });
});

describe("Bundled catalog DataHub v2 warehouse operations", () => {
    const requiredWarehouseTools = [
        "list_datahub_warehouse_integrations",
        "create_datahub_warehouse_integration",
        "get_datahub_warehouse_integration",
        "update_datahub_warehouse_integration",
        "delete_datahub_warehouse_integration",
        "pause_datahub_warehouse_integration",
        "resume_datahub_warehouse_integration",
        "run_datahub_warehouse_integration",
        "backfill_datahub_warehouse_integration",
        "get_datahub_operation",
    ];

    it.each([
        ["stdio loadGeneratedToolsSpec()", loadGeneratedToolsSpec()],
        ["/core generatedToolsOpenApiSpec", generatedToolsOpenApiSpec],
    ])("exposes all 10 DataHub v2 tools referenced by doit-datahub-onboarding in %s", (_label, spec) => {
        const tools = generateTools(spec, COVERED_ENDPOINTS);
        const byName = new Map(tools.map((tool) => [tool.name, tool]));

        for (const name of requiredWarehouseTools) {
            expect(byName.has(name), `missing bundled tool ${name}`).toBe(true);
        }

        expect(byName.get("list_datahub_warehouse_integrations")?.annotations?.readOnlyHint).toBe(true);
        expect(byName.get("get_datahub_warehouse_integration")?.annotations?.readOnlyHint).toBe(true);
        expect(byName.get("get_datahub_operation")?.annotations?.readOnlyHint).toBe(true);
        const deleteTool = byName.get("delete_datahub_warehouse_integration");
        expect(deleteTool?.annotations?.destructiveHint).toBe(true);
        expect(typeof deleteTool?.summary).toBe("function");
        expect(byName.get("update_datahub_warehouse_integration")?.metadata.contentType).toBe(
            "application/merge-patch+json"
        );
    });

    it("mergeOpenApiSpecs merges disjoint paths/tags and rejects duplicate paths", () => {
        const base: OpenAPIV3.Document = {
            openapi: "3.0.1",
            info: { title: "Base", version: "v1" },
            tags: [{ name: "DataHub" }],
            paths: { "/datahub/v1/datasets": { get: { responses: {} } } },
        };
        const overlay: OpenAPIV3.Document = {
            openapi: "3.1.0",
            info: { title: "Overlay", version: "v2" },
            tags: [{ name: "datahub" }, { name: "Warehouse Integrations" }],
            paths: { "/datahub/v2/warehouse-integrations": { get: { responses: {} } } },
        };

        const merged = mergeOpenApiSpecs(base, overlay);
        expect(Object.keys(merged.paths)).toEqual(["/datahub/v1/datasets", "/datahub/v2/warehouse-integrations"]);
        expect(merged.tags?.map((t) => t.name)).toEqual(["DataHub", "Warehouse Integrations"]);

        expect(() => mergeOpenApiSpecs(base, base)).toThrow("Duplicate OpenAPI path template");
    });
});
