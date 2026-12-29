import { describe, expect, it } from "vitest";
import { generatedTools } from "../tools/generated/registry.js";
import { HAND_WRITTEN_TOOLS } from "../tools/handWrittenTools.js";
import { zodToMcpInputSchema } from "../utils/schemaHelpers.js";
import { argumentsOf, type JsonSchema } from "./schemaArguments.js";

const surface = [
    ...HAND_WRITTEN_TOOLS.map((tool) => ({
        name: tool.name,
        source: "hand-written",
        inputSchema: (tool.inputSchema ?? {}) as JsonSchema,
    })),
    ...generatedTools.map((tool) => ({
        name: tool.name,
        source: "generated",
        inputSchema: zodToMcpInputSchema(tool.zodSchema) as JsonSchema,
    })),
];

describe("tool surface", () => {
    it("gives every tool a unique name across hand-written and generated tools", () => {
        const names = surface.map((tool) => tool.name);
        const duplicates = names.filter((name, index) => names.indexOf(name) !== index);
        expect(duplicates).toEqual([]);
    });

    // The checked-in snapshot lists every tool and argument agents can call. A change to it
    // is a change to the public tool contract: review the diff before accepting it with
    // `yarn vitest run src/__tests__/toolSurface.test.ts --update`. The spec refresh workflow
    // accepts it automatically so its PR shows what the new spec adds or removes.
    it("matches the reviewed list of tools and their arguments", async () => {
        const snapshot = Object.fromEntries(
            [...surface]
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((tool) => [tool.name, { source: tool.source, arguments: argumentsOf(tool.inputSchema) }])
        );
        await expect(`${JSON.stringify(snapshot, null, 2)}\n`).toMatchFileSnapshot("./__snapshots__/toolSurface.json");
    });
});
