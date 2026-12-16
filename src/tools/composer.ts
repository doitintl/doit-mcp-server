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
const MAX_SUMMARY_TEXT_LENGTH = 1_000;
const SAVE_UNKNOWN = "Unexpected save response; outcome is unknown. Check list_composer_recipes.";
const SAVE_RETRY_MESSAGE = "HTTP 503: Save refused before any write; it is safe to retry later.";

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
    groupBy: z
        .record(z.string(), z.unknown())
        .optional()
        .describe(
            "Unsupported in this recipe format: validation rejects any groupBy with " +
                "query.group_by_unsupported. Omit it."
        ),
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
});

type ComposerRecipe = z.infer<typeof ComposerRecipeSchema>;

const DECLARED_RECIPE_FIELDS = new Set<string>(Object.keys(ComposerRecipeSchema.shape));

const SUMMARY_TEXT_FIELDS = [
    ["Issued resource class", "issuedResourceClass", MAX_SUMMARY_VALUE_LENGTH],
    ["Description", "description", MAX_SUMMARY_TEXT_LENGTH],
    ["Remediation steps", "remediationSteps", MAX_SUMMARY_TEXT_LENGTH],
    ["Impact explanation", "impactExplanation", MAX_SUMMARY_TEXT_LENGTH],
    ["Reference URL", "referenceUrl", MAX_SUMMARY_TEXT_LENGTH],
] as const;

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
        "Current caller-authored recipe, not the completed dry-run output. Only the fields " +
            "declared here are sent; completed fields such as provider and pillars are dropped. " +
            "Validate again after any edit."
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

const RetryableRefusalSchema = z.object({ retryable: z.literal(true) });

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
    coversEndpoint: "post:/insights/v2/recipes",
    description:
        "Creates one recipe from the current caller-authored recipe after dry-run review; " +
        "the API completes and validates it again. Use when the user has requested the save " +
        "and reviewed the completed recipe and warnings. isPublic defaults to false. " +
        "Saving is not idempotent: " +
        "after an unknown-outcome 502, inspect list_composer_recipes before another save. " +
        "Only a 503 Problem Details response marked retryable was refused before any write " +
        "and is safe to retry; treat any other 5xx as an unknown outcome. " +
        APPROVAL_GATED_DESCRIPTION,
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

function isClientErrorStatus(status: number): boolean {
    return status >= 400 && status < 500;
}

async function readProblemBody(response: Response): Promise<unknown> {
    const isReadableStatus = isClientErrorStatus(response.status) || response.status === 503;
    if (!isReadableStatus) return undefined;

    try {
        const raw = await response.text();
        if (raw.length > MAX_PROBLEM_BODY_LENGTH) return undefined;

        return JSON.parse(raw);
    } catch {
        return undefined;
    }
}

function saveProblemFrom(status: number, problemBody: unknown): unknown {
    if (!isClientErrorStatus(status)) return undefined;

    const parsed = SaveProblemSchema.safeParse(problemBody);
    if (!parsed.success) return undefined;

    return { status, ...parsed.data };
}

function isRetryableRefusal(status: number, problemBody: unknown): boolean {
    if (status !== 503) return false;

    return RetryableRefusalSchema.safeParse(problemBody).success;
}

function declaredRecipeFields(recipe: Record<string, unknown>): Record<string, unknown> {
    const isDeclaredEntry = ([field]: [string, unknown]) => DECLARED_RECIPE_FIELDS.has(field);
    const declaredEntries = Object.entries(recipe).filter(isDeclaredEntry);

    return Object.fromEntries(declaredEntries);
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
        const result = DryRunResponseSchema.safeParse(data);
        if (!result.success) {
            return createErrorResponse(
                "Unexpected validation response from the API. Nothing was saved; retry the dry run."
            );
        }

        return createSuccessResponse(JSON.stringify(result.data, null, 2));
    } catch (error) {
        if (error instanceof z.ZodError) return createErrorResponse(formatZodError(error));

        return handleGeneralError(error, "validating Composer recipe");
    }
}

export async function handleSaveComposerRecipeRequest(args: any, token: string) {
    let saveProblem: unknown;
    let refusedBeforeWrite = false;

    try {
        const { isPublic, customerContext } = SaveComposerRecipeArgumentsSchema.parse(args);
        const recipe = declaredRecipeFields(args.recipe);
        const data = await makeDoitRequest<unknown>(COMPOSER_RECIPES_URL, token, {
            method: "POST",
            body: { recipe, isPublic },
            appendParams: false,
            customerContext,
            timeoutMs: 30_000,
            onErrorResponse: async (response) => {
                const problemBody = await readProblemBody(response);
                saveProblem = saveProblemFrom(response.status, problemBody);
                refusedBeforeWrite = isRetryableRefusal(response.status, problemBody);
            },
        });
        const result = SaveResponseSchema.safeParse(data);
        if (!result.success) {
            return createErrorResponse(SAVE_UNKNOWN);
        }

        if ("errors" in result.data) {
            return createErrorResponse(JSON.stringify(result.data, null, 2));
        }

        return createSuccessResponse(JSON.stringify(result.data, null, 2));
    } catch (error) {
        if (error instanceof z.ZodError) return createErrorResponse(formatZodError(error));
        if (saveProblem) return createErrorResponse(JSON.stringify(saveProblem, null, 2));
        if (refusedBeforeWrite) return createErrorResponse(SAVE_RETRY_MESSAGE);

        return handleGeneralError(error, "saving Composer recipe");
    }
}

function summaryValue(value: unknown, fallback: string, limit = MAX_SUMMARY_VALUE_LENGTH): string {
    if (typeof value !== "string" || value.length === 0) return JSON.stringify(fallback);

    let bounded = value;
    if (value.length > limit) {
        bounded = `${value.slice(0, limit - 3)}...`;
    }

    return JSON.stringify(bounded);
}

function resourceClassesLine(recipe: ComposerRecipe): string {
    const resourceClasses = Object.values(recipe.query).map((node) => node.resourceClass);
    const uniqueResourceClasses = [...new Set(resourceClasses)];
    const quoteResourceClass = (resourceClass: string) => summaryValue(resourceClass, "");
    const quotedResourceClasses = uniqueResourceClasses.map(quoteResourceClass);

    return `Resource classes: ${quotedResourceClasses.join(", ")}`;
}

function textFieldLines(recipe: ComposerRecipe): string[] {
    const presentFields = SUMMARY_TEXT_FIELDS.filter(([, field]) => recipe[field]);

    return presentFields.map(([label, field, limit]) => {
        const value = summaryValue(recipe[field], "", limit);

        return `${label}: ${value}`;
    });
}

export function summarizeSaveComposerRecipe(args: any): string {
    const parsed = SaveComposerRecipeArgumentsSchema.parse(args);
    const { recipe } = parsed;
    const customerContext = resolveCustomerContext(parsed.customerContext);
    const visibility = parsed.isPublic ? "Published" : "Draft";
    const lines = [
        `Save Composer recipe: ${summaryValue(recipe.title, "Untitled")}`,
        `Status: ${visibility}`,
        `Customer: ${summaryValue(customerContext, "Connection default")}`,
        'Provider: "Derived on save"',
        `Severity: ${summaryValue(recipe.severity, "medium")}`,
        `Pillars: ${JSON.stringify(recipe.pillar ?? [])}`,
        `Query nodes: ${Object.keys(recipe.query).length}`,
        resourceClassesLine(recipe),
        `Issued resource: ${summaryValue(recipe.issuedResource, "Derived on save")}`,
        ...textFieldLines(recipe),
        "General recipes will not scan; other providers scan on the next run.",
        "Save is not idempotent.",
    ];

    if (recipe.standard?.length) {
        lines.push(`Standards: ${JSON.stringify(recipe.standard)}`);
    }
    if (parsed.isPublic && customerContext === "doit") {
        lines.push("Every DoiT customer will see this recipe");
    }

    return lines.join("\n");
}
