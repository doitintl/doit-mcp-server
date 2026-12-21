import { CLOUDFLOW_CODENODE_HINT, CLOUDFLOW_RETRY_HINT } from "../../docs/cloudflowGuidance.js";
import type { ApprovalExemptArgs } from "./types.js";

function composerRecipeApprovalWarnings(args: Record<string, unknown>, customerContext: string | undefined): string[] {
    const warnings = ["General recipes will not scan; other providers scan on the next run."];
    if (args.isPublic === true && customerContext === "doit") {
        warnings.push("Every DoiT customer will see this recipe");
    }

    return warnings;
}

export type ToolOverride = {
    /** Appended to the description composed from the OpenAPI spec, separated by a space. */
    descriptionSuffix?: string;
    /** Preserve a cursor carried in a response header in an export-only result envelope. */
    responsePageTokenHeader?: string;
    /** Explicit operation semantics when the HTTP method does not indicate whether it writes. */
    readOnly?: boolean;
    /**
     * Query parameters sent when the caller omits them, replacing the API's own default.
     * Used where the API default page is too large for one MCP result.
     */
    queryDefaults?: Record<string, string | number | boolean>;
    /**
     * Opts a read-only list operation with no upstream paging into server-side result paging
     * (src/utils/resultPaging.ts). Only for operations that return a record list.
     */
    resultPaged?: true;
    /** Require two-step server-side approval for destructive non-DELETE operations (or opt out). */
    approvalGated?: boolean;
    approvalExemptArgs?: ApprovalExemptArgs;
    approvalSummaryWarnings?: (args: Record<string, unknown>, customerContext: string | undefined) => string[];
};

/**
 * MCP-specific overrides, keyed by the snake_cased tool name
 * that `toolNameFor` derives (so `exportCloudflowFlow` → `export_cloudflow_flow`).
 *
 * The OpenAPI spec remains authoritative about what an endpoint does. Description suffixes
 * add runtime guidance, while explicit read-only semantics handle lookups sent as POST.
 *
 * Every key is asserted against the real generated tool names in the tests, so renaming an
 * operation upstream fails the build instead of silently dropping the guidance.
 */
export const toolOverrides: Record<string, ToolOverride> = {
    export_datahub_dataset_records: {
        responsePageTokenHeader: "X-Next-Page-Token",
        descriptionSuffix:
            "This tool returns a JSON envelope with data (the unchanged CSV or JSONL page body) and pageToken (from X-Next-Page-Token). Pass a non-empty pageToken back as pageToken to advance; null means the final page. MCP does not expose the HTTP headers directly.",
    },
    // Fetches selected layer components by ID; POST carries the component ID lists.
    get_statussheet_components: { readOnly: true },
    // Permanently deletes DataHub events via POST instead of DELETE.
    delete_datahub_events_by_filter: { approvalGated: true },
    // Each recipe carries its manual remediation text; the API's default page of 50 is ~100 KB.
    list_composer_recipes: {
        queryDefaults: { maxResults: 20 },
        descriptionSuffix:
            "Each recipe includes its remediation text, so this tool requests 20 recipes per page unless maxResults is set (the API's own default is 50; pages of 50 or more can exceed the MCP result size limit).",
    },
    list_composer_resource_classes: {
        descriptionSuffix:
            "Use this index to choose resource classes, then " +
            "get_composer_resource_class_schema for each class before " +
            "create_composer_recipe with dryRun=true. The default compact catalog workflow " +
            "is documented in the Composer authoring guide.",
    },
    get_composer_resource_class_schema: {
        descriptionSuffix:
            "Use exact property, relation and metric keys from this schema when authoring " +
            "a recipe for create_composer_recipe. The default compact view is sized for " +
            "MCP; full can exceed the result cap.",
    },
    create_composer_recipe: {
        approvalGated: true,
        approvalExemptArgs: { dryRun: true },
        approvalSummaryWarnings: composerRecipeApprovalWarnings,
    },
    import_cloudflow_flow: {
        descriptionSuffix:
            "Idempotency-Key is required even with dryRun. Same key/request replays within 24 hours; different request fails with 422, an in-progress match with 409. Dry-runs validate existing fingerprints without storing a replay. " +
            CLOUDFLOW_CODENODE_HINT +
            " " +
            CLOUDFLOW_RETRY_HINT,
    },
    export_cloudflow_flow: { descriptionSuffix: CLOUDFLOW_CODENODE_HINT },
    test_run_cloudflow_flow: {
        descriptionSuffix:
            "Generated codeNode code may fail silently or error at run time despite passing validation. " +
            "With dryRun this call shows only that the flow is well-formed; without dryRun it executes real actions even on drafts. " +
            "A completed run's per-node output (get_cloudflow_flow_run) shows whether it works. " +
            "The current generated MCP schema exposes no arbitrary trigger payload field; the API uses an empty payload when omitted. " +
            "Idempotency-Key is required even with dryRun. Same key/request replays within 24 hours; different request fails with 422, an in-progress match with 409. Dry-runs validate existing fingerprints without storing a replay. " +
            CLOUDFLOW_RETRY_HINT,
    },
    trigger_cloudflow_flow: {
        descriptionSuffix:
            "The current generated MCP schema exposes no arbitrary trigger payload field; the API uses an empty payload when omitted. trigger_cloud_flow accepts a webhook payload for published webhook flows.",
    },
    // List operations whose endpoints return every record at once: oversized results are split
    // into continuation pages (src/utils/resultPaging.ts). Operations that page upstream through
    // `after`/`nextCursor` (Attribute) and responses without a record array stay out.
    list_billing_transfer_end_customers: { resultPaged: true },
    list_billing_transfer_end_customers_by_reseller: { resultPaged: true },
    list_billing_transfer_reseller_accounts: { resultPaged: true },
    list_billing_transfer_reseller_accounts_with_tenants: { resultPaged: true },
    list_budget_suggestions: { resultPaged: true },
    list_cloud_diagram_layer_snapshots: { resultPaged: true },
    list_contract_templates: { resultPaged: true },
    list_contracts: { resultPaged: true },
    list_customer_group_user_groups: { resultPaged: true },
    list_customer_group_users: { resultPaged: true },
    list_customer_groups: { resultPaged: true },
    list_customer_notifications: { resultPaged: true },
    list_dashboard_widget_types: { resultPaged: true },
    list_gcp_recommendations: { resultPaged: true },
    list_geographic_access_countries: { resultPaged: true },
    list_geographic_access_custom_regions: { resultPaged: true },
    list_service_account_tokens: { resultPaged: true },
    list_service_accounts: { resultPaged: true },
    list_shared_payer_account_mappings: { resultPaged: true },
    list_shared_payer_management_accounts: { resultPaged: true },
    list_shared_payers: { resultPaged: true },
    list_ticket_tags: { resultPaged: true },
    list_user_notifications: { resultPaged: true },
    list_widgets: { resultPaged: true },
};
