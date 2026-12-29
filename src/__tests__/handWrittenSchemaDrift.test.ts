import { describe, expect, it } from "vitest";
import { generateTools } from "../tools/generated/generateTools.js";
import { loadGeneratedToolsSpec } from "../tools/generated/loadSpec.js";
import { HAND_WRITTEN_TOOLS } from "../tools/handWrittenTools.js";
import { zodToMcpInputSchema } from "../utils/schemaHelpers.js";
import { argumentsOf, type JsonSchema } from "./schemaArguments.js";

/**
 * Spec arguments a hand-written tool exposes under another name on purpose, keyed by tool,
 * then by the spec's argument name. A nested spec path under a renamed argument is renamed
 * with it. Add an entry only when the tool sends the value to that same spec field.
 */
const ARGUMENT_RENAMES: Record<string, Record<string, string>> = {
    get_insight: { insightKey: "key", sourceID: "source" },
    get_insight_resources: { insightKey: "key", sourceID: "source" },
    post_insight_result: { insightKey: "key", sourceID: "source" },
    update_insight_status: { insightKey: "key", sourceID: "source" },
    get_ticket: { ticketId: "id" },
    list_tickets: { maxResults: "pageSize" },
    trigger_cloud_flow: { flowId: "flowID" },
    get_cloud_diagram_cost_snapshot: { id: "layerId" },
    get_cloud_diagram_resource_relationships: { id: "layerId", rid: "resourceId" },
    create_cloudflow_connection: { "Idempotency-Key": "idempotencyKey" },
    update_cloudflow_connection: { "If-Match": "ifMatch" },
    // The API requires the body name to match the path name, so one argument covers both.
    update_datahub_dataset: { bodyName: "name" },
};

/** The generator adds these to every operation; they are not spec fields. */
const GENERATOR_ARGUMENTS = new Set(["customerContext"]);

function renamed(tool: string, specPath: string): string {
    const renames = ARGUMENT_RENAMES[tool] ?? {};
    const [head, ...rest] = specPath.split(".");
    const root = head.replace(/\[\]$/, "");
    if (!(root in renames)) return specPath;
    return [head.replace(root, renames[root]), ...rest].join(".");
}

/** Drops a path whose parent is already listed: a missing object implies its fields. */
function withoutDescendants(paths: string[]): string[] {
    const sorted = [...new Set(paths)].sort();
    return sorted.filter(
        (path) => !sorted.some((parent) => path.startsWith(`${parent}.`) || path.startsWith(`${parent}[].`))
    );
}

// Every operation in the bundled specs, as the generator would expose it if no tool covered it.
const specToolsByEndpoint = new Map(
    generateTools(loadGeneratedToolsSpec(), new Set()).map((tool) => [
        `${tool.metadata.method}:${tool.metadata.pathTemplate}`.toLowerCase(),
        tool,
    ])
);

function computeDrift() {
    const missingFields: Record<string, string[]> = {};
    const uncheckedEndpoints: Record<string, string[]> = {};

    for (const tool of HAND_WRITTEN_TOOLS) {
        if (!tool.coversEndpoint) continue;
        const endpoints = Array.isArray(tool.coversEndpoint) ? tool.coversEndpoint : [tool.coversEndpoint];
        const toolArguments = argumentsOf((tool.inputSchema ?? {}) as JsonSchema);
        const missing: string[] = [];
        const unchecked: string[] = [];

        for (const endpoint of endpoints) {
            const specTool = specToolsByEndpoint.get(endpoint.toLowerCase());
            if (!specTool) {
                unchecked.push(endpoint);
                continue;
            }
            const specArguments = argumentsOf(zodToMcpInputSchema(specTool.zodSchema) as JsonSchema);
            for (const specPath of Object.keys(specArguments)) {
                if (GENERATOR_ARGUMENTS.has(specPath)) continue;
                if (!(renamed(tool.name, specPath) in toolArguments)) missing.push(specPath);
            }
        }

        if (missing.length > 0) missingFields[tool.name] = withoutDescendants(missing);
        if (unchecked.length > 0) uncheckedEndpoints[tool.name] = [...unchecked].sort();
    }

    const sortedKeys = <T>(record: Record<string, T>) =>
        Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)));
    return { missingFields: sortedKeys(missingFields), uncheckedEndpoints: sortedKeys(uncheckedEndpoints) };
}

describe("hand-written tool schema drift", () => {
    it("names only tools that exist in ARGUMENT_RENAMES", () => {
        const names = new Set(HAND_WRITTEN_TOOLS.map((tool) => tool.name));
        expect(Object.keys(ARGUMENT_RENAMES).filter((name) => !names.has(name))).toEqual([]);
    });

    // The checked-in baseline lists, per hand-written tool, every request field of its
    // `coversEndpoint` operation that the tool's input schema lacks, and every covered
    // endpoint the bundled spec does not expose (so it cannot be checked). New drift fails
    // here: add the field to the tool, or accept it on purpose with
    // `yarn vitest run src/__tests__/handWrittenSchemaDrift.test.ts --update` and review the diff.
    // Closing a gap fails too, until the baseline is updated to drop the entry.
    it("matches the reviewed baseline of known gaps", async () => {
        await expect(`${JSON.stringify(computeDrift(), null, 2)}\n`).toMatchFileSnapshot(
            "./__snapshots__/handWrittenSchemaDrift.json"
        );
    });
});
