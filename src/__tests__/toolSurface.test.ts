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
    allOf?: JsonSchema[];
    properties?: Record<string, JsonSchema>;
    required?: string[];
};

/** A short type label, enough to notice an argument changing kind. */
function typeLabel(schema: JsonSchema | undefined): string {
    if (!schema) return "any";
    if (schema.enum || schema.const !== undefined) return "enum";
    const variants = schema.anyOf ?? schema.oneOf;
    if (variants) return [...new Set(variants.map(typeLabel))].sort().join(" | ");
    // An untyped intersection takes its first typed part's type; other parts may only add a
    // description or a pattern.
    if (schema.allOf && !schema.type) return schema.allOf.map(typeLabel).find((label) => label !== "any") ?? "any";
    if (Array.isArray(schema.type)) return [...schema.type].sort().join(" | ");
    if (schema.type === "array") return `array<${typeLabel(schema.items)}>`;
    return schema.type ?? "any";
}

/**
 * The object shapes a schema can take: its union variants, the merge of an intersection's
 * parts, or the schema itself.
 */
function objectVariants(schema: JsonSchema): JsonSchema[] {
    const variants = schema.oneOf ?? schema.anyOf;
    if (variants) return variants.flatMap(objectVariants);
    if (schema.allOf) {
        const parts = schema.allOf.flatMap(objectVariants);
        if (parts.length === 0) return [];
        return [
            {
                properties: Object.assign({}, ...parts.map((part) => part.properties)),
                required: [...new Set(parts.flatMap((part) => part.required ?? []))],
            },
        ];
    }
    return schema.properties ? [schema] : [];
}

/** Array item schemas, looking through unions (such as a nullable array) and intersections. */
function arrayItems(schema: JsonSchema): JsonSchema[] {
    const variants = schema.oneOf ?? schema.anyOf ?? schema.allOf;
    if (variants) return variants.flatMap(arrayItems);
    return schema.items ? [schema.items] : [];
}

// Deep enough for every schema in the bundled spec; a guard against recursive schemas.
const MAX_DEPTH = 8;

/**
 * Arguments of a tool's input schema, nested fields included as dotted paths
 * (`filters[].caseInsensitive`), so a field dropped deep inside a body shows up too.
 * A union contributes every variant's fields; a field counts as required only when every
 * variant of its parent object requires it.
 */
function collectArguments(schema: JsonSchema, prefix: string, out: Record<string, string>, depth = 0): void {
    const variants = objectVariants(schema);
    if (variants.length === 0 || depth > MAX_DEPTH) return;
    const types = new Map<string, Set<string>>();
    const children = new Map<string, JsonSchema[]>();
    const requiredCount = new Map<string, number>();
    for (const variant of variants) {
        for (const [name, property] of Object.entries(variant.properties ?? {})) {
            types.set(name, (types.get(name) ?? new Set()).add(typeLabel(property)));
            children.set(name, [...(children.get(name) ?? []), property]);
        }
        for (const name of new Set([...(schema.required ?? []), ...(variant.required ?? [])])) {
            requiredCount.set(name, (requiredCount.get(name) ?? 0) + 1);
        }
    }
    for (const name of [...types.keys()].sort()) {
        const path = prefix ? `${prefix}.${name}` : name;
        const label = [...(types.get(name) ?? [])].sort().join(" | ");
        out[path] = requiredCount.get(name) === variants.length ? `${label} (required)` : label;
        // Walk every variant's copy of this property together, so their nested fields merge
        // (types unioned, required only when all require it) instead of overwriting each other.
        const childList = children.get(name) ?? [];
        collectArguments({ anyOf: childList }, path, out, depth + 1);
        const itemSchemas = childList.flatMap(arrayItems);
        if (itemSchemas.length > 0) collectArguments({ anyOf: itemSchemas }, `${path}[]`, out, depth + 1);
    }
}

function argumentsOf(schema: JsonSchema): Record<string, string> {
    const out: Record<string, string> = {};
    collectArguments(schema, "", out);
    return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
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
