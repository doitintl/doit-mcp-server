import { z } from "zod";
import {
    AGGREGATION_VALUES,
    ATTRIBUTE_WORKLOADS_CHART_VALUES,
    ATTRIBUTE_WORKLOADS_DIMENSION_VALUES,
    ATTRIBUTE_WORKLOADS_TOP_VALUES,
    COUNT_FIELD_TYPE_VALUES,
    DATA_SOURCE_VALUES,
    DIMENSION_TYPE_VALUES,
    DISPLAY_VALUES,
    FILTER_MODE_VALUES,
    FORECAST_MODE_VALUES,
    LABEL_FONT_SIZE_VALUES,
    LAYOUT_VALUES,
    LIMIT_AGGREGATION_VALUES,
    LIMIT_BY_CHANGE_OPERATOR_VALUES,
    LIMIT_BY_CHANGE_TYPE_VALUES,
    METRIC_FILTER_OPERAND_VALUES,
    METRIC_FILTER_OPERATOR_VALUES,
    METRIC_TYPE_VALUES,
    NUMBER_SCALE_VALUES,
    ORIGIN_TYPE_VALUES,
    REPORT_CURRENCY_VALUES,
    SECONDARY_TIME_UNIT_VALUES,
    SORT_VALUES,
    SPLIT_MODE_VALUES,
    TIME_INTERVAL_VALUES,
    TIME_RANGE_MODE_VALUES,
    TIME_UNIT_VALUES,
} from "../types/reports.js";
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

export const REPORTS_BASE_URL = `${DOIT_API_BASE}/analytics/v1/reports`;

// Schema definitions
export const ReportsArgumentsSchema = z.object({
    filter: z
        .string()
        .optional()
        .describe(
            "Filter string in format 'key:value|key:value'. Different keys are combined with AND; each key can be used once. Supported keys: reportName (exact, case-sensitive full name), owner (owner's email, exact), type (custom, preset, or managed), updateTime (milliseconds since epoch; matches reports updated at or after it), folderId (exact; 'root' for reports outside any folder). Any other key is rejected with an error. Example: 'type:custom|owner:jane@example.com'"
        ),
    pageToken: z
        .string()
        .optional()
        .describe("Token for pagination, from a previous response; returns the next page of results."),
    name: z
        .string()
        .optional()
        .describe("Partial name filter (case-insensitive). Returns only reports whose name contains this string."),
});

// Get Report Results Schema Definition
export const GetReportResultsArgumentsSchema = z
    .object({
        id: z.string().optional().describe("The ID of the report to retrieve results for."),
        name: z
            .string()
            .optional()
            .describe(
                "Case-insensitive substring lookup within the first 200 newest reports only. Multiple matches return an ambiguity error; id takes precedence when both are provided."
            ),
    })
    .refine((d) => d.id || d.name, { message: "Either id or name must be provided." });

// Interfaces
export interface Report {
    id: string;
    reportName: string;
    owner: string;
    type: string;
    createTime: number;
    updateTime: number;
    urlUI: string;
}

export interface ReportsResponse {
    pageToken: any;
    rowCount: number;
    reports: Report[];
}

export interface QueryResult {
    schema: Array<{
        name: string;
        type: string;
    }>;
    rows: Array<Array<any>>;
    cacheHit: boolean;
}

export interface QueryResponse {
    result: QueryResult;
    error?: string;
}

// Get Report Results Interface
export interface ReportResultSchema {
    name: string;
    type: string;
}

export interface ReportResult {
    schema: ReportResultSchema[];
    mlFeatures?: string[];
    rows: Array<Array<any>>;
    forecastRows?: Array<Array<any>>;
}

export interface GetReportResultsResponse {
    id: string;
    reportName: string;
    owner: string;
    type: string;
    createTime: number;
    updateTime: number;
    urlUI: string;
    result: ReportResult;
}

// Tool metadata
export const reportsTool = {
    name: "list_reports",
    title: "List reports",
    coversEndpoint: "get:/analytics/v1/reports",
    description:
        "Use this when the user wants to see their saved Cloud Analytics reports or browse available reports. Returns pages of up to 40 reports with IDs and metadata, newest creation first. rowCount counts this page; pageToken retrieves the next page and is null at the end. Empty results return an error. Supports server-side, case-insensitive partial name filtering through name. Do NOT use this for running queries (use run_query) or getting report results (use get_report_results).",
    inputSchema: zodToMcpInputSchema(ReportsArgumentsSchema),
    annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true,
    },
    _meta: {
        "openai/toolInvocation/invoking": "Loading reports...",
        "openai/toolInvocation/invoked": "Reports loaded",
    },
    securitySchemes: [{ type: "oauth2", scopes: ["read_data"] }],
};

export const getReportResultsTool = {
    name: "get_report_results",
    title: "Get report results",
    coversEndpoint: "get:/analytics/v1/reports/{id}",
    description:
        "Use this when the user wants to retrieve the data results of a specific saved report. Uses the report's saved time range, resolved at execution for relative ranges. Accepts an ID or a case-insensitive substring name lookup within the first 200 newest reports; multiple matches return an ambiguity error and id takes precedence. Do NOT use this for listing all reports (use list_reports) or running ad-hoc queries (use run_query).",
    inputSchema: zodToMcpInputSchema(GetReportResultsArgumentsSchema),
    annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true,
    },
    _meta: {
        "openai/toolInvocation/invoking": "Fetching report data...",
        "openai/toolInvocation/invoked": "Report data ready",
    },
    securitySchemes: [{ type: "oauth2", scopes: ["read_data"] }],
};

// ─── Report Config Sub-Schemas ────────────────────────────────────────────────

const ExternalMetricSchema = z.object({
    type: z.enum(METRIC_TYPE_VALUES).describe(`Metric type. Accepted values: ${formatEnumValues(METRIC_TYPE_VALUES)}.`),
    value: z
        .string()
        .describe(
            "For basic metrics: 'cost', 'usage', or 'savings'. For extended metrics: e.g. 'amortized_cost'. For custom metrics: the custom metric ID."
        ),
});

const ReportDimensionSchema = z.object({
    id: z.string().describe("Dimension identifier. Valid IDs come from list_dimensions or get_dimension."),
    type: z
        .enum(DIMENSION_TYPE_VALUES)
        .describe(`Dimension type. Accepted values: ${formatEnumValues(DIMENSION_TYPE_VALUES)}.`),
});

export const CustomTimeRangeSchema = z
    .object({
        from: z
            .string()
            .datetime({ offset: true })
            .describe("Start timestamp in RFC3339 format, with Z or a UTC offset. The API uses the UTC calendar day."),
        to: z
            .string()
            .datetime({ offset: true })
            .describe(
                "End timestamp in RFC3339 format, with Z or a UTC offset. The API includes this UTC calendar day."
            ),
    })
    .refine((value) => Date.parse(value.to) >= Date.parse(value.from), {
        path: ["to"],
        message: "to must be on or after from.",
    });

const TimeSettingsSchema = z
    .strictObject({
        mode: z
            .enum(TIME_RANGE_MODE_VALUES)
            .describe(
                "Time range mode: 'last' selects N calendar periods; 'current' selects the current calendar period through its end; 'custom' requires dates in config.customTimeRange, alongside timeRange."
            ),
        amount: z
            .number()
            .int()
            .min(0)
            .max(5000)
            .optional()
            .describe("Number of calendar periods (0–5000). Required for 'last'."),
        unit: z
            .enum(TIME_UNIT_VALUES)
            .optional()
            .describe(
                `Time unit. Accepted values: ${formatEnumValues(TIME_UNIT_VALUES)}. Required for 'last' and 'current'; forbidden for 'custom'.`
            ),
        includeCurrent: z
            .boolean()
            .optional()
            .describe(
                "For 'last', true includes the current partial period in amount; false (default) selects completed periods. With amount 1 and unit month, true means month-to-date and false means the previous full month. Ignored for 'current' and 'custom'."
            ),
    })
    .superRefine((value, ctx) => {
        if (value.mode === "last" && value.amount == null) {
            ctx.addIssue({ code: "custom", path: ["amount"], message: "amount is required when mode is 'last'." });
        }
        if (value.mode !== "custom" && value.unit == null) {
            ctx.addIssue({
                code: "custom",
                path: ["unit"],
                message: "unit is required when mode is 'last' or 'current'.",
            });
        }
        if (value.mode === "custom" && value.unit != null) {
            ctx.addIssue({ code: "custom", path: ["unit"], message: "unit must not be set when mode is 'custom'." });
        }
    });

const TimeSettingsSecondarySchema = z.object({
    amount: z.number().int().min(0).optional().describe("Number of periods to shift back (non-negative)."),
    unit: z
        .enum(SECONDARY_TIME_UNIT_VALUES)
        .optional()
        .describe(`Time unit for shifting. Accepted values: ${formatEnumValues(SECONDARY_TIME_UNIT_VALUES)}.`),
    includeCurrent: z
        .boolean()
        .optional()
        .describe(
            "When true, selects complete previous periods (e.g. full previous year). When false, shifts dates by amount."
        ),
    customTimeRange: z
        .object({
            from: z.string().describe("Start date in RFC3339 format."),
            to: z.string().describe("End date in RFC3339 format."),
        })
        .optional()
        .describe("Custom date range for the secondary time range."),
});

const ExternalConfigFilterSchema = z.object({
    id: z.string().describe("The field to filter on. Valid IDs come from list_dimensions or get_dimension."),
    type: z
        .enum(DIMENSION_TYPE_VALUES)
        .describe(`Dimension type of the filter field. Accepted values: ${formatEnumValues(DIMENSION_TYPE_VALUES)}.`),
    mode: z
        .enum(FILTER_MODE_VALUES)
        .optional()
        .describe(
            `Filter match mode. Defaults to 'is' (exact match). Accepted values: ${formatEnumValues(FILTER_MODE_VALUES)}.`
        ),
    inverse: z.boolean().optional().describe("Set to true to exclude the matched values (negation)."),
    values: z
        .array(z.string())
        .optional()
        .describe(
            "Stored dimension values to match exactly in 'is' mode (case-sensitive): provider IDs for cloud_provider, service names for service_description. get_dimension returns available values."
        ),
    caseInsensitive: z
        .boolean()
        .optional()
        .describe(
            "Case-insensitive string matching. Applies only to starts_with, ends_with and contains modes. Defaults to false."
        ),
    includeNull: z.boolean().optional().describe("Also match rows where this dimension is null. Defaults to false."),
});

const ExternalConfigMetricFilterSchema = z.object({
    metric: ExternalMetricSchema.describe("The metric to filter on."),
    operator: z
        .enum(METRIC_FILTER_OPERATOR_VALUES)
        .describe(
            `Comparison operator. Accepted values: ${formatEnumValues(METRIC_FILTER_OPERATOR_VALUES)}. gt (>), lt (<), lte (<=), gte (>=), b (between), nb (not between), e (equals), ne (not equals).`
        ),
    values: z.array(z.number()).describe("Values to compare against."),
    operand: z
        .enum(METRIC_FILTER_OPERAND_VALUES)
        .optional()
        .describe(
            `Whether the threshold applies to each value or to the series total. Defaults to single_value. Accepted values: ${formatEnumValues(METRIC_FILTER_OPERAND_VALUES)}.`
        ),
});

const CountFieldSchema = z.object({
    id: z.string().describe("ID of the field whose distinct values are counted."),
    type: z
        .enum(COUNT_FIELD_TYPE_VALUES)
        .describe(`Field type. Accepted values: ${formatEnumValues(COUNT_FIELD_TYPE_VALUES)}.`),
});

const LimitByChangeSchema = z.object({
    metric: ExternalMetricSchema.describe(
        "Metric the change is measured on. It must also be in config.metrics, or the API rejects the request with 400."
    ),
    changeType: z
        .enum(LIMIT_BY_CHANGE_TYPE_VALUES)
        .describe(
            `Measure the change as a percentage or an absolute amount. Accepted values: ${formatEnumValues(LIMIT_BY_CHANGE_TYPE_VALUES)}.`
        ),
    operator: z
        .enum(LIMIT_BY_CHANGE_OPERATOR_VALUES)
        .describe(
            `Comparison operator. Accepted values: ${formatEnumValues(LIMIT_BY_CHANGE_OPERATOR_VALUES)}. gt (>), gte (>=), lt (<), lte (<=), b (between), nb (not between).`
        ),
    values: z
        .array(z.number())
        .describe("Thresholds: one value for gt, gte, lt and lte; two ordered values for b and nb."),
    includeIncompleteData: z.boolean().describe("Keep rows whose change could not be computed."),
});

const ForecastDateRangeSchema = z.object({
    from: z.string().optional().describe("Start timestamp in RFC3339 format."),
    to: z.string().optional().describe("End timestamp in RFC3339 format."),
});

const ForecastSettingsSchema = z.object({
    mode: z
        .enum(FORECAST_MODE_VALUES)
        .optional()
        .describe(
            `Forecast the report total or each group separately. Defaults to totals. Accepted values: ${formatEnumValues(FORECAST_MODE_VALUES)}.`
        ),
    historicalTimeIntervals: z
        .number()
        .int()
        .optional()
        .describe(
            "Number of past timeInterval periods the model learns from. Allowed: hour 2-1000, day 2-500, week 2-100, month 2-36, quarter 2-12, year 2-6."
        ),
    futureTimeIntervals: z
        .number()
        .int()
        .optional()
        .describe(
            "Number of future timeInterval periods to forecast. Allowed: hour 1-1000, day 1-100, week 1-52, month 1-12, quarter 1-4, year 1-3."
        ),
    historicalCustomDateRange: ForecastDateRangeSchema.optional().describe(
        "Past date range the model learns from. Takes precedence over historicalTimeIntervals."
    ),
    futureCustomDateRange: ForecastDateRangeSchema.optional().describe(
        "Date range to forecast. Takes precedence over futureTimeIntervals and must fall within its allowed range."
    ),
});

const LimitSchema = z.object({
    metric: ExternalMetricSchema.describe("Metric used for ranking."),
    sort: z
        .enum(SORT_VALUES)
        .describe(`Sort order for the limit ranking. Accepted values: ${formatEnumValues(SORT_VALUES)}.`),
    value: z
        .number()
        .int()
        .describe(
            "Number of dimension values to select per parent group, not a cap on returned rows; time dimensions can produce multiple rows per selected value."
        ),
});

const GroupSchema = z.object({
    id: z.string().describe("Dimension ID for the group-by row. Valid IDs come from list_dimensions or get_dimension."),
    type: z
        .enum(DIMENSION_TYPE_VALUES)
        .describe(`Dimension type. Accepted values: ${formatEnumValues(DIMENSION_TYPE_VALUES)}.`),
    limit: LimitSchema.optional().describe(
        "Select top/bottom N values of this dimension per parent group, ranked across the query range. Time dimensions still split result rows."
    ),
});

const AdvancedAnalysisSchema = z.object({
    forecast: z.boolean().optional().describe("Include a cost forecast."),
    notTrending: z.boolean().optional().describe("Highlight rows that are not trending."),
    trendingDown: z.boolean().optional().describe("Highlight rows trending down."),
    trendingUp: z.boolean().optional().describe("Highlight rows trending up."),
});

const ExternalSplitTargetSchema = z.object({
    id: z.string().describe("Target ID."),
    type: z
        .enum(DIMENSION_TYPE_VALUES)
        .describe(
            `Target type. Accepted values: ${formatEnumValues(DIMENSION_TYPE_VALUES)}. Must match the split type unless split type is 'attribution_group', in which case target type must be 'attribution'.`
        ),
    value: z
        .number()
        .optional()
        .describe("Percent as float (e.g. 0.3 for 30%). Required only when split mode is 'custom'."),
});

const ExternalSplitSchema = z
    .object({
        id: z.string().describe("ID of the field to split."),
        type: z
            .enum(DIMENSION_TYPE_VALUES)
            .describe(`Type of the split. Accepted values: ${formatEnumValues(DIMENSION_TYPE_VALUES)}.`),
        mode: z
            .enum(SPLIT_MODE_VALUES)
            .describe(`Split mode. Accepted values: ${formatEnumValues(SPLIT_MODE_VALUES)}.`),
        includeOrigin: z.boolean().optional().describe("Whether to include the origin in the split results."),
        origin: z
            .object({
                id: z.string().describe("Origin ID."),
                type: z
                    .enum(ORIGIN_TYPE_VALUES)
                    .describe(`Origin type. Accepted values: ${formatEnumValues(ORIGIN_TYPE_VALUES)}.`),
            })
            .optional()
            .describe("Origin info for cost splitting."),
        targets: z.array(ExternalSplitTargetSchema).optional().describe("Targets for the split."),
    })
    .superRefine((data, ctx) => {
        if (data.mode === "custom") {
            if (!data.targets || data.targets.length === 0) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ["targets"],
                    message: "Targets are required when split mode is 'custom'.",
                });
                return;
            }
            data.targets.forEach((target, index) => {
                if (target.value === undefined) {
                    ctx.addIssue({
                        code: z.ZodIssueCode.custom,
                        path: ["targets", index, "value"],
                        message: "Target value is required when split mode is 'custom'.",
                    });
                }
            });
        }
    });

const DisplaySettingsSchema = z.object({
    themeId: z
        .string()
        .min(1)
        .optional()
        .describe("Theme ID from list_themes; 'default' clears a stored theme on update."),
    dataLabelFontSize: z
        .enum(LABEL_FONT_SIZE_VALUES)
        .optional()
        .describe(`Chart data label font size. Accepted values: ${formatEnumValues(LABEL_FONT_SIZE_VALUES)}.`),
    axisLabelFontSize: z
        .enum(LABEL_FONT_SIZE_VALUES)
        .optional()
        .describe(`Chart axis label font size. Accepted values: ${formatEnumValues(LABEL_FONT_SIZE_VALUES)}.`),
    numberScale: z
        .enum(NUMBER_SCALE_VALUES)
        .optional()
        .describe(`Scale for displayed numbers. Accepted values: ${formatEnumValues(NUMBER_SCALE_VALUES)}.`),
    decimalPrecision: z.number().int().min(0).max(8).optional().describe("Decimal places shown (0-8)."),
    showDataLabels: z
        .boolean()
        .optional()
        .describe(
            "Show value labels on chart columns, bars and points (console 'Show labels'). Stacked layouts never draw them."
        ),
    logarithmicScale: z
        .boolean()
        .optional()
        .describe(
            "Logarithmic value axis (console 'Logarithmic scale'). Applies to line_chart, spline_chart, bar_chart and column_chart only."
        ),
    showTotalsPanel: z
        .boolean()
        .optional()
        .describe(
            "Open the series totals panel beside the chart when the report loads in the console (console 'Show totals panel'). Line, area, bar and column layouts only."
        ),
});

const AttributeWorkloadsSchema = z
    .object({
        dimension: z
            .enum(ATTRIBUTE_WORKLOADS_DIMENSION_VALUES)
            .describe(
                `Field the cost is grouped by (the Workloads page's Group by). Accepted values: ${formatEnumValues(ATTRIBUTE_WORKLOADS_DIMENSION_VALUES)}.`
            ),
        top: z
            .union([z.literal(5), z.literal(10), z.literal(20)])
            .describe(
                `Number of groups the chart shows; the rest are summed into Others when showOthers is true. Accepted values: ${ATTRIBUTE_WORKLOADS_TOP_VALUES.join(", ")}.`
            ),
        showOthers: z.boolean().optional().describe("Show the groups after the top N as one Others series."),
        sort: z
            .object({
                column: z.string().min(1).describe("Table column the page sorts by, such as name or platform_name."),
                direction: z.enum(["asc", "desc"]).describe("Accepted values: asc, desc."),
            })
            .optional()
            .describe("Sort of the page's table. It does not change the report results."),
        chart: z
            .enum(ATTRIBUTE_WORKLOADS_CHART_VALUES)
            .optional()
            .describe(
                `Chart type, kept when the report renders a table. Accepted values: ${formatEnumValues(ATTRIBUTE_WORKLOADS_CHART_VALUES)}.`
            ),
    })
    .describe(
        "Workloads page settings of an attribute-workloads report. Required with that data source and refused with any other (400). Omit on update to keep the saved settings."
    );

const ReportConfigPatchSchema = z
    .object({
        dataSource: z
            .enum(DATA_SOURCE_VALUES)
            .optional()
            .describe(
                `Data source; defaults to billing, or billing-datahub when the customer has DataHub metrics. Accepted values: ${formatEnumValues(DATA_SOURCE_VALUES)}. Use attribution for the cost of one attribution: it requires an attribution_tier_1, attribution_tier_2 or attribution_tier_3 dimension in group, dimensions or filters, all from the same attribution (list_dimensions with filter type:attribution_tier_1 lists them). A null tier value is cost no rule attributed. Use attribute-workloads for a Workloads report (as saved from the Workloads page) with create_report or update_report: it needs attributeWorkloads and allows only the basic cost metric and the total aggregation, with no advanced analysis, splits, metricFilter, limitByChange, displayValues or count. run_query refuses it (400); read its results with get_report_results. An update that sends config must send dataSource attribute-workloads again.`
            ),
        attributeWorkloads: AttributeWorkloadsSchema.optional(),
        metrics: z
            .array(ExternalMetricSchema)
            .max(4)
            .optional()
            .describe(
                "List of metrics to apply (max 4). Defaults to basic cost on new reports/queries. Non-empty arrays replace stored metrics on update; [] leaves metrics unchanged. Preferred over the deprecated 'metric' field."
            ),
        metric: ExternalMetricSchema.optional().describe("Deprecated: use 'metrics' instead."),
        metricFilter: ExternalConfigMetricFilterSchema.optional().describe(
            "Filter to limit report rows by metric value."
        ),
        limitByChange: LimitByChangeSchema.nullable()
            .optional()
            .describe(
                "Keep only rows whose change between periods passes a threshold. Without secondaryTimeRange the change is between adjacent time buckets; with it, each row's primary-range total is compared with its secondary-range total. A report can set at most two of metricFilter, limitByChange and group limits. On update, omission keeps the stored value and null removes it."
            ),
        limitAggregation: z
            .enum(LIMIT_AGGREGATION_VALUES)
            .optional()
            .describe(
                `How rows excluded by metricFilter, limitByChange or group limits are shown. Must be none (the default) unless displayValues is actuals_only. Accepted values: ${formatEnumValues(LIMIT_AGGREGATION_VALUES)}.`
            ),
        aggregation: z
            .enum(AGGREGATION_VALUES)
            .optional()
            .describe(
                `How to aggregate data values. count needs config.count. Accepted values: ${formatEnumValues(AGGREGATION_VALUES)}.`
            ),
        count: CountFieldSchema.nullable()
            .optional()
            .describe(
                "Field whose distinct values are counted; applies only when aggregation is count. On update, omission keeps the stored field, null removes it, and setting another aggregation without count removes it."
            ),
        forecastSettings: ForecastSettingsSchema.nullable()
            .optional()
            .describe(
                "Forecast settings. Supplying them turns on advancedAnalysis.forecast; {} uses the defaults. On update, omission keeps the stored settings and null turns forecasting off."
            ),
        advancedAnalysis: AdvancedAnalysisSchema.optional().describe("Advanced analysis options."),
        timeInterval: z
            .enum(TIME_INTERVAL_VALUES)
            .optional()
            .describe(
                `Time interval for grouping data (default day). On update, supplying this with dimensions omitted resets time columns to this interval. Accepted values: ${formatEnumValues(TIME_INTERVAL_VALUES)}.`
            ),
        dimensions: z
            .array(ReportDimensionSchema)
            .optional()
            .describe("Dimensions to break down data by (columns in table view)."),
        timeRange: TimeSettingsSchema.optional().describe(
            "Time range; defaults to the last 7 days including today on new reports/queries. For custom dates use {mode: 'custom'} and sibling config.customTimeRange."
        ),
        secondaryTimeRange: TimeSettingsSecondarySchema.optional().describe(
            "Secondary time range for comparative reports."
        ),
        customTimeRange: CustomTimeRangeSchema.optional().describe(
            "Explicit dates, alongside timeRange (not nested inside it). Required for new custom queries/reports and when switching a saved relative report to custom mode. On update, omitted dates can reuse valid stored custom dates; omitted timeRange requires a stored custom mode. The API uses inclusive UTC calendar days."
        ),
        includePromotionalCredits: z
            .boolean()
            .optional()
            .describe("Include promotional credits. Requires timeInterval of 'month', 'quarter', or 'year'."),
        includeSubtotals: z
            .boolean()
            .optional()
            .describe("Include subgroup totals. No effect when reading via API. Defaults to false."),
        excludePartialIntervals: z
            .boolean()
            .optional()
            .describe(
                "Exclude partial intervals (console 'Exclude partial intervals'). When true and the time range reaches into the current, in-progress interval, the range ends at the last complete timeInterval instead: hour and day end yesterday from 18:00 UTC, or the day before yesterday before 18:00 UTC; week ends the previous Sunday; month, quarter and year end with the previous period (month follows the day rule when secondaryTimeRange is set). Also applies to secondaryTimeRange. Calendar-based: it does not check that billing data is complete. A range that starts inside the current interval fails with 'no complete interval found' (a validation error when secondaryTimeRange is set); an hour or day range from yesterday to today returns no rows before 18:00 UTC. Defaults to false; omitted on update keeps the stored value."
            ),
        filters: z.array(ExternalConfigFilterSchema).optional().describe("Filters to apply to the report."),
        group: z.array(GroupSchema).optional().describe("Dimensions that define rows in the report (group-by)."),
        layout: z
            .enum(LAYOUT_VALUES)
            .optional()
            .describe(`Report layout / visualization type. Accepted values: ${formatEnumValues(LAYOUT_VALUES)}.`),
        displayValues: z
            .enum(DISPLAY_VALUES)
            .optional()
            .describe(
                `How to display values in comparative reports. Accepted values: ${formatEnumValues(DISPLAY_VALUES)}.`
            ),
        currency: z
            .enum(REPORT_CURRENCY_VALUES)
            .optional()
            .describe(
                `Currency code for monetary values. Accepted values: ${formatEnumValues(REPORT_CURRENCY_VALUES)}.`
            ),
        displaySettings: DisplaySettingsSchema.optional().describe(
            "Chart display options for saved reports in the console; no effect on query results. On update, omitted fields keep their stored values."
        ),
        sortGroups: z
            .enum(SORT_VALUES)
            .optional()
            .describe(
                `Sort order for groups. Accepted values: ${formatEnumValues(SORT_VALUES)}. Defaults to 'asc'. No effect when reading via API.`
            ),
        sortDimensions: z
            .enum(SORT_VALUES)
            .optional()
            .describe(
                `Sort order for dimensions. Accepted values: ${formatEnumValues(SORT_VALUES)}. Defaults to 'desc'. No effect when reading via API.`
            ),
        splits: z.array(ExternalSplitSchema).optional().describe("Cost splits to apply to the report."),
    })
    .superRefine((data, ctx) => {
        if (data.customTimeRange && data.timeRange && data.timeRange.mode !== "custom") {
            ctx.addIssue({
                code: "custom",
                path: ["timeRange", "mode"],
                message: "timeRange.mode must be 'custom' when config.customTimeRange is provided.",
            });
        }
        if (data.metric && data.metrics && data.metrics.length > 0) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["metrics"],
                message: "Specify either 'metrics' or the deprecated 'metric', but not both.",
            });
        }
    });

export const ReportConfigSchema = ReportConfigPatchSchema.superRefine((data, ctx) => {
    if (data.timeRange?.mode === "custom" && !data.customTimeRange) {
        ctx.addIssue({
            code: "custom",
            path: ["customTimeRange"],
            message: "config.customTimeRange is required when timeRange.mode is 'custom'.",
        });
    }
    if (data.customTimeRange && !data.timeRange) {
        ctx.addIssue({
            code: "custom",
            path: ["timeRange"],
            message: "timeRange.mode must be 'custom' when config.customTimeRange is provided.",
        });
    }
});

// ──────────────────────────────────────────────────────────────────────────────

// Run Query Schema Definition
export const RunQueryArgumentsSchema = z.object({
    config: ReportConfigSchema.describe(
        "Configuration for the query. Valid dimension IDs come from list_dimensions or get_dimension."
    ),
});

export const runQueryTool = {
    name: "run_query",
    title: "Run Cloud Analytics query",
    coversEndpoint: "post:/analytics/v1/reports/query",
    description: `Use this when the user wants to analyze cloud costs, generate a cost breakdown, view spending trends, or run a custom analytics query across their cloud providers. Runs the config through the DoiT Cloud Analytics API query endpoint (https://developer.doit.com/reference/query) and returns the result rows. Accepts a structured config with data source, metrics, dimensions, time range, and filters. Do NOT use this for listing saved reports (use list_reports), checking anomalies (use get_anomalies), or viewing budgets (use list_budgets).
    Unpopulated fields take API defaults: basic cost, last 7 days including today, daily time rows (year/month/day), and billing (or billing-datahub for customers with DataHub metrics).
    Each \`config.group[].limit.value\` selects top/bottom N dimension values per parent group, ranked across the range; it does not cap result rows and has no tool-enforced maximum of 25. Time columns can produce multiple rows per group.
    \`timeRange\` covers relative periods; explicit dates require \`timeRange: {mode: "custom"}\` and sibling \`config.customTimeRange: {from, to}\`, with no unit.
    For mode "last", "includeCurrent": true includes the current partial period within amount; false selects fully completed periods. One month with true is current month-to-date.
    "excludePartialIntervals": true ends a range that reaches into the current interval at the last complete timeInterval (calendar-based; the field lists the rule per interval).
    "metrics" (array) supersedes the deprecated "metric" (object).

    A "group" with id "service_description" and type "fixed" returns a per-service cost breakdown, the most common shape for cost questions.

    Common grouping dimension IDs (all type "fixed"):
      "service_description" — cloud service
      "project_id"          — GCP project / AWS account / Azure subscription
      "cloud_provider"      — cloud provider (AWS / GCP / Azure)

    In default mode "is", filter values must exactly match stored dimension values (case-sensitive): cloud_provider uses provider IDs, while service_description uses service names. Common cloud-provider aliases such as aws/gcp/azure are normalized by run_query. get_dimension({type, id}) returns the valid values for a dimension for this customer.
    Known cloud provider IDs (cloud_provider, type "fixed"):
      "amazon-web-services" = AWS, "google-cloud" = GCP, "microsoft-azure" = Azure

    Example — top AWS services last month:
    {
      "config": {
        "dataSource": "billing",
        "metrics": [{"type": "basic", "value": "cost"}],
        "timeRange": {"mode": "last", "amount": 1, "unit": "month", "includeCurrent": false},
        "filters": [{"id": "cloud_provider", "type": "fixed", "values": ["amazon-web-services"]}],
        "group": [{"id": "service_description", "type": "fixed", "limit": {"metric": {"type": "basic", "value": "cost"}, "sort": "desc", "value": 10}}]
      }
    }`,
    inputSchema: zodToMcpInputSchema(RunQueryArgumentsSchema),
    annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true,
    },
    _meta: {
        "openai/toolInvocation/invoking": "Running analytics query...",
        "openai/toolInvocation/invoked": "Analytics results ready",
    },
    securitySchemes: [{ type: "oauth2", scopes: ["read_data"] }],
};

// Create Report Schema Definition
export const CreateReportArgumentsSchema = z.object({
    name: z.string().min(1).describe("The name of the report (required, non-empty)."),
    description: z.string().optional().describe("A brief description of the report."),
    labels: z
        .array(z.string())
        .optional()
        .describe("Optional DoiT console label IDs to assign. System labels are rejected."),
    folderId: z
        .string()
        .min(1)
        .optional()
        .describe(
            "Folder to create the report in; 'root' or omission places it at the top level. Folder IDs come from list_folders."
        ),
    config: ReportConfigSchema.describe(
        "Configuration for the report. Valid dimension IDs come from list_dimensions or get_dimension."
    ),
});

export interface CreateReportResponse {
    id: string;
    name: string;
    description?: string;
    type: string;
    config: Record<string, any>;
    labels?: string[];
}

export const createReportTool = {
    name: "create_report",
    title: "Create report",
    coversEndpoint: "post:/analytics/v1/reports",
    description:
        "Use this when the user wants to save a new Cloud Analytics report with a specific configuration. Creates a new custom report immediately without replacing existing reports, optionally inside a folder (folderId). Omitted config fields take API defaults: basic cost, last 7 days including today, daily time rows, and billing (or billing-datahub when the customer has DataHub metrics). System labels are rejected. Do NOT use this for one-time queries without saving (use run_query).",
    inputSchema: zodToMcpInputSchema(CreateReportArgumentsSchema),
    annotations: {
        readOnlyHint: false,
        // The connector directory requires this hint for every tool that modifies data.
        destructiveHint: true,
        openWorldHint: true,
    },
    _meta: {
        "openai/toolInvocation/invoking": "Creating report...",
        "openai/toolInvocation/invoked": "Report created",
    },
    securitySchemes: [{ type: "oauth2", scopes: ["read_data", "write_data"] }],
};

// Update Report Schema Definition
export const UpdateReportArgumentsSchema = z.object({
    id: z.string().min(1).describe("The ID of the report to update (required)."),
    name: z.string().min(1).optional().describe("Report name."),
    description: z.string().optional().describe("Report description."),
    labels: z
        .array(z.string())
        .optional()
        .describe(
            "Replaces non-system DoiT console labels; [] clears them, omission preserves them. System labels are rejected."
        ),
    folderId: z
        .string()
        .min(1)
        .optional()
        .describe(
            "Moves the report to this folder; 'root' moves it to the top level, omission leaves it in place. Folder IDs come from list_folders."
        ),
    config: ReportConfigPatchSchema.optional().describe(
        "Partial configuration. Supplied filters, group, dimensions, and splits arrays replace stored arrays ([] clears); non-empty metrics replaces metrics ([] leaves it unchanged). Any config without dataSource resets the source to billing or billing-datahub according to customer defaults. timeInterval with dimensions omitted resets time columns. Switching to custom mode requires explicit or valid stored custom dates. A date-only patch requires a stored custom mode. Valid dimension IDs come from list_dimensions or get_dimension."
    ),
});

export const updateReportTool = {
    name: "update_report",
    title: "Update report",
    coversEndpoint: "patch:/analytics/v1/reports/{id}",
    description:
        "Use this when the user wants to modify an existing saved Cloud Analytics report. Only custom reports the caller can edit are supported. Supports partial updates with array replacement and config reset semantics described on config. Omitted top-level fields are unchanged; labels replaces non-system labels; folderId moves the report to another folder. Changes apply immediately. Do NOT use this for running ad-hoc queries (use run_query).",
    inputSchema: zodToMcpInputSchema(UpdateReportArgumentsSchema),
    annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        openWorldHint: true,
    },
    _meta: {
        "openai/toolInvocation/invoking": "Updating report...",
        "openai/toolInvocation/invoked": "Report updated",
    },
    securitySchemes: [{ type: "oauth2", scopes: ["read_data", "write_data"] }],
};

// Format a report for display
export function formatReport(report: Report): string {
    const createDate = new Date(report.createTime).toLocaleString();
    const updateDate = new Date(report.updateTime).toLocaleString();

    return [
        `ID: ${report.id}`,
        `Name: ${report.reportName}`,
        `Owner: ${report.owner}`,
        `Type: ${report.type}`,
        `Created: ${createDate}`,
        `Updated: ${updateDate}`,
        `URL: ${report.urlUI}`,
        "-----------",
    ].join("\n");
}

// Format query result for display
export function formatQueryResult(queryResult: QueryResult): string {
    const { schema, rows, cacheHit } = queryResult;

    // Format schema information
    const schemaInfo = schema.map((field) => `${field.name} (${field.type})`).join(", ");

    const results = [
        `Query Results:`,
        `Schema: ${schemaInfo}`,
        `Cache Hit: ${cacheHit}`,
        `Rows (${rows.length} total):`,
        rows,
    ].join("\n");

    return results;
}

// Handle the reports request
export async function handleReportsRequest(args: any, token: string) {
    try {
        // Validate arguments
        const { filter, pageToken, name } = ReportsArgumentsSchema.parse(args);
        const { customerContext } = args;

        // Create API URL with query parameters
        const params = new URLSearchParams();
        if (filter) {
            params.append("filter", filter);
        }
        if (pageToken) {
            params.append("pageToken", pageToken);
        }
        // Server-side, case-insensitive substring match on the report name.
        if (name) {
            params.append("nameContains", name);
        }

        let reportsUrl = REPORTS_BASE_URL;
        if (params.toString()) {
            reportsUrl += `?${params.toString()}`;
        }

        try {
            const reportsData = await makeDoitRequest<ReportsResponse>(reportsUrl, token, {
                method: "GET",
                customerContext,
            });

            if (!reportsData) {
                return createErrorResponse(
                    "Failed to retrieve reports data, please check the filter parameter, try without filter if you don't know the exact value of the key"
                );
            }

            const reports = reportsData.reports || [];
            const rowCount = reportsData.rowCount || 0;

            if (reports.length === 0) {
                return createErrorResponse("No reports found");
            }

            return createSuccessResponse(
                JSON.stringify({
                    rowCount,
                    reports,
                    pageToken: reportsData.pageToken ?? null,
                })
            );
        } catch (error) {
            return handleGeneralError(
                error,
                "making DoiT API request",
                "Check the filter parameter; try without a filter if you do not know the exact value of the key."
            );
        }
    } catch (error) {
        if (error instanceof z.ZodError) {
            return createErrorResponse(formatZodError(error));
        }
        return handleGeneralError(error, "handling reports request");
    }
}

/**
 * Normalise common LLM-generated aliases to the exact IDs the DoiT API expects.
 * This makes the tool robust against the LLM using display names or abbreviations.
 */
export const CLOUD_PROVIDER_ALIASES: Record<string, string> = {
    // AWS
    aws: "amazon-web-services",
    amazon: "amazon-web-services",
    "amazon web services": "amazon-web-services",
    amazon_web_services: "amazon-web-services",
    // GCP
    gcp: "google-cloud",
    google: "google-cloud",
    "google cloud": "google-cloud",
    "google cloud platform": "google-cloud",
    google_cloud: "google-cloud",
    // Azure
    azure: "microsoft-azure",
    "microsoft azure": "microsoft-azure",
    microsoft_azure: "microsoft-azure",
};

export function normalizeConfig(config: any): any {
    if (!config?.filters) return config;
    return {
        ...config,
        filters: config.filters.map((f: any) => {
            if (f.id !== "cloud_provider" || !Array.isArray(f.values)) return f;
            return {
                ...f,
                values: f.values.map((v: string) => CLOUD_PROVIDER_ALIASES[v.toLowerCase()] ?? v),
            };
        }),
    };
}

// Handle the run query request
export async function handleRunQueryRequest(args: any, token: string) {
    try {
        // Validate arguments
        const { config: rawConfig } = RunQueryArgumentsSchema.parse(args);
        const config = normalizeConfig(rawConfig);
        const { customerContext } = args;
        // Create API URL for the query endpoint
        const queryUrl = `${REPORTS_BASE_URL}/query`;

        try {
            // Use enhanced makeDoitRequest for POST request
            const queryResponse = await makeDoitRequest<QueryResponse>(queryUrl, token, {
                method: "POST",
                readOnly: true,
                body: { config },
                appendParams: true,
                customerContext,
                timeoutMs: 120_000,
            });

            if (!queryResponse?.result || queryResponse?.error) {
                const base = `Failed to run query. Try one of the following:
  1. Use 'list_dimensions' with a filter like 'type:fixed' to get relevant dimensions or 'list_allocations' to get relevant allocations
  2. Check the specific error from the API: ${queryResponse?.error || "Unknown error"}
  3. Check supplied metrics, dimensions, filters, and date range; omitted config fields use API defaults`;
                if (rawConfig?.timeRange?.mode === "custom") {
                    return createErrorResponse(
                        `${base}\n  4. For custom time ranges, ensure customTimeRange has 'from' and 'to' in ISO 8601 format (e.g. '2026-01-01T00:00:00Z').`
                    );
                }
                return createErrorResponse(base);
            }

            return createSuccessResponse(
                JSON.stringify({
                    rowCount: queryResponse.result.rows.length,
                    rows: queryResponse.result.rows,
                    columns: queryResponse.result.schema,
                })
            );
        } catch (error) {
            const guidance =
                "Use list_dimensions (filter: type:fixed) or list_allocations to check dimension and allocation IDs. " +
                "For a cost report, check the metrics, timeRange, and dataSource fields." +
                (rawConfig?.timeRange?.mode === "custom"
                    ? " For custom time ranges, ensure customTimeRange has 'from' and 'to' in ISO 8601 format."
                    : "");
            return handleGeneralError(error, "making DoiT API query request", guidance);
        }
    } catch (error) {
        if (error instanceof z.ZodError) {
            return createErrorResponse(formatZodError(error));
        }
        return handleGeneralError(error, "handling run query request");
    }
}

// Format report results for display
export function formatReportResults(report: GetReportResultsResponse): string {
    const createDate = new Date(report.createTime).toLocaleString();
    const updateDate = new Date(report.updateTime).toLocaleString();
    const schemaInfo = report.result.schema.map((field) => `${field.name} (${field.type})`).join(", ");

    const mlFeatures = report.result.mlFeatures ? `\nML Features: ${report.result.mlFeatures.join(", ")}` : "";

    const reportResults = [
        `Report Details:`,
        `ID: ${report.id}`,
        `Name: ${report.reportName}`,
        `Owner: ${report.owner}`,
        `Type: ${report.type}`,
        `Created: ${createDate}`,
        `Updated: ${updateDate}`,
        `URL: ${report.urlUI}`,
        `\nResults:`,
        `Schema: ${schemaInfo}`,
        mlFeatures,
        `Rows: ${report.result.rows.map((row) => row.join(", ")).join("\n")}`,
        report.result.forecastRows
            ? `Forecast Rows: ${report.result.forecastRows.map((row) => row.join(", ")).join("\n")}`
            : "",
        "-----------",
    ]
        .filter(Boolean)
        .join(`\n\n`);

    return reportResults;
}

// Handle create report request
export async function handleCreateReportRequest(args: any, token: string) {
    try {
        const parsed = CreateReportArgumentsSchema.parse(args);
        const { customerContext } = args;

        const body = { ...parsed };

        const data = await makeDoitRequest<CreateReportResponse>(REPORTS_BASE_URL, token, {
            method: "POST",
            body,
            customerContext,
        });

        if (!data) return createErrorResponse("Failed to create report");

        return createSuccessResponse(JSON.stringify(data, null, 2));
    } catch (error) {
        if (error instanceof z.ZodError) return createErrorResponse(formatZodError(error));
        return handleGeneralError(error, "handling create report request");
    }
}

// Handle get report results request
export async function handleGetReportResultsRequest(args: any, token: string) {
    try {
        // Validate arguments
        const parsed = GetReportResultsArgumentsSchema.parse(args);
        const { customerContext } = args;
        let resolvedId = parsed.id;

        if (!resolvedId && parsed.name) {
            const listData = await makeDoitRequest<ReportsResponse>(`${REPORTS_BASE_URL}?maxResults=200`, token, {
                method: "GET",
                customerContext,
            });
            const items = (listData?.reports ?? []).map((r) => ({ ...r, name: r.reportName }));
            const result = matchByName(items, parsed.name, "name");
            if ("error" in result) return createErrorResponse(result.error);
            // (multiple match case now handled as error by matchByName)
            resolvedId = result.resolved;
        }

        // Create API URL
        const reportUrl = `${REPORTS_BASE_URL}/${encodeURIComponent(resolvedId as string)}`;

        try {
            const reportData = await makeDoitRequest<GetReportResultsResponse>(reportUrl, token, {
                method: "GET",
                customerContext,
                timeoutMs: 120_000,
            });

            if (!reportData) {
                return createErrorResponse("Failed to retrieve report results");
            }

            return createSuccessResponse(JSON.stringify(reportData));
        } catch (error) {
            return handleGeneralError(error, "making DoiT API request for report results");
        }
    } catch (error) {
        if (error instanceof z.ZodError) {
            return createErrorResponse(formatZodError(error));
        }
        return handleGeneralError(error, "handling get report results request");
    }
}

// Handle update report request
export async function handleUpdateReportRequest(args: any, token: string) {
    try {
        const parsed = UpdateReportArgumentsSchema.parse(args);
        const { customerContext } = args;

        const { id, ...body } = parsed;
        const url = `${REPORTS_BASE_URL}/${encodeURIComponent(id)}`;

        const config = body.config;
        if (
            (config?.timeRange?.mode === "custom" && !config.customTimeRange) ||
            (config?.customTimeRange && !config.timeRange)
        ) {
            const saved = await makeDoitRequest<{ config: z.infer<typeof ReportConfigPatchSchema> }>(
                `${url}/config`,
                token,
                { method: "GET", customerContext }
            );
            if (!saved?.config) return createErrorResponse("Failed to retrieve report configuration before update");
            if (!config.customTimeRange && !CustomTimeRangeSchema.safeParse(saved.config.customTimeRange).success) {
                return createErrorResponse(
                    "config.customTimeRange is required when switching to custom mode without valid stored dates."
                );
            }
            if (!config.timeRange && saved.config.timeRange?.mode !== "custom") {
                return createErrorResponse("A date-only update requires the saved timeRange.mode to be 'custom'.");
            }
        }

        const data = await makeDoitRequest<CreateReportResponse>(url, token, {
            method: "PATCH",
            body,
            customerContext,
        });

        if (!data) return createErrorResponse("Failed to update report");

        return createSuccessResponse(JSON.stringify(data, null, 2));
    } catch (error) {
        if (error instanceof z.ZodError) return createErrorResponse(formatZodError(error));
        return handleGeneralError(error, "handling update report request");
    }
}
