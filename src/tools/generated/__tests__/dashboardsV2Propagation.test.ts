import { afterEach, describe, expect, it, vi } from "vitest";
import { generatedToolsOpenApiSpec } from "../../../core.js";
import { COVERED_ENDPOINTS } from "../../handWrittenTools.js";
import { handleGeneratedOperationRequest } from "../callOperation.js";
import { generateTools } from "../generateTools.js";
import { loadGeneratedToolsSpec } from "../loadSpec.js";

const IDEMPOTENCY_KEY = "44444444-4444-4444-8444-444444444444";
const ETAG = '"abc123def456"';

describe("Bundled catalog dashboards v2 operations", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    const catalogs = [
        ["stdio loadGeneratedToolsSpec()", loadGeneratedToolsSpec()],
        ["/core generatedToolsOpenApiSpec", generatedToolsOpenApiSpec],
    ] as const;

    it.each(catalogs)("exposes the six dashboards v2 tools in %s", (_label, spec) => {
        const byName = new Map(generateTools(spec, COVERED_ENDPOINTS).map((tool) => [tool.name, tool]));

        for (const name of ["list_dashboards", "get_dashboard", "list_dashboard_widget_types"]) {
            expect(byName.get(name)?.annotations?.readOnlyHint, name).toBe(true);
        }
        for (const name of ["create_dashboard", "update_dashboard", "delete_dashboard"]) {
            expect(byName.get(name)?.annotations?.destructiveHint, name).toBe(true);
        }

        expect(byName.get("list_dashboards")?.metadata.queryParams).toEqual(
            expect.arrayContaining(["maxResults", "pageToken", "filter", "fields", "nameContains"])
        );
        expect(byName.get("list_dashboard_widget_types")?.metadata.resultPaged).toBe(true);

        expect(byName.get("create_dashboard")?.metadata.headerParams).toEqual(["Idempotency-Key"]);
        expect(byName.get("create_dashboard")?.metadata.queryParams).toContain("dryRun");
        expect(byName.get("update_dashboard")?.metadata.headerParams).toEqual(["Idempotency-Key", "If-Match"]);
        expect(byName.get("update_dashboard")?.metadata.contentType).toBe("application/merge-patch+json");
        expect(byName.get("delete_dashboard")?.metadata.headerParams).toEqual(["Idempotency-Key", "If-Match"]);
    });

    it.each(catalogs)("asks for approval before delete_dashboard in %s", (_label, spec) => {
        const deleteTool = generateTools(spec, COVERED_ENDPOINTS).find((tool) => tool.name === "delete_dashboard");

        expect(
            deleteTool?.summary?.({ id: "dash-123", "Idempotency-Key": IDEMPOTENCY_KEY, "If-Match": ETAG })
        ).toContain("DELETE /analytics/v2/dashboards/dash-123.");
    });

    it("sends a dry-run update_dashboard as a merge patch with its headers", async () => {
        const updateTool = generateTools(loadGeneratedToolsSpec(), COVERED_ENDPOINTS).find(
            (tool) => tool.name === "update_dashboard"
        );
        if (!updateTool) throw new Error("Missing update_dashboard tool");

        const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "dash-123" }), { status: 200 }));
        vi.stubGlobal("fetch", fetchMock);

        await handleGeneratedOperationRequest(
            updateTool,
            {
                id: "dash-123",
                "Idempotency-Key": IDEMPOTENCY_KEY,
                "If-Match": ETAG,
                dryRun: true,
                name: "Monthly spend",
            },
            "test-token"
        );

        const [url, init] = fetchMock.mock.calls[0];
        expect(new URL(url).pathname).toBe("/analytics/v2/dashboards/dash-123");
        expect(new URL(url).searchParams.get("dryRun")).toBe("true");
        expect(init.method).toBe("PATCH");
        expect(init.headers["Content-Type"]).toBe("application/merge-patch+json");
        expect(init.headers["Idempotency-Key"]).toBe(IDEMPOTENCY_KEY);
        expect(init.headers["If-Match"]).toBe(ETAG);
        expect(JSON.parse(init.body)).toEqual({ name: "Monthly spend" });
    });
});
