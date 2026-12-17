import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { SKILL_REGISTRY } from "../core.js";
import { generateTools } from "../tools/generated/generateTools.js";
import { loadGeneratedToolsSpec } from "../tools/generated/loadSpec.js";
import { COVERED_ENDPOINTS } from "../tools/handWrittenTools.js";

const SKILL_URI = "skill://doit-composer-authoring/SKILL.md";
const JSON_BLOCK = /```json\n([\s\S]*?)```/g;

function skillJsonBlocks(text: string): unknown[] {
    const blockSources = [...text.matchAll(JSON_BLOCK)].map((match) => match[1]);

    return blockSources.map((source) => JSON.parse(source));
}

type ExampleRecipe = {
    title?: unknown;
    pillar?: unknown;
    query: Record<string, { id?: unknown }>;
};

type ToolCallBody = { recipe: ExampleRecipe };

function isToolCallBody(block: unknown): block is ToolCallBody {
    return typeof block === "object" && block !== null && "recipe" in block;
}

function recipeQuerySchema(): { minProperties?: number; maxProperties?: number } {
    const spec = loadGeneratedToolsSpec() as unknown as {
        paths: Record<string, { post: { requestBody: { content: Record<string, unknown> } } }>;
    };
    const content = spec.paths["/insights/v2/recipes"].post.requestBody.content;
    const body = content["application/json"] as {
        schema: { properties: { recipe: { properties: { query: object } } } };
    };

    return body.schema.properties.recipe.properties.query;
}

function skillToolCallBodies(): ToolCallBody[] {
    const text = SKILL_REGISTRY.readSkillResource(SKILL_URI).contents[0];
    if (!("text" in text)) throw new Error("Expected skill text");

    return skillJsonBlocks(text.text).filter(isToolCallBody);
}

describe("Composer authoring skill through the shared core", () => {
    it("delivers the source file with exact bytes and manifest integrity", () => {
        const skill = SKILL_REGISTRY.getSkill(SKILL_URI).skill;
        const sourcePath = "../../skills/doit-composer-authoring/SKILL.md";
        const raw = readFileSync(new URL(sourcePath, import.meta.url));
        const resource = skill.resources[0];

        expect(skill.resources.map((entry) => entry.uri)).toEqual([SKILL_URI]);
        expect(resource.size).toBe(raw.length);
        expect(resource.digest).toBe(`sha256:${createHash("sha256").update(raw).digest("hex")}`);
        expect(SKILL_REGISTRY.readSkillResource(SKILL_URI).contents[0]).toMatchObject({
            text: raw.toString("utf8"),
            mimeType: "text/markdown",
        });
    });

    it("preserves frontmatter and documents the validation and approval workflow", () => {
        const text = SKILL_REGISTRY.readSkillResource(SKILL_URI).contents[0];
        if (!("text" in text)) throw new Error("Expected skill text");

        const frontmatter = SKILL_REGISTRY.getSkill(SKILL_URI).skill.frontmatter;
        expect(frontmatter).toEqual(parse(text.text.split("---\n")[1]));
        expect(text.text).toContain("create_composer_recipe");
        expect(text.text).toContain("confirm_action");
        expect(text.text).toContain("64 KiB");
        expect(text.text).toContain("20 nodes");
    });

    it("gives tool-call examples that the generated create_composer_recipe schema accepts", () => {
        const tools = generateTools(loadGeneratedToolsSpec(), COVERED_ENDPOINTS);
        const createComposerRecipe = tools.find((tool) => tool.name === "create_composer_recipe");

        const toolCallBodies = skillToolCallBodies();
        const recipeSchema = createComposerRecipe?.zodSchema;
        const parseResults = toolCallBodies.map((body) => recipeSchema?.safeParse(body));

        expect(toolCallBodies.length).toBeGreaterThanOrEqual(4);
        for (const result of parseResults) {
            expect(result?.success, JSON.stringify(result?.error?.issues)).toBe(true);
        }
    });

    it("gives example recipes that meet the spec's node count and validation rules", () => {
        const { minProperties = 1, maxProperties = Number.POSITIVE_INFINITY } = recipeQuerySchema();

        const recipes = skillToolCallBodies().map((body) => body.recipe);

        for (const recipe of recipes) {
            const nodeEntries = Object.entries(recipe.query);
            expect(nodeEntries.length).toBeGreaterThanOrEqual(minProperties);
            expect(nodeEntries.length).toBeLessThanOrEqual(maxProperties);
            for (const [key, node] of nodeEntries) expect(node.id).toBe(key);
            expect(recipe.title).toEqual(expect.stringMatching(/\S/));
            expect(Array.isArray(recipe.pillar) && recipe.pillar.length > 0).toBe(true);
        }
    });
});
