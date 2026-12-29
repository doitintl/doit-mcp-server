import { expect, it } from "vitest";
import { COVERED_ENDPOINTS } from "../../handWrittenTools.js";
import { generateTools } from "../generateTools.js";
import { loadGeneratedToolsSpec } from "../loadSpec.js";

it("never exposes the Composer recipe POST without an approval gate", () => {
    const tools = generateTools(loadGeneratedToolsSpec(), COVERED_ENDPOINTS);

    const recipeSaves = tools.filter(
        (tool) => tool.metadata.method === "post" && tool.metadata.pathTemplate === "/insights/v2/recipes"
    );
    const ungatedNames = recipeSaves.filter((tool) => tool.summary === undefined).map((tool) => tool.name);

    expect(ungatedNames).toEqual([]);
});
