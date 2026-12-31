import { CLOUDFLOW_CODENODE_HINT, CLOUDFLOW_RETRY_HINT } from "../../docs/cloudflowGuidance.js";

const PUBLIC_RECIPE_WARNING =
    "This recipe is marked public. In DoiT's own account, every DoiT customer will see it. " +
    "In any other account, that setting has no effect.";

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
     * Opts a read-only operation with no upstream paging into server-side result paging
     * (src/utils/resultPaging.ts). Only for operations whose result is mostly one list.
     */
    resultPaged?: true;
    /** Result text when the API succeeds with an empty body, which would otherwise be an empty result. */
    emptyResponseText?: string;
    /**
     * Argument names this tool used to accept, mapped to the spec's names. A call that still sends
     * an old name is rejected instead of running without it (see withRenamedFields).
     */
    renamedFields?: Record<string, string>;
    /** Require two-step server-side approval for non-DELETE operations (or opt out). */
    approvalGated?: boolean;
    isDryRun?: (args: Record<string, unknown>) => boolean;
    approvalLabel?: string;
    approvalWarning?: (args: Record<string, unknown>) => string | undefined;
};

const RENAMED_ALLOCATION_FIELDS = { inverse_selection: "inverse", include_null: "includeNull" };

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
    list_reports: { renamedFields: { name: "nameContains" } },
    list_budgets: { renamedFields: { name: "nameContains" } },
    list_allocations: { renamedFields: { name: "nameContains" } },
    // The API's default page of 50 cuts the dimension list short for callers that read one page.
    list_dimensions: {
        queryDefaults: { maxResults: 200 },
        descriptionSuffix:
            "This tool requests 200 dimensions per page unless maxResults is set (the API's own default is 50).",
    },
    create_allocation: { renamedFields: RENAMED_ALLOCATION_FIELDS },
    update_allocation: { renamedFields: RENAMED_ALLOCATION_FIELDS },
    create_cloudflow_connection: {
        renamedFields: { idempotencyKey: "Idempotency-Key" },
        descriptionSuffix: CLOUDFLOW_RETRY_HINT,
    },
    export_datahub_dataset_records: {
        responsePageTokenHeader: "X-Next-Page-Token",
        descriptionSuffix:
            "This tool returns a JSON envelope with data (the unchanged CSV or JSONL page body) and pageToken (from X-Next-Page-Token). Pass a non-empty pageToken back as pageToken to advance; null means the final page. MCP does not expose the HTTP headers directly.",
    },
    // Fetches selected layer components by ID; POST carries the component ID lists.
    get_statussheet_components: { readOnly: true },
    assign_objects_to_label: { emptyResponseText: "Successfully updated label assignments." },
    // Permanently deletes DataHub events via POST instead of DELETE.
    delete_datahub_events_by_filter: { approvalGated: true },
    // Each recipe carries its manual remediation text; the API's default page of 50 is ~100 KB.
    list_composer_recipes: {
        queryDefaults: { maxResults: 20 },
        descriptionSuffix:
            "Each recipe includes its remediation text, so this tool requests 20 recipes per page unless maxResults is set (the API's own default is 50; pages of 50 or more can exceed the MCP result size limit).",
    },
    get_composer_resource_class_schema: {
        resultPaged: true,
        descriptionSuffix:
            "A large class is returned in parts: a response with a non-empty `pageToken` or `nextPageToken` has more of the class, returned when that value is passed as the `pageToken` argument. A response with neither is the last part.",
    },
    create_composer_recipe: {
        approvalGated: true,
        isDryRun: (args) => args.dryRun === true,
        approvalLabel: "Save a new Composer recipe",
        approvalWarning: (args) => (args.isPublic === true ? PUBLIC_RECIPE_WARNING : undefined),
        descriptionSuffix:
            "A call with dryRun set to true saves nothing and runs at once, without approval. Any other call saves the recipe and needs approval.",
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
    get_cloud_diagrams_stats: { resultPaged: true },
    get_label_assignments: { resultPaged: true },
    list_account_team: { resultPaged: true },
    list_cloud_diagram_activity_groups: { resultPaged: true },
    list_cloud_diagram_node_activities: { resultPaged: true },
    list_datahub_datasets: { resultPaged: true },
    list_organizations: { resultPaged: true },
    list_platforms: { resultPaged: true },
    list_products: { resultPaged: true },
    list_roles: { resultPaged: true },
    list_ticket_comments: { resultPaged: true },
    list_users: { resultPaged: true },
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
