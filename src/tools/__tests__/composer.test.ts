import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    handleSaveComposerRecipeRequest,
    handleValidateComposerRecipeRequest,
    summarizeSaveComposerRecipe,
} from "../composer.js";

type CapturedRequest = {
    url: URL;
    options: RequestInit;
};

const node = {
    id: "node-1",
    title: "AWS EC2 Instance #1",
    resourceClass: "awsEC2Instance",
    filtersGroups: { id: 1, operator: "and", childrenGroups: [] },
    properties: {},
    comparisons: {},
    relations: {},
    arrayParentToContainsCondition: {},
};

const recipe = {
    title: "Low CPU EC2 instances",
    description: "Average CPU below 25 percent",
    severity: "high",
    pillar: ["Cost"],
    standard: [],
    issuedResource: "node-1",
    query: { "node-1": node },
};

const completedRecipe = {
    ...recipe,
    provider: "aws",
    pillars: { cost: true, security: false, compliance: "CIS" },
    customer: "customer-a",
    author: "actor-a",
    lastUpdatedBy: "actor-a",
    isPublic: false,
};

const requests: CapturedRequest[] = [];
let response: () => Response;

function responseText(result: any): string {
    return result.content[0].text;
}

beforeEach(() => {
    requests.length = 0;
    response = () => new Response(JSON.stringify({ recipeId: 321 }), { status: 201 });
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal(
        "fetch",
        vi.fn(async (url, options) => {
            requests.push({ url: new URL(url), options });
            return response();
        })
    );
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

describe("validate_composer_recipe", () => {
    it("posts the original recipe as a read-only dry run in the selected tenant", async () => {
        const originalRecipe = {
            ...recipe,
            futureField: { preserve: true },
        };
        response = () =>
            new Response(
                JSON.stringify({
                    valid: true,
                    recipe: completedRecipe,
                    errors: [],
                    warnings: [],
                }),
                { status: 200 }
            );

        const result = await handleValidateComposerRecipeRequest(
            { recipe: originalRecipe, customerContext: "customer-a" },
            "fixture-token"
        );

        expect(requests).toHaveLength(1);
        expect(requests[0].url.pathname).toBe("/insights/v2/recipes");
        expect(requests[0].url.searchParams.get("dryRun")).toBe("true");
        expect(requests[0].url.searchParams.has("maxResults")).toBe(false);
        expect(requests[0].url.searchParams.has("customerContext")).toBe(false);
        expect(requests[0].options.headers).toMatchObject({ "X-Tenant-Id": "customer-a" });
        expect(requests[0].options.body).toBe(JSON.stringify({ recipe: originalRecipe }));
        expect(result.isError).toBeUndefined();
        expect(JSON.parse(responseText(result))).toMatchObject({ valid: true });
    });

    it("returns every invalid dry-run error as a normal repairable result", async () => {
        const errors = [
            { path: "/title", code: "title_required", message: "Title is required" },
            { path: "/query/node-1", code: "invalid_node", message: "Node is invalid" },
        ];
        response = () => {
            const body = { valid: false, recipe, errors, warnings: [] };
            return new Response(JSON.stringify(body), { status: 200 });
        };

        const result = await handleValidateComposerRecipeRequest({ recipe }, "fixture-token");

        expect(result.isError).toBeUndefined();
        expect(JSON.parse(responseText(result)).errors).toEqual(errors);
    });
});

describe("save_composer_recipe", () => {
    it("saves a twenty-node recipe unchanged with private visibility by default", async () => {
        const query = Object.fromEntries(
            Array.from({ length: 20 }, (_, index) => {
                const id = `node-${index + 1}`;
                return [
                    id,
                    {
                        ...node,
                        id,
                        filtersGroups: { id: index + 1, operator: "and", childrenGroups: [] },
                        futureNodeField: { preserve: index },
                    },
                ];
            })
        );
        const largeRecipe = { ...completedRecipe, query };

        const result = await handleSaveComposerRecipeRequest(
            { recipe: largeRecipe, customerContext: "customer-a" },
            "fixture-token"
        );

        expect(requests).toHaveLength(1);
        expect(requests[0].url.searchParams.has("dryRun")).toBe(false);
        expect(requests[0].url.searchParams.has("maxResults")).toBe(false);
        const expectedBody = JSON.stringify({ recipe: largeRecipe, isPublic: false });
        expect(requests[0].options.body).toBe(expectedBody);
        expect(JSON.parse(responseText(result))).toEqual({ recipeId: 321 });
    });

    it("returns every validation error from a refused save", async () => {
        const errors = [
            { path: "/title", code: "title_required", message: "Title is required" },
            { path: "/pillar", code: "pillar_required", message: "Select a pillar" },
            { path: "/query/node-1/id", code: "id_required", message: "ID is required" },
            { path: "/query/node-1/title", code: "title_required", message: "Title is required" },
            {
                path: "/query/node-1/resourceClass",
                code: "unknown_class",
                message: "Unknown class",
            },
            { path: "/severity", code: "invalid_severity", message: "Invalid severity" },
        ];
        response = () =>
            new Response(
                JSON.stringify({
                    status: 400,
                    code: "validation_failed",
                    detail: "Recipe validation failed",
                    retryable: false,
                    errors,
                }),
                { status: 400 }
            );

        const result = await handleSaveComposerRecipeRequest({ recipe }, "fixture-token");

        expect(result.isError).toBe(true);
        expect(JSON.parse(responseText(result))).toMatchObject({
            status: 400,
            code: "validation_failed",
            errors,
        });
    });

    it("returns a structured refusal even when a success response contains errors", async () => {
        const errors = [{ path: "/query", code: "invalid_query", message: "Query is invalid" }];
        response = () => new Response(JSON.stringify({ errors }), { status: 200 });

        const result = await handleSaveComposerRecipeRequest({ recipe }, "fixture-token");

        expect(result.isError).toBe(true);
        expect(JSON.parse(responseText(result)).errors).toEqual(errors);
    });
});

describe("save_composer_recipe approval summary", () => {
    it("shows completed metadata and the published doit customer warning", () => {
        const summary = summarizeSaveComposerRecipe({
            recipe: completedRecipe,
            isPublic: true,
            customerContext: "doit",
        });

        expect(summary).toContain('Save Composer recipe: "Low CPU EC2 instances"');
        expect(summary).toContain("Status: Published");
        expect(summary).toContain('Customer: "doit"');
        expect(summary).toContain('Provider: "aws"');
        expect(summary).toContain('Severity: "high"');
        expect(summary).toContain('Pillars: ["cost","CIS"]');
        expect(summary).toContain("Query nodes: 1");
        expect(summary).toContain('Issued resource: "node-1"');
        expect(summary).toContain("Scanning starts on the next scan");
        expect(summary).toContain("Every DoiT customer will see this recipe");
    });

    it("warns that a general recipe will not scan", () => {
        const summary = summarizeSaveComposerRecipe({
            recipe: { ...completedRecipe, provider: "general" },
        });

        expect(summary).toContain("Status: Draft");
        expect(summary).toContain("Will not scan");
        expect(summary).not.toContain("Scanning starts on the next scan");
    });

    it("ignores nested visibility and tenant fields in the approval summary", () => {
        const summary = summarizeSaveComposerRecipe({
            recipe: { ...completedRecipe, customer: "doit", isPublic: true },
        });

        expect(summary).toContain("Status: Draft");
        expect(summary).not.toContain("Every DoiT customer will see this recipe");
    });

    it("quotes recipe metadata so it cannot inject extra summary lines", () => {
        const summary = summarizeSaveComposerRecipe({
            recipe: { ...completedRecipe, title: "Unsafe\nStatus: Published" },
        });

        expect(summary).toContain('"Unsafe\\nStatus: Published"');
        expect(summary).not.toContain("Unsafe\nStatus: Published");
    });
});
