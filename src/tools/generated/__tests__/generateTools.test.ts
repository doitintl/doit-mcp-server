import type { OpenAPIV3 } from "openapi-types";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { APPROVAL_GATED_DESCRIPTION } from "../../../utils/approval.js";
import { COVERED_ENDPOINTS } from "../../handWrittenTools.js";
import { generateTools } from "../generateTools.js";
import { loadGeneratedToolsSpec } from "../loadSpec.js";

function buildDocument(overrides: Partial<OpenAPIV3.Document> = {}): OpenAPIV3.Document {
    return {
        openapi: "3.0.1",
        info: { title: "test", version: "1.0.0" },
        paths: {},
        ...overrides,
    } as unknown as OpenAPIV3.Document;
}

describe("generateTools", () => {
    it("skips operations already covered by a hand-written tool", () => {
        const document = buildDocument({
            paths: {
                "/analytics/v1/alerts": {
                    get: { operationId: "listAlerts" },
                },
            } as unknown as OpenAPIV3.Document["paths"],
        });

        expect(generateTools(document, new Set(["get:/analytics/v1/alerts"]))).toHaveLength(0);
    });

    it("skips operations covered by a hand-written tool even when path param casing differs", () => {
        const document = buildDocument({
            paths: {
                "/core/v1/cloudconnect/aws/accounts/{accountID}": {
                    get: { operationId: "getAwsAccount" },
                },
            } as unknown as OpenAPIV3.Document["paths"],
        });

        expect(generateTools(document, new Set(["get:/core/v1/cloudconnect/aws/accounts/{accountid}"]))).toHaveLength(
            0
        );
    });

    it("collects header parameters into the schema and metadata", () => {
        const document = buildDocument({
            paths: {
                "/iam/v1/users/{id}/actions/resend": {
                    post: {
                        operationId: "resendUserInvite",
                        parameters: [
                            {
                                name: "id",
                                in: "path",
                                required: true,
                                schema: { type: "string" },
                            },
                            {
                                name: "Idempotency-Key",
                                in: "header",
                                required: true,
                                schema: { type: "string" },
                            },
                        ],
                    },
                },
            } as unknown as OpenAPIV3.Document["paths"],
        });

        const [tool] = generateTools(document, new Set());
        expect(tool.metadata.headerParams).toEqual(["Idempotency-Key"]);
        expect(tool.zodSchema.shape["Idempotency-Key"]).toBeDefined();
    });

    it("strips X-Tenant-Id header parameters so customerContext is the single tenant selector", () => {
        const document = buildDocument({
            paths: {
                "/analytics/v1/widgets": {
                    get: {
                        operationId: "listWidgets",
                        parameters: [
                            { name: "X-Tenant-Id", in: "header", required: false, schema: { type: "string" } },
                            { name: "Idempotency-Key", in: "header", required: false, schema: { type: "string" } },
                        ],
                    },
                },
            } as unknown as OpenAPIV3.Document["paths"],
        });

        const [tool] = generateTools(document, new Set());
        expect(tool.metadata.headerParams).toEqual(["Idempotency-Key"]);
        expect(tool.zodSchema.shape["X-Tenant-Id"]).toBeUndefined();
        expect(tool.zodSchema.shape.customerContext).toBeDefined();

        const bundledTools = generateTools(loadGeneratedToolsSpec(), COVERED_ENDPOINTS);
        for (const bundled of bundledTools) {
            expect(
                bundled.metadata.headerParams.some((name) => name.toLowerCase() === "x-tenant-id"),
                bundled.name
            ).toBe(false);
            expect(
                Object.keys(bundled.zodSchema.shape).some((name) => name.toLowerCase() === "x-tenant-id"),
                bundled.name
            ).toBe(false);
        }
    });

    it("keeps parameter descriptions on path, query and header inputs", () => {
        const document = buildDocument({
            paths: {
                "/analytics/v1/things/{id}": {
                    get: {
                        operationId: "listThings",
                        parameters: [
                            {
                                name: "id",
                                in: "path",
                                required: true,
                                description: "Thing ID.",
                                schema: { type: "string" },
                            },
                            {
                                name: "filter",
                                in: "query",
                                description: "key:value pairs joined by |.",
                                schema: { type: "string", description: "Schema-level text." },
                            },
                            {
                                name: "sortBy",
                                in: "query",
                                schema: { type: "string", description: "Schema-level only." },
                            },
                            { name: "X-Trace", in: "header", description: "Trace header.", schema: { type: "string" } },
                            { name: "plain", in: "query", schema: { type: "string" } },
                        ],
                    },
                },
            } as unknown as OpenAPIV3.Document["paths"],
        });

        const [tool] = generateTools(document, new Set());
        const properties = (
            z.toJSONSchema(tool.zodSchema, { io: "input" }) as { properties: Record<string, { description?: string }> }
        ).properties;

        expect(properties.id.description).toBe("Thing ID.");
        // The parameter's own description wins over its schema's.
        expect(properties.filter.description).toBe("key:value pairs joined by |.");
        expect(properties.sortBy.description).toBe("Schema-level only.");
        expect(properties["X-Trace"].description).toBe("Trace header.");
        expect(properties.plain.description).toBeUndefined();
    });

    it("describes the filter of list_commitments from the bundled spec", () => {
        const tool = generateTools(loadGeneratedToolsSpec(), COVERED_ENDPOINTS).find(
            (t) => t.name === "list_commitments"
        );
        if (!tool) throw new Error("list_commitments is not generated");
        const properties = (
            z.toJSONSchema(tool.zodSchema, { io: "input" }) as { properties: Record<string, { description?: string }> }
        ).properties;

        expect(properties.filter.description).toBeTruthy();
        expect(properties.maxResults.description).toBeTruthy();
    });

    it("generates a snake_case tool name from operationId with path/query params", () => {
        const document = buildDocument({
            tags: [{ name: "Widgets", description: "Widget operations." }],
            paths: {
                "/widgets/{id}": {
                    get: {
                        operationId: "getWidget",
                        summary: "Get a widget",
                        tags: ["Widgets"],
                        parameters: [
                            {
                                name: "id",
                                in: "path",
                                required: true,
                                schema: { type: "string" },
                            },
                            {
                                name: "pageToken",
                                in: "query",
                                required: false,
                                schema: { type: "string" },
                            },
                        ],
                    },
                },
            } as unknown as OpenAPIV3.Document["paths"],
        });

        const tools = generateTools(document, new Set());
        expect(tools).toHaveLength(1);
        const [tool] = tools;
        expect(tool.name).toBe("get_widget");
        expect(tool.description).toContain("Widget operations.");
        expect(tool.description).toContain("paginated");
        expect(tool.metadata.pathParams).toEqual(["id"]);
        expect(tool.metadata.queryParams).toEqual(["pageToken", "customerContext"]);
        expect(tool.annotations.readOnlyHint).toBe(true);
        expect(tool.annotations.destructiveHint).toBe(false);
        expect(tool.zodSchema.shape.id).toBeDefined();
        expect(tool.zodSchema.shape.pageToken).toBeDefined();
        expect(tool.zodSchema.shape.customerContext).toBeDefined();
    });

    it("derives a fallback name and marks non-GET methods as destructive", () => {
        const document = buildDocument({
            paths: {
                "/widgets": {
                    post: {
                        requestBody: {
                            content: {
                                "application/json": {
                                    schema: {
                                        type: "object",
                                        properties: { name: { type: "string" } },
                                        required: ["name"],
                                    },
                                },
                            },
                        },
                    },
                },
            } as unknown as OpenAPIV3.Document["paths"],
        });

        const tools = generateTools(document, new Set());
        expect(tools).toHaveLength(1);
        const [tool] = tools;
        expect(tool.name).toBe("post_widgets");
        expect(tool.annotations.readOnlyHint).toBe(false);
        expect(tool.annotations.destructiveHint).toBe(true);
        expect(tool.securitySchemes[0].scopes).toEqual(["read_data", "write_data"]);
        expect(tool.zodSchema.shape.name).toBeDefined();
    });

    it("attaches an approval summary to DELETE operations only", () => {
        const document = buildDocument({
            paths: {
                "/widgets/{id}": {
                    delete: {
                        operationId: "deleteWidget",
                        summary: "Delete a widget",
                        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
                    },
                    put: {
                        operationId: "updateWidget",
                        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
                    },
                },
            } as unknown as OpenAPIV3.Document["paths"],
        });

        const tools = generateTools(document, new Set());
        const deleteTool = tools.find((tool) => tool.name === "delete_widget");
        const updateTool = tools.find((tool) => tool.name === "update_widget");

        expect(updateTool?.summary).toBeUndefined();
        expect(deleteTool?.summary).toBeDefined();
        expect(deleteTool?.summary?.({ id: "w-1", customerContext: "cust-9" })).toBe(
            'Delete a widget (id="w-1") for customer cust-9. This cannot be undone: DELETE /widgets/w-1.'
        );
        expect(deleteTool?.summary?.({ id: "w-1" })).toBe(
            'Delete a widget (id="w-1"). This cannot be undone: DELETE /widgets/w-1.'
        );
    });

    it("refuses to build an approval summary for a path param that would change the target path", () => {
        const tools = generateTools(loadGeneratedToolsSpec(), COVERED_ENDPOINTS);
        const tool = tools.find((candidate) => candidate.name === "delete_user_geographic_access_scope");
        expect(tool?.summary).toBeDefined();

        expect(() => tool?.summary?.({ targetCustomerId: "T", userId: ".." })).toThrow(z.ZodError);
        expect(() => tool?.summary?.({ targetCustomerId: "T", userId: "%2e%2e" })).toThrow(z.ZodError);
        expect(() => tool?.summary?.({ targetCustomerId: "T", userId: "" })).toThrow(z.ZodError);
        // Args that fail the tool's own schema get no approval either.
        expect(() => tool?.summary?.({ targetCustomerId: "T", userId: ["..", "x"] })).toThrow(z.ZodError);
        expect(tool?.summary?.({ targetCustomerId: "T", userId: "u1" })).toContain(
            "DELETE /rbac/v1/customers/T/users/u1/geographic-scope."
        );
    });

    it("includes query parameters, request body fields, HTTP method, and CUSTOMER_CONTEXT fallback in approval summaries", () => {
        const tools = generateTools(loadGeneratedToolsSpec(), COVERED_ENDPOINTS);
        const byName = new Map(tools.map((tool) => [tool.name, tool]));

        const avaSummary = byName.get("delete_ava_conversation")?.summary?.({ conversationId: "conv-42" });
        expect(avaSummary).toContain('conversationId="conv-42"');
        expect(avaSummary).toContain("DELETE /ava/v1/deleteConversation?conversationId=conv-42.");

        const datasetsSummary = byName.get("delete_datahub_datasets")?.summary?.({
            datasets: ["Datadog", "Snowflake"],
            customerContext: "cust-7",
        });
        expect(datasetsSummary).toContain("for customer cust-7");
        expect(datasetsSummary).toContain(
            'DELETE /datahub/v1/datasets with body {"datasets":["Datadog","Snowflake"]}.'
        );

        const eventsSummary = byName.get("delete_datahub_events_by_filter")?.summary?.({
            dataset: "Datadog",
            startTime: "2024-03-10T00:00:00Z",
            endTime: "2024-03-12T00:00:00Z",
            customerContext: "cust-7",
        });
        expect(eventsSummary).toContain("for customer cust-7");
        expect(eventsSummary).toContain("POST /datahub/v1/events/delete with body");
        expect(eventsSummary).toContain('"dataset":"Datadog"');

        const originalCustomerContext = process.env.CUSTOMER_CONTEXT;
        process.env.CUSTOMER_CONTEXT = "env-cust-1";
        try {
            const envSummary = byName.get("delete_alert")?.summary?.({ id: "alert-1" });
            expect(envSummary).toBe(
                'Delete an alert (id="alert-1") for customer env-cust-1. This cannot be undone: DELETE /analytics/v1/alerts/alert-1.'
            );
        } finally {
            if (originalCustomerContext === undefined) delete process.env.CUSTOMER_CONTEXT;
            else process.env.CUSTOMER_CONTEXT = originalCustomerContext;
        }
    });

    it("every DELETE operation and approval-gated override in the bundled spec is write-gated", () => {
        const tools = generateTools(loadGeneratedToolsSpec(), COVERED_ENDPOINTS);
        const deletes = tools.filter((tool) => tool.metadata.method === "delete");
        expect(deletes.length).toBeGreaterThan(0);
        for (const tool of deletes) expect(tool.summary, tool.name).toBeDefined();

        const gatedNonDeletes = tools.filter((tool) => tool.metadata.method !== "delete" && tool.summary !== undefined);
        const gatedNames = gatedNonDeletes.map((tool) => tool.name).sort();
        expect(gatedNames).toEqual(["create_composer_recipe", "delete_datahub_events_by_filter"]);
    });

    it("describes the two-step approval on exactly the write-gated tools", () => {
        const tools = generateTools(loadGeneratedToolsSpec(), COVERED_ENDPOINTS);
        for (const tool of tools) {
            expect(tool.description.endsWith(APPROVAL_GATED_DESCRIPTION), tool.name).toBe(tool.summary !== undefined);
        }
        expect(APPROVAL_GATED_DESCRIPTION).toContain("`confirm_action`");
        expect(APPROVAL_GATED_DESCRIPTION).toContain("5 minutes");
    });

    it("detects multipart binary fields", () => {
        const document = buildDocument({
            paths: {
                "/uploads": {
                    post: {
                        operationId: "uploadFile",
                        requestBody: {
                            content: {
                                "multipart/form-data": {
                                    schema: {
                                        type: "object",
                                        properties: {
                                            file: { type: "string", format: "binary" },
                                            name: { type: "string" },
                                        },
                                        required: ["file"],
                                    },
                                },
                            },
                        },
                    },
                },
            } as unknown as OpenAPIV3.Document["paths"],
        });

        const [tool] = generateTools(document, new Set());
        expect(tool.metadata.bodyEncoding).toBe("multipart");
        expect(tool.metadata.contentType).toBeUndefined();
        expect(tool.metadata.multipartFileFields).toEqual(["file"]);
    });

    describe("body fields named like a parameter", () => {
        const stringField = (description: string) => ({ type: "string", description });
        const moveWidget = (method: "patch" | "delete", properties: Record<string, unknown>) =>
            buildDocument({
                paths: {
                    "/widgets/{ownerId}": {
                        [method]: {
                            operationId: "moveWidget",
                            summary: "Move a widget",
                            parameters: [
                                {
                                    name: "ownerId",
                                    in: "path",
                                    required: true,
                                    schema: stringField("Current owner."),
                                },
                            ],
                            requestBody: {
                                content: {
                                    "application/json": {
                                        schema: { type: "object", properties, required: Object.keys(properties) },
                                    },
                                },
                            },
                        },
                    },
                } as unknown as OpenAPIV3.Document["paths"],
            });

        it("exposes both values, each with its own description", () => {
            const [tool] = generateTools(
                moveWidget("patch", { ownerId: stringField("New owner."), note: stringField("Note.") }),
                new Set()
            );

            expect(Object.keys(tool.zodSchema.shape)).toEqual(["ownerId", "bodyOwnerId", "note", "customerContext"]);
            expect(tool.zodSchema.shape.ownerId.description).toBe("Current owner.");
            expect(tool.zodSchema.shape.bodyOwnerId.description).toBe("New owner.");
            expect(tool.zodSchema.safeParse({ ownerId: "a" }).success).toBe(false);
            expect(tool.metadata.renamedBodyFields).toEqual({ bodyOwnerId: "ownerId" });
        });

        it("does not reuse a name another body field already has", () => {
            const [tool] = generateTools(
                moveWidget("patch", { ownerId: stringField("New owner."), bodyOwnerId: stringField("Other.") }),
                new Set()
            );

            expect(tool.zodSchema.shape.bodyOwnerId.description).toBe("Other.");
            expect(tool.metadata.renamedBodyFields).toEqual({ bodyBodyOwnerId: "ownerId" });
        });

        it("shows the body the API will receive in the approval summary", () => {
            const [tool] = generateTools(moveWidget("delete", { ownerId: stringField("New owner.") }), new Set());

            expect(tool.summary?.({ ownerId: "a", bodyOwnerId: "b" })).toContain(
                'DELETE /widgets/a with body {"ownerId":"b"}'
            );
        });

        it("leaves operations without a clash unchanged", () => {
            const [tool] = generateTools(moveWidget("patch", { note: stringField("Note.") }), new Set());
            expect(tool.metadata).not.toHaveProperty("renamedBodyFields");
        });
    });

    it("picks up path-level parameters shared by every operation under the path", () => {
        const document = buildDocument({
            paths: {
                "/core/v1/cloudconnect/aws/accounts/{accountID}": {
                    parameters: [
                        {
                            name: "accountID",
                            in: "path",
                            required: true,
                            schema: { type: "string" },
                        },
                    ],
                    delete: { operationId: "deleteAccountRole" },
                },
            } as unknown as OpenAPIV3.Document["paths"],
        });

        const [tool] = generateTools(document, new Set());
        expect(tool.metadata.pathParams).toEqual(["accountID"]);
        expect(tool.zodSchema.shape.accountID).toBeDefined();
    });

    it("lets an operation-level parameter override a path-level one with the same name and location", () => {
        const document = buildDocument({
            paths: {
                "/widgets/{id}": {
                    parameters: [
                        {
                            name: "id",
                            in: "path",
                            required: true,
                            schema: { type: "string" },
                        },
                    ],
                    get: {
                        operationId: "getWidget",
                        parameters: [
                            {
                                name: "id",
                                in: "path",
                                required: true,
                                schema: { type: "number" },
                            },
                        ],
                    },
                },
            } as unknown as OpenAPIV3.Document["paths"],
        });

        const [tool] = generateTools(document, new Set());
        expect(tool.metadata.pathParams).toEqual(["id"]);
        expect(tool.zodSchema.shape.id.safeParse(1).success).toBe(true);
        expect(tool.zodSchema.shape.id.safeParse("one").success).toBe(false);
    });

    it("skips the operation when a URL placeholder has no declared path parameter, leaving other tools intact", () => {
        const warn = vi.spyOn(console, "error").mockImplementation(() => {});
        const document = buildDocument({
            paths: {
                "/widgets/{id}": {
                    get: { operationId: "getWidget" },
                },
                "/gadgets": {
                    get: { operationId: "listGadgets" },
                },
            } as unknown as OpenAPIV3.Document["paths"],
        });

        const tools = generateTools(document, new Set());
        expect(tools.map((tool) => tool.name)).toEqual(["list_gadgets"]);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining("no declared path parameter: id"));
        warn.mockRestore();
    });

    it("skips an operation whose only success response is text/event-stream, leaving other tools intact", () => {
        const warn = vi.spyOn(console, "error").mockImplementation(() => {});
        const document = buildDocument({
            paths: {
                "/streamy": {
                    post: {
                        operationId: "streamThings",
                        responses: {
                            "200": { description: "stream", content: { "text/event-stream": {} } },
                            "400": { description: "bad", content: { "application/json": {} } },
                        },
                    },
                },
                "/gadgets": {
                    get: { operationId: "listGadgets" },
                },
            } as unknown as OpenAPIV3.Document["paths"],
        });

        const tools = generateTools(document, new Set());
        expect(tools.map((tool) => tool.name)).toEqual(["list_gadgets"]);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining("text/event-stream only"));
        warn.mockRestore();
    });

    it("still generates a tool when a success response offers JSON alongside an event stream", () => {
        const document = buildDocument({
            paths: {
                "/hybrid": {
                    get: {
                        operationId: "getHybrid",
                        responses: {
                            "200": {
                                description: "ok",
                                content: { "application/json": {}, "text/event-stream": {} },
                            },
                        },
                    },
                },
            } as unknown as OpenAPIV3.Document["paths"],
        });

        expect(generateTools(document, new Set()).map((tool) => tool.name)).toEqual(["get_hybrid"]);
    });

    it("treats application/*+json request bodies as JSON and preserves the declared content type", () => {
        const document = buildDocument({
            paths: {
                "/customers/v1/customers": {
                    patch: {
                        operationId: "updateCustomer",
                        requestBody: {
                            content: {
                                "application/merge-patch+json": {
                                    schema: {
                                        type: "object",
                                        properties: {
                                            currency: { type: "string" },
                                            urlSlug: { type: "string" },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            } as unknown as OpenAPIV3.Document["paths"],
        });

        const [tool] = generateTools(document, new Set());
        expect(tool.metadata.bodyEncoding).toBe("json");
        expect(tool.metadata.contentType).toBe("application/merge-patch+json");
        expect(tool.zodSchema.shape.currency).toBeDefined();
        expect(tool.zodSchema.shape.urlSlug).toBeDefined();
    });

    it("skips nothing in the bundled spec — every templated path declares its placeholders", () => {
        const warn = vi.spyOn(console, "error").mockImplementation(() => {});

        generateTools(loadGeneratedToolsSpec(), COVERED_ENDPOINTS);

        expect(warn).not.toHaveBeenCalled();
        warn.mockRestore();
    });

    it("exposes the three CloudFlow run tools from the bundled spec", () => {
        const names = new Set(generateTools(loadGeneratedToolsSpec(), COVERED_ENDPOINTS).map((tool) => tool.name));
        expect(names.has("test_run_cloudflow_flow")).toBe(true);
        expect(names.has("list_cloudflow_flow_runs")).toBe(true);
        expect(names.has("get_cloudflow_flow_run")).toBe(true);
    });

    it("does not generate a tool for build_cloud_flow — it is hand-written to consume the SSE stream", () => {
        const names = new Set(generateTools(loadGeneratedToolsSpec(), COVERED_ENDPOINTS).map((tool) => tool.name));
        expect(names.has("build_cloud_flow")).toBe(false);
    });

    it("does not generate a streaming ask_ava tool — POST /ava/v1/ask is SSE-only and excluded (ask_ava_sync covers AVA)", () => {
        const tools = generateTools(loadGeneratedToolsSpec(), COVERED_ENDPOINTS);
        const keys = new Set(
            tools.map((tool) => `${tool.metadata.method}:${tool.metadata.pathTemplate}`.toLowerCase())
        );
        expect(keys.has("post:/ava/v1/ask")).toBe(false);
    });
});
