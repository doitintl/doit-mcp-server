import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COMPOSER_AUTHORING_SKILL_URI, readSkillResource } from "../core.js";
import { generatedToolsByName } from "../tools/generated/registry.js";
import { MemoryApprovalStore } from "../utils/approval.js";
import { MAX_TOOL_RESULT_CHARS } from "../utils/responseLimit.js";
import { CHANGED_DATA_MESSAGE } from "../utils/resultPaging.js";
import { executeToolHandler } from "../utils/toolsHandler.js";
import { makeDoitRequest } from "../utils/util.js";

vi.mock("../utils/util.js", async (importOriginal) => {
    const actual = await importOriginal<typeof import("../utils/util.js")>();
    return { ...actual, makeDoitRequest: vi.fn() };
});

const API_TOKEN = "test-token";
const TOOL_NAME = "create_composer_recipe";

function buildNode(id: string, propertyFilter: Record<string, unknown> = {}) {
    return {
        id,
        title: `Node ${id}`,
        resourceClass: "awsEC2Instance",
        filtersGroups: { id: 0, operator: "and" },
        properties: { "node/property": { group: 0, conditions: [[{ value: true }]], ...propertyFilter } },
    };
}

function buildRecipe(nodes = [buildNode("instance")]) {
    return {
        title: "Instances to review",
        severity: "critical",
        pillar: ["Security"],
        query: Object.fromEntries(nodes.map((node) => [node.id, node])),
    };
}

function buildLargeClass() {
    const properties = Array.from({ length: 450 }, (_, index) => ({
        key: `S3-getBucket/Field${index}`,
        title: "Field title ".repeat(25),
    }));
    return { item: { resourceClass: "awsS3Bucket", relations: [{ key: "relation" }], properties } };
}

function buildLargeErrorList() {
    const error = { path: "/query/instance", code: "property.unknown", message: "Property is not configured" };
    const errorCount = Math.ceil(MAX_TOOL_RESULT_CHARS / JSON.stringify(error).length);
    return Array.from({ length: errorCount }, () => error);
}

function buildApiKey(claims: Record<string, unknown>): string {
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
    return [encode({ alg: "none" }), encode(claims), "signature"].join(".");
}

function readText(response: { content: { text: string }[] }): string {
    return response.content[0].text;
}

function guideExamples(): Record<string, unknown>[] {
    const [guide] = readSkillResource(COMPOSER_AUTHORING_SKILL_URI).contents;
    if (!("text" in guide)) throw new Error("The Composer guide must be text");

    const jsonBlocks = [...guide.text.matchAll(/```json\n([\s\S]*?)\n```/g)];
    return jsonBlocks.map(([, json]) => JSON.parse(json));
}

describe("get_composer_resource_class_schema", () => {
    const readClass = (args: Record<string, unknown>) =>
        executeToolHandler("get_composer_resource_class_schema", args, API_TOKEN, {
            userKey: "test-user",
            generatedTools: generatedToolsByName,
            resultPaging: { secret: "test-secret", scope: null },
        });

    beforeEach(() => {
        vi.stubEnv("CUSTOMER_CONTEXT", "");
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.mocked(makeDoitRequest).mockReset();
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
    });

    it("returns every property of a class that is over the size limit, in parts", async () => {
        const largeClass = buildLargeClass();
        vi.mocked(makeDoitRequest).mockResolvedValue(JSON.stringify(largeClass));
        const resourceClass = "awsS3Bucket";

        const firstResponse = await readClass({ resourceClass });
        const firstPart = JSON.parse(readText(firstResponse));
        const lastResponse = await readClass({ resourceClass, pageToken: firstPart.pageToken });
        const lastPart = JSON.parse(readText(lastResponse));

        const receivedProperties = [...firstPart.item.properties, ...lastPart.item.properties];
        expect(firstResponse.isError).toBeFalsy();
        expect(receivedProperties).toEqual(largeClass.item.properties);
        expect(lastPart).not.toHaveProperty("pageToken");
        for (const [url] of vi.mocked(makeDoitRequest).mock.calls) {
            expect(new URL(url).searchParams.has("pageToken")).toBe(false);
        }
    });

    it("asks to start again when the catalog changed after the first part", async () => {
        const { item } = buildLargeClass();
        const remainingProperties = item.properties.slice(1);
        const changedItem = { ...item, properties: remainingProperties };
        vi.mocked(makeDoitRequest)
            .mockResolvedValueOnce(JSON.stringify({ version: "20261201-000000", item }))
            .mockResolvedValueOnce(JSON.stringify({ version: "20261229-000000", item: changedItem }));
        const resourceClass = "awsS3Bucket";

        const firstResponse = await readClass({ resourceClass });
        const { pageToken } = JSON.parse(readText(firstResponse));
        const nextResponse = await readClass({ resourceClass, pageToken });

        expect(nextResponse.isError).toBe(true);
        expect(readText(nextResponse)).toContain(CHANGED_DATA_MESSAGE);
    });
});

describe("create_composer_recipe", () => {
    let approvalStore: MemoryApprovalStore;

    const callTool = (toolName: string, args: Record<string, unknown>, token = API_TOKEN) =>
        executeToolHandler(toolName, args, token, {
            userKey: "test-user",
            approvalStore,
            generatedTools: generatedToolsByName,
        });

    beforeEach(() => {
        approvalStore = new MemoryApprovalStore();
        vi.stubEnv("CUSTOMER_CONTEXT", "");
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.mocked(makeDoitRequest).mockReset().mockResolvedValue("{}");
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
    });

    it("runs a dry run at once, without approval", async () => {
        await callTool(TOOL_NAME, { dryRun: true, recipe: buildRecipe() });

        expect(approvalStore.size()).toBe(0);
        expect(makeDoitRequest).toHaveBeenCalledTimes(1);
        const [url] = vi.mocked(makeDoitRequest).mock.calls[0];
        expect(new URL(url).searchParams.get("dryRun")).toBe("true");
    });

    it("returns a size error, not a completed write, when a dry run result is too large", async () => {
        const oversizedResult = JSON.stringify({ valid: false, errors: buildLargeErrorList() });
        vi.mocked(makeDoitRequest).mockResolvedValue(oversizedResult);

        const response = await callTool(TOOL_NAME, { dryRun: true, recipe: buildRecipe() });

        expect(response.isError).toBe(true);
        expect(readText(response)).toContain("RESPONSE_TOO_LARGE");
        expect(readText(response)).toContain("The dry run saved nothing");
        expect(readText(response)).not.toContain("completed");
    });

    describe("when the API request fails", () => {
        const WRITE_WARNING = "may already have been applied";

        beforeEach(async () => {
            const actual = await vi.importActual<typeof import("../utils/util.js")>("../utils/util.js");
            vi.mocked(makeDoitRequest).mockImplementation(actual.makeDoitRequest);
        });

        afterEach(() => {
            vi.unstubAllGlobals();
        });

        it.each([
            ["the API is unavailable", async () => new Response("{}", { status: 503 })],
            ["the request times out", async () => Promise.reject(new DOMException("Timed out", "TimeoutError"))],
        ])("says to retry a dry run, not that it may have been saved, when %s", async (_label, fetchResult) => {
            vi.stubGlobal("fetch", vi.fn(fetchResult));

            const response = await callTool(TOOL_NAME, { dryRun: true, recipe: buildRecipe() });

            expect(response.isError).toBe(true);
            expect(readText(response)).toContain("Try again later.");
            expect(readText(response)).not.toContain(WRITE_WARNING);
        });

        it("still warns that a failed save may have been applied", async () => {
            vi.stubGlobal(
                "fetch",
                vi.fn(async () => new Response("{}", { status: 503 }))
            );
            const staged = await callTool(TOOL_NAME, { recipe: buildRecipe() });
            const { approvalToken } = JSON.parse(readText(staged));

            const response = await callTool("confirm_action", { approvalToken });

            expect(response.isError).toBe(true);
            expect(readText(response)).toContain(WRITE_WARNING);
        });
    });

    it("still reports a completed write when an approved save result is too large", async () => {
        const staged = await callTool(TOOL_NAME, { recipe: buildRecipe() });
        const { approvalToken } = JSON.parse(readText(staged));
        const oversizedResult = JSON.stringify({ id: "recipe-1", text: "x".repeat(MAX_TOOL_RESULT_CHARS) });
        vi.mocked(makeDoitRequest).mockResolvedValue(oversizedResult);

        const response = await callTool("confirm_action", { approvalToken });

        expect(response.isError).toBe(false);
        expect(JSON.parse(readText(response))).toMatchObject({
            status: "completed",
            identifiers: { id: "recipe-1" },
        });
    });

    it.each([
        ["no dryRun", {}],
        ["dryRun false", { dryRun: false }],
        ["a misspelled DryRun", { DryRun: true }],
    ])("asks for approval with %s", async (_label, args) => {
        const response = await callTool(TOOL_NAME, { ...args, recipe: buildRecipe() });

        expect(JSON.parse(readText(response)).status).toBe("approval_required");
        expect(approvalStore.size()).toBe(1);
        expect(makeDoitRequest).not.toHaveBeenCalled();
    });

    it('sends nothing when dryRun is the text "true"', async () => {
        const response = await callTool(TOOL_NAME, { dryRun: "true", recipe: buildRecipe() });

        expect(response.isError).toBe(true);
        expect(approvalStore.size()).toBe(0);
        expect(makeDoitRequest).not.toHaveBeenCalled();
    });

    it("saves the approved recipe after confirm_action", async () => {
        const recipe = buildRecipe();
        const staged = await callTool(TOOL_NAME, { recipe });
        const { approvalToken } = JSON.parse(readText(staged));

        await callTool("confirm_action", { approvalToken });

        expect(makeDoitRequest).toHaveBeenCalledTimes(1);
        const [url, , options] = vi.mocked(makeDoitRequest).mock.calls[0];
        expect(new URL(url).searchParams.has("dryRun")).toBe(false);
        expect(options).toMatchObject({ method: "POST", body: { recipe } });
    });

    it("says that a save creates a recipe, not that it only validates one", async () => {
        const response = await callTool(TOOL_NAME, { recipe: buildRecipe() });

        const { summary } = JSON.parse(readText(response));
        expect(summary).toMatch(/^Save a new Composer recipe\. This cannot be undone: POST /);
        expect(summary).not.toContain("every DoiT customer");
    });

    it("names no customer when none is given, because the API key can be pinned to another one", async () => {
        const apiKey = buildApiKey({ CustomerID: "home-customer" });

        const response = await callTool(TOOL_NAME, { recipe: buildRecipe() }, apiKey);

        const { summary } = JSON.parse(readText(response));
        expect(summary).toMatch(/^Save a new Composer recipe\. /);
        expect(summary).not.toContain("home-customer");
    });

    it("names the requested customer instead of the API key's own", async () => {
        const apiKey = buildApiKey({ CustomerID: "home-customer" });
        const args = { recipe: buildRecipe(), customerContext: "requested-customer" };

        const response = await callTool(TOOL_NAME, args, apiKey);

        const { summary } = JSON.parse(readText(response));
        expect(summary).toMatch(/^Save a new Composer recipe for customer requested-customer\. /);
        expect(summary).not.toContain("home-customer");
    });

    it("sends no customer after confirm_action when none was given", async () => {
        const apiKey = buildApiKey({ CustomerID: "home-customer" });
        const staged = await callTool(TOOL_NAME, { recipe: buildRecipe() }, apiKey);
        const { approvalToken } = JSON.parse(readText(staged));

        await callTool("confirm_action", { approvalToken }, apiKey);

        const [url, , options] = vi.mocked(makeDoitRequest).mock.calls[0];
        expect(new URL(url).searchParams.has("customerContext")).toBe(false);
        expect(options?.customerContext).toBeFalsy();
    });

    it("says that asking for the save does not approve the summary", async () => {
        const response = await callTool(TOOL_NAME, { recipe: buildRecipe() });

        const { next } = JSON.parse(readText(response));
        expect(next).toContain("the user has not seen this summary yet");
        expect(next).toContain("does not count as approval");
    });

    it("warns who can see a public recipe before the user approves it", async () => {
        const response = await callTool(TOOL_NAME, { recipe: buildRecipe(), isPublic: true });

        const { summary } = JSON.parse(readText(response));
        const expectedOpening = [
            "Save a new Composer recipe.",
            "This recipe is marked public.",
            "In DoiT's own account, every DoiT customer will see it.",
            "In any other account, that setting has no effect.",
            "This cannot be undone: POST ",
        ].join(" ");
        expect(summary.startsWith(expectedOpening)).toBe(true);
    });

    it("shows the title, severity and visibility of a 20-node recipe in the approval", async () => {
        const nodes = Array.from({ length: 20 }, (_, index) => buildNode(`node${index}`));
        const recipe = { ...buildRecipe(nodes), description: "Long text. ".repeat(80) };

        const response = await callTool(TOOL_NAME, { recipe, isPublic: true });

        const { summary } = JSON.parse(readText(response));
        expect(summary).toContain('"title":"Instances to review"');
        expect(summary).toContain('"severity":"critical"');
        expect(summary).toContain('"isPublic":true');
        expect(summary).toContain("(truncated)");
    });

    it("keeps the first node first in a shortened approval, because it is the default result", async () => {
        const longFirstNode = { ...buildNode("instance"), title: "Long title ".repeat(30) };
        const recipe = buildRecipe([longFirstNode, buildNode("volume")]);

        const response = await callTool(TOOL_NAME, { recipe });

        const { summary } = JSON.parse(readText(response));
        expect(summary).toContain("(truncated)");
        expect(summary).toContain('"query":{"instance":');
    });

    it("sends filter fields that the spec does not name", async () => {
        const recipe = {
            ...buildRecipe([buildNode("instance", { hasExposedSecret: true, severities: ["high"] })]),
            customField: "kept",
        };

        await callTool(TOOL_NAME, { dryRun: true, recipe });

        const [, , options] = vi.mocked(makeDoitRequest).mock.calls[0];
        expect(options?.body).toEqual({ recipe });
    });

    it("accepts every example in the authoring guide unchanged", async () => {
        const examples = guideExamples();
        const schema = generatedToolsByName.get(TOOL_NAME)?.zodSchema;

        const parsedExamples = examples.map((example) => schema?.parse(example));

        expect(examples).toHaveLength(3);
        expect(parsedExamples).toEqual(examples);
    });
});
