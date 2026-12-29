import { z } from "zod";
import type { BudgetDetails, BudgetsResponse } from "../types/budgets.js";
import {
    BUDGET_DATA_SOURCE_VALUES,
    BUDGET_METRIC_VALUES,
    BUDGET_PUBLIC_VALUES,
    BUDGET_TIME_INTERVAL_VALUES,
    BUDGET_TYPE_VALUES,
    COLLABORATOR_ROLE_VALUES,
    CURRENCY_VALUES,
    SCOPE_MODE_VALUES,
    SCOPE_TYPE_VALUES,
} from "../types/budgets.js";
import { zodToMcpInputSchema } from "../utils/schemaHelpers.js";
import {
    createErrorResponse,
    createSuccessResponse,
    DOIT_API_BASE,
    formatEnumValues,
    formatZodError,
    handleGeneralError,
    makeDoitRequest,
    matchByName,
} from "../utils/util.js";

export const BUDGETS_BASE_URL = `${DOIT_API_BASE}/analytics/v1/budgets`;

export const DEFAULT_MAX_RESULTS_BUDGETS = "50";

export const ListBudgetsArgumentsSchema = z.object({
    maxResults: z
        .string()
        .optional()
        .describe(
            `The maximum number of results to return in a single page. Defaults to ${DEFAULT_MAX_RESULTS_BUDGETS}; maximum 250 (larger values are rejected).`
        ),
    pageToken: z
        .string()
        .optional()
        .describe("Page token, returned by a previous call, to request the next page of results."),
    filter: z
        .string()
        .optional()
        .describe(
            'An expression for filtering the results. Syntax: "key:value". Available keys: owner, budgetName, lastModified in ms (at or after; also orders by update time), riskStatus (one of atRisk, onTrack, unknown). Multiple filters can be connected using a pipe |. Note that using different keys in the same filter results in "AND". The owner key can be repeated, and repeated owner values are combined with "OR"; for budgetName (exact, case-sensitive), lastModified and riskStatus only the first occurrence is honored.'
        ),
    name: z
        .string()
        .optional()
        .describe(
            "Server-side case-insensitive substring filter on budget names, applied before pagination (nameContains)."
        ),
    minCreationTime: z
        .string()
        .optional()
        .describe(
            "Min value for budget creation time, in milliseconds since the POSIX epoch. Only budgets created after or at this timestamp are returned."
        ),
    maxCreationTime: z
        .string()
        .optional()
        .describe(
            "Max value for budget creation time, in milliseconds since the POSIX epoch. Only budgets created before or at this timestamp are returned."
        ),
});

export const listBudgetsTool = {
    name: "list_budgets",
    title: "List budgets",
    coversEndpoint: "get:/analytics/v1/budgets",
    description:
        "Use this when the user wants to see their cloud spending budgets or check budget status. Returns a paginated list of budgets with names, amounts, and utilization. Do NOT use this for cost analysis (use run_query) or spending alerts (use list_alerts).",
    inputSchema: zodToMcpInputSchema(ListBudgetsArgumentsSchema),
    annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true,
    },
    _meta: {
        "openai/toolInvocation/invoking": "Loading budgets...",
        "openai/toolInvocation/invoked": "Budgets loaded",
    },
    securitySchemes: [{ type: "oauth2", scopes: ["read_data"] }],
};

export const GetBudgetArgumentsSchema = z
    .object({
        id: z.string().min(1).optional().describe("The ID of the budget to retrieve."),
        name: z
            .string()
            .optional()
            .describe(
                "Case-insensitive partial name lookup in the 200 most recent budgets only. Multiple matches return an ambiguity error. ID takes precedence."
            ),
    })
    .refine((d) => d.id || d.name, { message: "Either id or name must be provided." });

export const getBudgetTool = {
    name: "get_budget",
    title: "Get budget",
    coversEndpoint: "get:/analytics/v1/budgets/{id}",
    description:
        "Use this when the user wants to view the details and current utilization of a specific budget. Accepts either the budget ID or a partial name (case-insensitive). Do NOT use this for listing all budgets (use list_budgets) or cost analysis (use run_query).",
    inputSchema: zodToMcpInputSchema(GetBudgetArgumentsSchema),
    annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true,
    },
    _meta: {
        "openai/toolInvocation/invoking": "Loading budget details...",
        "openai/toolInvocation/invoked": "Budget details loaded",
    },
    securitySchemes: [{ type: "oauth2", scopes: ["read_data"] }],
};

const BudgetScopeSchema = z.object({
    id: z.string().describe("The field to filter on."),
    type: z
        .enum(SCOPE_TYPE_VALUES)
        .describe(`The dimension type. Accepted values: ${formatEnumValues(SCOPE_TYPE_VALUES)}.`),
    mode: z
        .enum(SCOPE_MODE_VALUES)
        .optional()
        .describe(`Filter mode; defaults to 'is'. Accepted values: ${formatEnumValues(SCOPE_MODE_VALUES)}.`),
    inverse: z.boolean().optional().describe("Set to true to exclude the values."),
    values: z.array(z.string()).optional().describe("Values to filter on."),
    caseInsensitive: z
        .boolean()
        .optional()
        .describe(
            "Case-insensitive string matching. Applies only to starts_with, ends_with and contains modes. Defaults to false."
        ),
    includeNull: z.boolean().optional().describe("Also match rows where this dimension is null. Defaults to false."),
});

const RolloverSchema = z.object({
    enabled: z.boolean().describe("Whether unspent budget carries over to the next period."),
    limit: z
        .number()
        .int()
        .describe(
            "Number of previous periods whose unspent budget carries over; at least 1 when enabled. At most 90 for day, 52 for week, 12 for month, 8 for quarter and 5 for year."
        ),
});

const CollaboratorSchema = z.object({
    email: z.string().email().describe("Email address of the collaborator."),
    role: z
        .enum(COLLABORATOR_ROLE_VALUES)
        .describe(`Role of the collaborator. Accepted values: ${formatEnumValues(COLLABORATOR_ROLE_VALUES)}.`),
});

const BudgetAlertSchema = z.object({
    percentage: z.number().describe("Alert threshold as a percentage of the budget amount."),
});

const SlackChannelSchema = z.object({
    customerId: z.string().optional().describe("Customer ID for the Slack channel."),
    id: z.string().min(1).describe("Slack channel ID (required)."),
    name: z.string().min(1).describe("Slack channel name (required)."),
    shared: z.boolean().optional().describe("Whether the channel is shared."),
    type: z.string().optional().describe("Slack channel type."),
    workspace: z.string().optional().describe("Slack workspace identifier."),
});

const REMOVED_SCOPE_MESSAGE =
    "'scope' was removed from the budgets API. Send the same allocation IDs as scopes: [{ id: 'attribution', type: 'attribution', values: [<allocation IDs>] }].";

// Declared, not left out: an MCP server that parses arguments against this schema's shape drops
// unknown keys before the handler runs, so a removed field must fail validation itself rather
// than be silently stripped while the rest of the request still applies.
const RemovedScopeSchema = z
    .never({ error: REMOVED_SCOPE_MESSAGE })
    .optional()
    .describe(
        "Removed; any value is rejected. Use scopes with { id: 'attribution', type: 'attribution', values: [<allocation IDs>] } instead."
    );

const CreateBudgetBaseSchema = z.object({
    name: z.string().min(1).describe("Budget name (required, non-empty)."),
    amount: z.number().positive().optional().describe("Budget period amount. Required unless usePrevSpend is true."),
    currency: z
        .enum(CURRENCY_VALUES)
        .describe(`Currency code (required). Accepted values: ${formatEnumValues(CURRENCY_VALUES)}.`),
    type: z
        .enum(BUDGET_TYPE_VALUES)
        .describe(`Budget type (required). Accepted values: ${formatEnumValues(BUDGET_TYPE_VALUES)}.`),
    timeInterval: z
        .enum(BUDGET_TIME_INTERVAL_VALUES)
        .optional()
        .describe(
            `Recurring budget interval. Required for recurring budgets; ignored for fixed budgets. Accepted values: ${formatEnumValues(BUDGET_TIME_INTERVAL_VALUES)}.`
        ),
    startPeriod: z
        .number()
        .int()
        .min(1514764800000)
        .describe("Budget start date as a UNIX timestamp in milliseconds (required, on or after 2018-01-01 UTC)."),
    endPeriod: z
        .number()
        .int()
        .optional()
        .describe(
            "Fixed budget end date as a UNIX timestamp in milliseconds. Required if type is fixed, must not be set for recurring."
        ),
    description: z.string().optional().describe("Budget description."),
    usePrevSpend: z
        .boolean()
        .optional()
        .describe(
            "Use the last period's spend as the target amount for recurring budgets. Not allowed for fixed budgets, or with seasonalAmounts or an enabled rollover. Defaults to false."
        ),
    allowGrowth: z
        .boolean()
        .optional()
        .describe(
            "Apply growthPerPeriod to the amount each period. Must be true when growthPerPeriod is not 0; when omitted on create, it is true if growthPerPeriod is above 0. Not allowed for fixed budgets or with seasonalAmounts."
        ),
    growthPerPeriod: z
        .number()
        .nonnegative()
        .optional()
        .describe(
            "Growth percentage per period for recurring budgets, applied when allowGrowth is true. Must be >= 0, and 0 for fixed budgets. Defaults to 0."
        ),
    rollover: RolloverSchema.optional().describe(
        "Carry unspent budget from previous periods into the current one. Not allowed for fixed budgets, or with seasonalAmounts or usePrevSpend."
    ),
    dataSource: z
        .enum(BUDGET_DATA_SOURCE_VALUES)
        .optional()
        .describe(
            `Data source the budget is evaluated on. When omitted on create, billing-datahub if the customer has DataHub metrics, otherwise billing; omitted on update keeps the stored value. Accepted values: ${formatEnumValues(BUDGET_DATA_SOURCE_VALUES)}.`
        ),
    metric: z
        .enum(BUDGET_METRIC_VALUES)
        .optional()
        .describe(`Budget metric. Accepted values: ${formatEnumValues(BUDGET_METRIC_VALUES)}. Defaults to cost.`),
    public: z
        .enum(BUDGET_PUBLIC_VALUES)
        .optional()
        .describe(
            `Access for everyone in the customer's domain: editor can edit, viewer can view. Omit for a budget only collaborators can access. Accepted values: ${formatEnumValues(BUDGET_PUBLIC_VALUES)}.`
        ),
    scopes: z
        .array(BudgetScopeSchema)
        .min(1)
        .describe("Filters that define the scope of the budget (required, at least one)."),
    collaborators: z
        .array(CollaboratorSchema)
        .min(1)
        .optional()
        .describe(
            "List of permitted users to view/edit the budget. If provided, must include at least one collaborator with role 'owner'."
        ),
    alerts: z
        .array(BudgetAlertSchema)
        .max(3)
        .optional()
        .describe("List of up to three alert thresholds defined as a percentage of the amount."),
    recipients: z
        .array(z.string().email())
        .optional()
        .describe("List of email addresses to notify when reaching an alert threshold."),
    recipientsSlackChannels: z
        .array(SlackChannelSchema)
        .optional()
        .describe("List of Slack channels to notify when reaching an alert threshold."),
    seasonalAmounts: z
        .array(z.number())
        .optional()
        .describe(
            "Amount for each period of a recurring budget, in calendar order: 7 for day (Monday to Sunday), 12 for month, 4 for quarter, 5 for year. Not allowed for fixed budgets or week. When set, omit amount. Not combinable with allowGrowth, an enabled rollover or usePrevSpend. On update, [] with amount or usePrevSpend removes them."
        ),
    scope: RemovedScopeSchema,
});

const hasSeasonalAmounts = (data: any) => Array.isArray(data.seasonalAmounts) && data.seasonalAmounts.length > 0;

const createBudgetRefinements = <T extends z.ZodTypeAny>(schema: T) =>
    schema
        .refine((data: any) => data.type !== "fixed" || data.endPeriod !== undefined, {
            message: "'endPeriod' is required when type is 'fixed'",
        })
        .refine((data: any) => data.type !== "recurring" || data.endPeriod === undefined, {
            message: "'endPeriod' must not be set when type is 'recurring'",
        })
        .refine((data: any) => data.type !== "recurring" || data.timeInterval !== undefined, {
            message: "'timeInterval' is required when type is 'recurring'",
        })
        .refine(
            (data: any) =>
                data.usePrevSpend === true ||
                hasSeasonalAmounts(data) ||
                (data.amount !== undefined && data.amount > 0),
            {
                message:
                    "'amount' is required and must be positive unless 'usePrevSpend' is true or 'seasonalAmounts' is set",
            }
        )
        .refine((data: any) => !(hasSeasonalAmounts(data) && data.amount !== undefined), {
            message: "Omit 'amount' when 'seasonalAmounts' is set; the seasonal amounts are the budget amounts",
        })
        .refine((data: any) => !data.collaborators || data.collaborators.some((c: any) => c.role === "owner"), {
            message: "Collaborators must include at least one member with role 'owner'",
        });

export const CreateBudgetArgumentsSchema = createBudgetRefinements(CreateBudgetBaseSchema);

export const createBudgetTool = {
    name: "create_budget",
    title: "Create budget",
    coversEndpoint: "post:/analytics/v1/budgets",
    description:
        "Use this when the user wants to create a new cloud budget with spending limits and alert thresholds. Requires name, currency, type, startPeriod and scopes. Requires amount unless usePrevSpend is true, endPeriod for fixed budgets, and timeInterval for recurring budgets (ignored for fixed). Changes apply immediately. Do NOT use this for viewing existing budgets (use list_budgets or get_budget) or creating alerts (use create_alert).",
    inputSchema: zodToMcpInputSchema(CreateBudgetArgumentsSchema),
    annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        openWorldHint: true,
    },
    _meta: {
        "openai/toolInvocation/invoking": "Creating budget...",
        "openai/toolInvocation/invoked": "Budget created",
    },
    securitySchemes: [{ type: "oauth2", scopes: ["read_data", "write_data"] }],
};

export async function handleGetBudgetRequest(args: any, token: string) {
    try {
        const parsed = GetBudgetArgumentsSchema.parse(args);
        const { customerContext } = args;
        let resolvedId = parsed.id;

        if (!resolvedId && parsed.name) {
            const listData = await makeDoitRequest<BudgetsResponse>(`${BUDGETS_BASE_URL}?maxResults=200`, token, {
                method: "GET",
                customerContext,
            });
            const items = (listData?.budgets ?? []) as Array<{ id: string; budgetName: string }>;
            const result = matchByName(
                items.map((b) => ({ ...b, name: b.budgetName })),
                parsed.name
            );
            if ("error" in result) return createErrorResponse(result.error);
            // (multiple match case now handled as error by matchByName)
            resolvedId = result.resolved;
        }

        const url = `${BUDGETS_BASE_URL}/${encodeURIComponent(resolvedId as string)}`;
        const data = await makeDoitRequest<BudgetDetails>(url, token, { method: "GET", customerContext });
        if (!data) {
            return createErrorResponse("Failed to retrieve budget details");
        }
        return createSuccessResponse(JSON.stringify(data, null, 2));
    } catch (error) {
        if (error instanceof z.ZodError) return createErrorResponse(formatZodError(error));
        return handleGeneralError(error, "handling get budget request");
    }
}

export async function handleListBudgetsRequest(args: any, token: string) {
    try {
        const { maxResults, pageToken, filter, name, minCreationTime, maxCreationTime } =
            ListBudgetsArgumentsSchema.parse(args);
        const { customerContext } = args;

        const params = new URLSearchParams();
        params.append("maxResults", maxResults || DEFAULT_MAX_RESULTS_BUDGETS);
        if (pageToken) params.append("pageToken", pageToken);
        if (filter) params.append("filter", filter);
        if (name) params.append("nameContains", name);
        if (minCreationTime) params.append("minCreationTime", minCreationTime);
        if (maxCreationTime) params.append("maxCreationTime", maxCreationTime);

        const url = `${BUDGETS_BASE_URL}?${params}`;

        const data = await makeDoitRequest<BudgetsResponse>(url, token, {
            method: "GET",
            customerContext,
        });

        if (!data) {
            return createErrorResponse("Failed to retrieve budgets");
        }

        return createSuccessResponse(JSON.stringify({ ...data, budgets: data.budgets ?? [] }, null, 2));
    } catch (error) {
        if (error instanceof z.ZodError) return createErrorResponse(formatZodError(error));
        return handleGeneralError(error, "handling list budgets request");
    }
}

export async function handleCreateBudgetRequest(args: any, token: string) {
    try {
        const parsed = CreateBudgetArgumentsSchema.parse(args);
        const { customerContext } = args;

        const body = { ...parsed };

        const data = await makeDoitRequest<BudgetDetails>(BUDGETS_BASE_URL, token, {
            method: "POST",
            body,
            customerContext,
        });

        if (!data) {
            return createErrorResponse("Failed to create budget");
        }

        return createSuccessResponse(JSON.stringify(data, null, 2));
    } catch (error) {
        if (error instanceof z.ZodError) return createErrorResponse(formatZodError(error));
        return handleGeneralError(error, "handling create budget request");
    }
}

const updateBudgetRefinements = <T extends z.ZodTypeAny>(schema: T) =>
    schema
        .refine((data: any) => data.type !== "recurring" || data.endPeriod === undefined, {
            message: "'endPeriod' must not be set when type is 'recurring'",
        })
        .refine((data: any) => data.type !== "fixed" || data.endPeriod !== undefined, {
            message: "'endPeriod' is required when type is 'fixed'",
        })
        .refine((data: any) => data.type !== "recurring" || data.timeInterval !== undefined, {
            message: "'timeInterval' is required when type is 'recurring'",
        })
        .refine((data: any) => !(hasSeasonalAmounts(data) && data.amount !== undefined), {
            message: "Omit 'amount' when 'seasonalAmounts' is set; the seasonal amounts are the budget amounts",
        })
        .refine((data: any) => data.usePrevSpend !== false || (typeof data.amount === "number" && data.amount > 0), {
            message: "When 'usePrevSpend' is false, a positive 'amount' is required",
        })
        .refine((data: any) => !data.collaborators || data.collaborators.some((c: any) => c.role === "owner"), {
            message: "Collaborators must include at least one member with role 'owner'",
        });

const UpdateBudgetBaseSchema = CreateBudgetBaseSchema.partial();

export const UpdateBudgetArgumentsSchema = updateBudgetRefinements(
    UpdateBudgetBaseSchema.extend({
        id: z.string().min(1).describe("The ID of the budget to update (required)."),
        name: UpdateBudgetBaseSchema.shape.name.describe("Budget name. Must be non-empty if provided."),
        amount: UpdateBudgetBaseSchema.shape.amount.describe(
            "Budget period amount; required when usePrevSpend is explicitly false. Omitted means unchanged."
        ),
        usePrevSpend: UpdateBudgetBaseSchema.shape.usePrevSpend.describe(
            "Use previous spend; omitted means unchanged. If false, also supply a positive amount."
        ),
        metric: UpdateBudgetBaseSchema.shape.metric.describe(
            "Budget metric: cost or amortized_cost; omitted means unchanged."
        ),
        currency: UpdateBudgetBaseSchema.shape.currency.describe(
            `Currency code. Accepted values: ${formatEnumValues(CURRENCY_VALUES)}.`
        ),
        type: UpdateBudgetBaseSchema.shape.type.describe(
            `Budget type. If supplied, fixed requires endPeriod and recurring requires timeInterval. Accepted values: ${formatEnumValues(BUDGET_TYPE_VALUES)}.`
        ),
        timeInterval: UpdateBudgetBaseSchema.shape.timeInterval.describe(
            `Recurring budget interval; required when setting type to recurring, ignored for fixed. Accepted values: ${formatEnumValues(BUDGET_TIME_INTERVAL_VALUES)}.`
        ),
        startPeriod: UpdateBudgetBaseSchema.shape.startPeriod.describe(
            "Budget start date as a UNIX timestamp in milliseconds, on or after 2018-01-01 UTC. Omitted means unchanged."
        ),
        endPeriod: UpdateBudgetBaseSchema.shape.endPeriod.describe(
            "Fixed budget end date as a UNIX timestamp in milliseconds. Required when setting type to fixed; must not be set for recurring budgets."
        ),
        scopes: UpdateBudgetBaseSchema.shape.scopes.describe(
            "Filters that define the scope of the budget; replaces the stored scopes. Omitted means unchanged."
        ),
        growthPerPeriod: UpdateBudgetBaseSchema.shape.growthPerPeriod.describe(
            "Growth percentage per period (>= 0); a value other than 0 needs allowGrowth true, already stored or sent in the same request. Omitted means unchanged."
        ),
    })
);

export const updateBudgetTool = {
    name: "update_budget",
    title: "Update budget",
    coversEndpoint: "patch:/analytics/v1/budgets/{id}",
    description:
        "Use this when the user wants to modify an existing budget. Supports partial updates; omitted fields retain their current values. Setting type to fixed requires endPeriod; setting type to recurring requires timeInterval and forbids endPeriod; setting usePrevSpend to false requires amount. Changes apply immediately. Do NOT use this for viewing budgets (use list_budgets) or creating new budgets (use create_budget).",
    inputSchema: zodToMcpInputSchema(UpdateBudgetArgumentsSchema),
    annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        openWorldHint: true,
    },
    _meta: {
        "openai/toolInvocation/invoking": "Updating budget...",
        "openai/toolInvocation/invoked": "Budget updated",
    },
    securitySchemes: [{ type: "oauth2", scopes: ["read_data", "write_data"] }],
};

export async function handleUpdateBudgetRequest(args: any, token: string) {
    try {
        const parsed = UpdateBudgetArgumentsSchema.parse(args);
        const { customerContext } = args;

        const { id, ...body } = parsed;
        const url = `${BUDGETS_BASE_URL}/${encodeURIComponent(id)}`;

        const data = await makeDoitRequest<BudgetDetails>(url, token, {
            method: "PATCH",
            body,
            customerContext,
        });

        if (!data) {
            return createErrorResponse("Failed to update budget");
        }

        return createSuccessResponse(JSON.stringify(data, null, 2));
    } catch (error) {
        if (error instanceof z.ZodError) return createErrorResponse(formatZodError(error));
        return handleGeneralError(error, "handling update budget request");
    }
}
