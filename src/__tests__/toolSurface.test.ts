import { describe, expect, it } from "vitest";
import { generatedTools } from "../tools/generated/registry.js";
import { HAND_WRITTEN_TOOLS } from "../tools/handWrittenTools.js";
import { zodToMcpInputSchema } from "../utils/schemaHelpers.js";

type JsonSchema = {
    type?: string | string[];
    enum?: unknown[];
    const?: unknown;
    items?: JsonSchema;
    anyOf?: JsonSchema[];
    oneOf?: JsonSchema[];
    properties?: Record<string, JsonSchema>;
    required?: string[];
};

/** A short type label, enough to notice an argument changing kind. */
function typeLabel(schema: JsonSchema | undefined): string {
    if (!schema) return "any";
    if (schema.enum || schema.const !== undefined) return "enum";
    const variants = schema.anyOf ?? schema.oneOf;
    if (variants) return [...new Set(variants.map(typeLabel))].sort().join(" | ");
    if (Array.isArray(schema.type)) return [...schema.type].sort().join(" | ");
    if (schema.type === "array") return `array<${typeLabel(schema.items)}>`;
    return schema.type ?? "any";
}

/**
 * Arguments of a tool's input schema. A root union (discriminated variants) contributes every
 * variant's arguments; an argument counts as required only when every variant requires it.
 */
function argumentsOf(schema: JsonSchema): Record<string, string> {
    const variants = schema.oneOf ?? schema.anyOf ?? [schema];
    const types = new Map<string, Set<string>>();
    const requiredCount = new Map<string, number>();
    for (const variant of variants) {
        for (const [name, property] of Object.entries(variant.properties ?? {})) {
            types.set(name, (types.get(name) ?? new Set()).add(typeLabel(property)));
        }
        for (const name of new Set([...(schema.required ?? []), ...(variant.required ?? [])])) {
            requiredCount.set(name, (requiredCount.get(name) ?? 0) + 1);
        }
    }
    return Object.fromEntries(
        [...types.keys()].sort().map((name) => {
            const label = [...(types.get(name) ?? [])].sort().join(" | ");
            return [name, requiredCount.get(name) === variants.length ? `${label} (required)` : label];
        })
    );
}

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
    // `yarn vitest run -u src/__tests__/toolSurface.test.ts`. The spec refresh workflow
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
