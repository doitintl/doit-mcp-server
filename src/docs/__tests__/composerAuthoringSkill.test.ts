import { describe, expect, it } from "vitest";
import { readSkillResource } from "../../skills/index.js";
import { generateTools } from "../../tools/generated/generateTools.js";
import { loadGeneratedToolsSpec } from "../../tools/generated/loadSpec.js";
import { COVERED_ENDPOINTS } from "../../tools/handWrittenTools.js";
import { COMPOSER_AUTHORING_SKILL_URI } from "../composerAuthoringSkill.js";

const [guide] = readSkillResource(COMPOSER_AUTHORING_SKILL_URI).contents;
const guideText = "text" in guide ? guide.text : "";
const jsonBlocks = [...guideText.matchAll(/```json\n([\s\S]*?)\n```/g)];
const examples = jsonBlocks.map(([, json]) => JSON.parse(json));

describe("Composer authoring guide", () => {
    it("gives examples that create_composer_recipe accepts unchanged", () => {
        const tools = generateTools(loadGeneratedToolsSpec(), COVERED_ENDPOINTS);
        const createRecipe = tools.find((tool) => tool.name === "create_composer_recipe");

        expect(examples).toHaveLength(4);
        for (const example of examples) {
            const args = { ...example, dryRun: true };
            expect(createRecipe?.zodSchema.parse(args), example.recipe.title).toEqual(args);
        }
    });

    it("filters tags on the property that holds the resource ARN", () => {
        const nodes = examples.flatMap((example) => Object.values<any>(example.recipe.query));
        const propertyKeys = nodes.flatMap((node) => Object.keys(node.properties ?? {}));
        const tagKeys = propertyKeys.filter((key) => key.endsWith("~tag"));

        expect(tagKeys).toEqual(["EC2-describeInstances.Reservations[item].Instances[item]/ResourceARN~tag"]);
    });

    it("never publishes a recipe to all customers in an example", () => {
        for (const example of examples) {
            expect(example.isPublic, example.recipe.title).toBe(false);
        }
    });
});
