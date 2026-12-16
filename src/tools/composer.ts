import { z } from "zod";
import { APPROVAL_GATED_DESCRIPTION } from "../utils/approval.js";
import { zodToMcpInputSchema } from "../utils/schemaHelpers.js";
import {
    createErrorResponse,
    createSuccessResponse,
    DOIT_API_BASE,
    formatZodError,
    handleGeneralError,
    makeDoitRequest,
    resolveCustomerContext,
} from "../utils/util.js";

const COMPOSER_RECIPES_URL = `${DOIT_API_BASE}/insights/v2/recipes`;
const MAX_PROBLEM_BODY_LENGTH = 1_000_000;
const MAX_SUMMARY_VALUE_LENGTH = 160;

type RecipeCondition = {
    isNull?: boolean | null;
    negate?: boolean | null;
    operator?: "=" | ">=" | "<=" | "RegEx" | null;
    value?: unknown;
    exist?: boolean;
    keyCondition?: RecipeCondition;
    valueCondition?: Record<string, unknown> | null;
};

const RecipeConditionSchema: z.ZodType<RecipeCondition> = z.lazy(() =>
    z.object({
        isNull: z.boolean().nullable().optional(),
        negate: z.boolean().nullable().optional(),
        operator: z.enum(["=", ">=", "<=", "RegEx"]).nullable().optional(),
        value: z.unknown().optional(),
        exist: z.boolean().optional(),
        keyCondition: RecipeConditionSchema.optional(),
        valueCondition: z.record(z.string(), z.unknown()).nullable().optional(),
    })
);

type RecipeFiltersGroup = {
    id: number;
    operator: "and" | "or";
    childrenGroups?: RecipeFiltersGroup[];
};

const RecipeFiltersGroupSchema: z.ZodType<RecipeFiltersGroup> = z.lazy(() =>
    z.object({
        id: z.number().int(),
        operator: z.enum(["and", "or"]),
        childrenGroups: z.array(RecipeFiltersGroupSchema).optional(),
    })
);

const RecipePropertyFilterSchema = z.object({
    group: z.number().int(),
    conditions: z.array(z.array(RecipeConditionSchema)),
    timespan: z
        .object({
            relation: z.enum(["last", "next", "this"]),
            value: z.number(),
            unit: z.enum(["day", "week", "month"]),
        })
        .nullable()
        .optional(),
    aggregation: z.string().nullable().optional(),
    pointsAggregation: z.enum(["Avg", "Sum", "Min", "Max"]).nullable().optional(),
});

const RecipeQueryNodeSchema = z.object({
    id: z.string().min(1),
    title: z.string().min(1),
    resourceClass: z.string().min(1).describe("Class ID from list_composer_resource_classes."),
    filtersGroups: RecipeFiltersGroupSchema,
    properties: z.record(z.string(), RecipePropertyFilterSchema),
    comparisons: z.record(
        z.string(),
        z.record(
            z.string(),
            z.record(
                z.string(),
                z.object({
                    operator: z.enum(["=", "!=", ">", "<", ">=", "<="]),
                })
            )
        )
    ),
    relations: z.record(
        z.string(),
        z.record(
            z.string(),
            z.object({
                negate: z.boolean().describe("Only false is supported by the recipe editor."),
                properties: z.record(z.string(), RecipePropertyFilterSchema).optional(),
            })
        )
    ),
    arrayParentToContainsCondition: z.record(z.string(), z.boolean()),
    groupBy: z.record(z.string(), z.unknown()).optional(),
});

const CompletedPillarsSchema = z.object({
    cost: z.boolean().optional(),
    operations: z.boolean().optional(),
    performance: z.boolean().optional(),
    security: z.boolean().optional(),
    compliance: z.string().optional(),
});

const RecipeQuerySchema = z.record(z.string(), RecipeQueryNodeSchema);

export const ComposerRecipeSchema = z.object({
    query: RecipeQuerySchema.describe("1 to 20 query nodes keyed by ID."),
    title: z.string().optional().describe("Required by server-side validation."),
    description: z.string().optional(),
    severity: z.enum(["critical", "high", "medium", "low"]).optional(),
    pillar: z
        .array(z.enum(["Security", "Cost", "Operations", "Performance"]))
        .optional()
        .describe("Governance pillars selected in the recipe editor."),
    standard: z.array(z.string()).optional(),
    issuedResource: z.string().optional().describe("Query node that produces findings."),
    issuedResourceClass: z.string().optional(),
    remediationSteps: z.string().optional(),
    impactExplanation: z.string().optional(),
    referenceUrl: z.string().optional(),
    provider: z.string().optional().describe("Derived by dry-run completion when omitted."),
    pillars: CompletedPillarsSchema.optional().describe("Completed pillar mapping from dry run."),
    visualizationState: z.record(z.string(), z.unknown()).optional(),
    manualRemediation: z.record(z.string(), z.unknown()).optional(),
    remediationMetadata: z.record(z.string(), z.unknown()).optional(),
    customer: z.string().optional().describe("Verified tenant returned by dry run."),
    author: z.string().optional().describe("Verified actor returned by dry run."),
    lastUpdatedBy: z.string().optional(),
    isPublic: z
        .boolean()
        .optional()
        .describe("Completed visibility; the top-level save argument controls publication."),
});

const CustomerContextSchema = z
    .string()
    .min(1)
    .optional()
    .describe("Customer tenant for this request; defaults to the connection's selected customer.");

export const ValidateComposerRecipeArgumentsSchema = z.object({
    recipe: ComposerRecipeSchema.describe("Full caller-authored recipe to check without saving."),
    customerContext: CustomerContextSchema,
});

export const SaveComposerRecipeArgumentsSchema = z.object({
    recipe: ComposerRecipeSchema.describe(
        "Completed recipe returned by validate_composer_recipe after its errors are resolved."
    ),
    isPublic: z.boolean().default(false).describe("Publish when true; defaults to Draft."),
    customerContext: CustomerContextSchema,
});

const RecipeIssueSchema = z.object({
    path: z.string(),
    code: z.string(),
    message: z.string(),
});

const DryRunResponseSchema = z.object({
    valid: z.boolean(),
    recipe: z.unknown(),
    errors: z.array(RecipeIssueSchema),
    warnings: z.array(RecipeIssueSchema),
});

const SaveResponseSchema = z.union([
    z.object({ recipeId: z.number().int() }),
    z.object({ errors: z.array(RecipeIssueSchema).min(1) }),
]);

const SaveProblemSchema = z.object({
    code: z.string().optional(),
    title: z.string().optional(),
    detail: z.string().optional(),
    retryable: z.boolean().optional(),
    errors: z.array(RecipeIssueSchema).min(1),
});

export const validateComposerRecipeTool = {
    name: "validate_composer_recipe",
    title: "Validate Composer recipe",
    coversEndpoint: null,
    description:
        "Checks a full Composer recipe without saving it. Returns valid, the completed recipe, " +
        "every validation error with its path, and warnings; valid:false is a normal result to " +
        "repair. Use list_composer_resource_classes and get_composer_resource_class_schema to " +
        "choose supported classes, properties, relations, and metrics. The separate " +
        "save_composer_recipe tool saves a validated recipe after user approval.",
    inputSchema: zodToMcpInputSchema(ValidateComposerRecipeArgumentsSchema),
    annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true,
    },
    _meta: {
        "openai/toolInvocation/invoking": "Validating Composer recipe...",
        "openai/toolInvocation/invoked": "Composer recipe validated",
    },
    securitySchemes: [{ type: "oauth2", scopes: ["read_data"] }],
};

export const saveComposerRecipeTool = {
    name: "save_composer_recipe",
    title: "Save Composer recipe",
    coversEndpoint: null,
    description:
        "Creates one recipe from the completed recipe returned by validate_composer_recipe; " +
        "the API validates it again. Use when the user has requested the save and reviewed the " +
        "completed recipe and warnings. isPublic defaults to false. Saving is not idempotent: " +
        "after an unknown-outcome 502, inspect list_composer_recipes before another save; a " +
        `503 is refused before any write and is safe to retry. ${APPROVAL_GATED_DESCRIPTION}`,
    inputSchema: zodToMcpInputSchema(SaveComposerRecipeArgumentsSchema),
    annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        openWorldHint: true,
    },
    _meta: {
        "openai/toolInvocation/invoking": "Saving Composer recipe...",
        "openai/toolInvocation/invoked": "Composer recipe saved",
    },
    securitySchemes: [{ type: "oauth2", scopes: ["read_data", "write_data"] }],
};

async function readSaveProblem(response: Response): Promise<unknown> {
    if (response.status < 400 || response.status >= 500) return undefined;

    try {
        const raw = await response.text();
        if (raw.length > MAX_PROBLEM_BODY_LENGTH) return undefined;

        const parsed = SaveProblemSchema.safeParse(JSON.parse(raw));
        if (!parsed.success) return undefined;

        return { status: response.status, ...parsed.data };
    } catch {
        return undefined;
    }
}

export async function handleValidateComposerRecipeRequest(args: any, token: string) {
    try {
        const { customerContext } = ValidateComposerRecipeArgumentsSchema.parse(args);
        const data = await makeDoitRequest<unknown>(`${COMPOSER_RECIPES_URL}?dryRun=true`, token, {
            method: "POST",
            readOnly: true,
            body: { recipe: args.recipe },
            appendParams: false,
            customerContext,
            timeoutMs: 30_000,
        });
        const result = DryRunResponseSchema.parse(data);

        return createSuccessResponse(JSON.stringify(result, null, 2));
    } catch (error) {
        if (error instanceof z.ZodError) return createErrorResponse(formatZodError(error));

        return handleGeneralError(error, "validating Composer recipe");
    }
}

export async function handleSaveComposerRecipeRequest(args: any, token: string) {
    let saveProblem: unknown;

    try {
        const { isPublic, customerContext } = SaveComposerRecipeArgumentsSchema.parse(args);
        const data = await makeDoitRequest<unknown>(COMPOSER_RECIPES_URL, token, {
            method: "POST",
            body: { recipe: args.recipe, isPublic },
            appendParams: false,
            customerContext,
            timeoutMs: 30_000,
            onErrorResponse: async (response) => {
                saveProblem = await readSaveProblem(response);
            },
        });
        const result = SaveResponseSchema.parse(data);

        if ("errors" in result) {
            return createErrorResponse(JSON.stringify(result, null, 2));
        }

        return createSuccessResponse(JSON.stringify(result, null, 2));
    } catch (error) {
        if (error instanceof z.ZodError) return createErrorResponse(formatZodError(error));
        if (saveProblem) return createErrorResponse(JSON.stringify(saveProblem, null, 2));

        return handleGeneralError(error, "saving Composer recipe");
    }
}

type ComposerRecipe = z.infer<typeof ComposerRecipeSchema>;

function summaryValue(value: unknown, fallback: string): string {
    if (typeof value !== "string" || value.length === 0) return JSON.stringify(fallback);

    let bounded = value;
    if (value.length > MAX_SUMMARY_VALUE_LENGTH) {
        bounded = `${value.slice(0, MAX_SUMMARY_VALUE_LENGTH - 3)}...`;
    }

    return JSON.stringify(bounded);
}

function recipePillars(recipe: ComposerRecipe): string[] {
    if (recipe.pillars) {
        const enabledPillars = Object.entries(recipe.pillars)
            .filter(([, enabled]) => enabled === true)
            .map(([name]) => name);
        if (recipe.pillars.compliance) enabledPillars.push(recipe.pillars.compliance);

        return enabledPillars;
    }

    return recipe.pillar ? [...recipe.pillar] : [];
}

export function summarizeSaveComposerRecipe(args: any): string {
    const parsed = SaveComposerRecipeArgumentsSchema.parse(args);
    const { recipe } = parsed;
    const customerContext = resolveCustomerContext(parsed.customerContext);
    const visibility = parsed.isPublic ? "Published" : "Draft";
    const provider = typeof recipe.provider === "string" ? recipe.provider : "Derived on save";
    const pillars = recipePillars(recipe);
    const lines = [
        `Save Composer recipe: ${summaryValue(recipe.title, "Untitled")}`,
        `Status: ${visibility}`,
        `Customer: ${summaryValue(customerContext, "Connection default")}`,
        `Provider: ${summaryValue(provider, "Derived on save")}`,
        `Severity: ${summaryValue(recipe.severity, "medium")}`,
        `Pillars: ${JSON.stringify(pillars)}`,
        `Query nodes: ${Object.keys(recipe.query).length}`,
        `Issued resource: ${summaryValue(recipe.issuedResource, "Derived on save")}`,
        provider === "general" ? "Will not scan" : "Scanning starts on the next scan",
        "Save is not idempotent.",
    ];

    if (parsed.isPublic && customerContext === "doit") {
        lines.push("Every DoiT customer will see this recipe");
    }

    return lines.join("\n");
}
