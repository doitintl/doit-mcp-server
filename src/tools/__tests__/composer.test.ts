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

    it("reports an unexpected validation response as an API response error", async () => {
        response = () => new Response(JSON.stringify({ unexpected: true }), { status: 200 });

        const result = await handleValidateComposerRecipeRequest({ recipe }, "fixture-token");

        expect(result.isError).toBe(true);
        expect(responseText(result)).toContain("Unexpected validation response");
        expect(responseText(result)).toContain("Nothing was saved");
        expect(responseText(result)).not.toContain("Invalid arguments");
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
        const largeRecipe = { ...recipe, query };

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

    it("drops completed dry-run fields from the save request", async () => {
        await handleSaveComposerRecipeRequest({ recipe: completedRecipe }, "fixture-token");

        const sentBody = JSON.parse(String(requests[0].options.body));
        expect(sentBody).toEqual({ recipe, isPublic: false });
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

    it.each([
        ["an empty", null],
        ["an unexpected", { recipeId: "321" }],
    ])("reports an unknown outcome for %s success response", async (_label, body) => {
        response = () => new Response(body === null ? null : JSON.stringify(body), { status: 201 });

        const result = await handleSaveComposerRecipeRequest({ recipe }, "fixture-token");

        expect(result.isError).toBe(true);
        expect(responseText(result)).toContain("Unexpected save response");
        expect(responseText(result)).toContain("outcome is unknown");
        expect(responseText(result)).toContain("list_composer_recipes");
        expect(responseText(result)).not.toContain("Invalid arguments");
    });

    it("warns that a 502 has an unknown outcome and must not be retried blindly", async () => {
        response = () => new Response(JSON.stringify({ detail: "timeout" }), { status: 502 });

        const result = await handleSaveComposerRecipeRequest({ recipe }, "fixture-token");

        expect(result.isError).toBe(true);
        expect(responseText(result)).toContain("HTTP 502");
        expect(responseText(result)).toContain("may already have been applied");
        expect(responseText(result)).toContain("do not repeat it blindly");
    });

    it("marks a retryable 503 problem response as safe to retry", async () => {
        const problem = { code: "service_unavailable", detail: "unavailable", retryable: true };
        response = () => new Response(JSON.stringify(problem), { status: 503 });

        const result = await handleSaveComposerRecipeRequest({ recipe }, "fixture-token");

        expect(result.isError).toBe(true);
        expect(responseText(result)).toContain("before any write");
        expect(responseText(result)).toContain("safe to retry");
        expect(responseText(result)).not.toContain("do not repeat it blindly");
    });

    it.each([
        ["a proxy text body", "upstream connect error or disconnect/reset before headers"],
        ["a problem not marked retryable", JSON.stringify({ code: "unavailable" })],
    ])("treats a 503 with %s as an unknown outcome", async (_label, body) => {
        response = () => new Response(body, { status: 503 });

        const result = await handleSaveComposerRecipeRequest({ recipe }, "fixture-token");

        expect(result.isError).toBe(true);
        expect(responseText(result)).toContain("may already have been applied");
        expect(responseText(result)).not.toContain("safe to retry");
    });

    it("falls back to the generic HTTP error when the problem body exceeds the cap", async () => {
        const problem = {
            errors: [
                {
                    path: "/query",
                    code: "oversized_problem",
                    message: "x".repeat(1_000_001),
                },
            ],
        };
        response = () => new Response(JSON.stringify(problem), { status: 400 });

        const result = await handleSaveComposerRecipeRequest({ recipe }, "fixture-token");

        expect(result.isError).toBe(true);
        expect(responseText(result)).toContain("HTTP 400");
        expect(responseText(result)).not.toContain('"path":');
        expect(responseText(result)).not.toContain("oversized_problem");
    });

    it("falls back to the generic HTTP error for invalid problem JSON", async () => {
        response = () => new Response("not-json", { status: 400 });

        const result = await handleSaveComposerRecipeRequest({ recipe }, "fixture-token");

        expect(result.isError).toBe(true);
        expect(responseText(result)).toContain("HTTP 400: not-json");
        expect(responseText(result)).not.toContain('"errors":');
    });

    it("falls back to the generic HTTP error when a 4xx has no errors array", async () => {
        const problem = { detail: "Save is disabled" };
        response = () => new Response(JSON.stringify(problem), { status: 400 });

        const result = await handleSaveComposerRecipeRequest({ recipe }, "fixture-token");

        expect(result.isError).toBe(true);
        expect(responseText(result)).toContain("HTTP 400: Save is disabled");
        expect(responseText(result)).not.toContain('"errors":');
    });
});

describe("save_composer_recipe approval summary", () => {
    it("shows caller-authored metadata and the published doit customer warning", () => {
        const summary = summarizeSaveComposerRecipe({
            recipe: completedRecipe,
            isPublic: true,
            customerContext: "doit",
        });

        expect(summary).toContain('Save Composer recipe: "Low CPU EC2 instances"');
        expect(summary).toContain("Status: Published");
        expect(summary).toContain('Customer: "doit"');
        expect(summary).toContain('Provider: "Derived on save"');
        expect(summary).toContain('Severity: "high"');
        expect(summary).toContain('Pillars: ["Cost"]');
        expect(summary).toContain("Query nodes: 1");
        expect(summary).toContain('Issued resource: "node-1"');
        expect(summary).toContain("other providers scan on the next run");
        expect(summary).toContain("General recipes will not scan");
        expect(summary).toContain("Every DoiT customer will see this recipe");
    });

    it("uses current pillars and nodes instead of stale completed metadata", () => {
        const editedRecipe = {
            ...completedRecipe,
            pillar: ["Security"],
            standard: ["CIS"],
            provider: "general",
            pillars: { cost: true },
            query: {
                ...completedRecipe.query,
                "node-2": { ...node, id: "node-2", resourceClass: "gcpComputeInstance" },
            },
        };

        const summary = summarizeSaveComposerRecipe({ recipe: editedRecipe });

        expect(summary).toContain('Pillars: ["Security"]');
        expect(summary).toContain('Standards: ["CIS"]');
        expect(summary).toContain("Query nodes: 2");
        expect(summary).toContain('Provider: "Derived on save"');
        expect(summary).not.toContain('Provider: "aws"');
        expect(summary).not.toContain('Pillars: ["cost"]');
        expect(summary).toContain("General recipes will not scan");
    });

    it("ignores nested visibility and tenant fields in the approval summary", () => {
        const summary = summarizeSaveComposerRecipe({
            recipe: { ...completedRecipe, customer: "doit", isPublic: true },
        });

        expect(summary).toContain("Status: Draft");
        expect(summary).not.toContain("Every DoiT customer will see this recipe");
    });

    it("shows the text fields and resource classes that will be saved", () => {
        const editedRecipe = {
            ...recipe,
            remediationSteps: "Stop idle instances",
            impactExplanation: "Idle instances cost money",
            referenceUrl: "https://example.com/guide",
            issuedResourceClass: "awsEC2Instance",
            query: {
                ...recipe.query,
                "node-2": { ...node, id: "node-2", resourceClass: "awsEBSVolume" },
                "node-3": { ...node, id: "node-3" },
            },
        };

        const summary = summarizeSaveComposerRecipe({ recipe: editedRecipe });

        expect(summary).toContain('Resource classes: "awsEC2Instance", "awsEBSVolume"');
        expect(summary).toContain('Issued resource class: "awsEC2Instance"');
        expect(summary).toContain('Description: "Average CPU below 25 percent"');
        expect(summary).toContain('Remediation steps: "Stop idle instances"');
        expect(summary).toContain('Impact explanation: "Idle instances cost money"');
        expect(summary).toContain('Reference URL: "https://example.com/guide"');
    });

    it("omits text fields the recipe does not set", () => {
        const { description: _description, ...recipeWithoutText } = recipe;

        const summary = summarizeSaveComposerRecipe({ recipe: recipeWithoutText });

        expect(summary).not.toContain("Description:");
        expect(summary).not.toContain("Remediation steps:");
        expect(summary).not.toContain("Reference URL:");
    });

    it("shows long remediation text up to 1,000 characters", () => {
        const remediationSteps = `${"a".repeat(997)}tail`;

        const summary = summarizeSaveComposerRecipe({
            recipe: { ...recipe, remediationSteps },
        });

        const expectedValue = JSON.stringify(`${"a".repeat(997)}...`);
        expect(summary).toContain(`Remediation steps: ${expectedValue}`);
    });

    it("quotes recipe metadata so it cannot inject extra summary lines", () => {
        const summary = summarizeSaveComposerRecipe({
            recipe: { ...completedRecipe, title: "Unsafe\nStatus: Published" },
        });

        expect(summary).toContain('"Unsafe\\nStatus: Published"');
        expect(summary).not.toContain("Unsafe\nStatus: Published");
    });
});
