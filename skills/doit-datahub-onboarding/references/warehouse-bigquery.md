# BigQuery Warehouse Ingestion (`datahub/v2`)

Use the `/datahub/v2/warehouse-integrations` tools to configure, update, pause, resume, run, backfill, and delete BigQuery warehouse integrations.

## Prerequisite: GCP Dataset Connection

Before creating a BigQuery warehouse integration, a healthy `gcp_dataset` Cloud Connect connection with the `datahub-bigquery` feature enabled must exist for the source BigQuery `projectId` and `dataset`. Delegate all GCP IAM setup, connection registration, and verification to `skill://doit-cloud-connect/SKILL.md` (`references/gcp.md`).

If the customer has multiple `gcp_dataset` connections for the same project and dataset, pass the verified `bigquery.connectionId` explicitly; otherwise the API rejects ambiguous credentials with `400 datahub.credential_error`.

## Source BigQuery View Contract

The customer's BigQuery view (defaults: dataset `doit_datahub`, view `datahub_metrics`) must expose columns matching the DataHub warehouse ingestion schema (column names are matched case-insensitively):

| Column | BigQuery Type | Required | Notes |
|---|---|---|---|
| `EVENT_TIME` | `TIMESTAMP` | Yes | Event timestamp in UTC (must be `TIMESTAMP`, not `DATE`); queried by day window (`lookbackDays` or backfill range). |
| `METRIC_TYPE` | `STRING` | Yes | Metric key name (for example, `active_users`, `requests`). Rows with null/empty values are skipped. |
| `METRIC_VALUE` | `FLOAT64`, `INT64`, `NUMERIC`, or `BIGNUMERIC` | Yes | Numeric metric value. |
| `EVENT_ID` | `STRING` | No | Optional explicit event ID for deduplication (trimmed). |
| `FIXED_DIMENSIONS` | `JSON` or `ARRAY<STRUCT<key STRING, value ...>>` | No | Standard DataHub fixed dimensions (for example, `service_description`, `region`, `sku_id`); keys are validated against allowed fixed dimension keys. |
| `LABELS` | `JSON` or `ARRAY<STRUCT<key STRING, value ...>>` | No | Custom key/value labels usable in filters, groupings, and allocations. |
| `PROJECT_LABELS` | `JSON` or `ARRAY<STRUCT<key STRING, value ...>>` | No | Project-level labels. |
| `SYSTEM_LABELS` | `JSON` or `ARRAY<STRUCT<key STRING, value ...>>` | No | System labels. |

Validate the view with a bounded `SELECT ... LIMIT 5` in BigQuery before creating the integration so schema errors (`contract_mismatch`) surface immediately.

### Allowed `FIXED_DIMENSIONS` keys

`FIXED_DIMENSIONS` only accepts these 17 canonical keys (case-insensitive; any other key fails ingestion with `contract_mismatch`, and `is_marketplace` must be `"true"` or `"false"`):

`billing_account_id`, `cost_type`, `country`, `is_marketplace`, `operation`, `pricing_unit`, `project_id`, `project_name`, `project_number`, `region`, `resource_global_id`, `resource_id`, `service_description`, `service_id`, `sku_description`, `sku_id`, `zone`.

Place custom business dimensions (such as `product`, `environment`, or `tenant_tier`) in `LABELS` rather than `FIXED_DIMENSIONS`.

### Cross-dataset views and `billingProjectId`

- If the view queries tables in another BigQuery dataset, configure it as an **authorized view** on the underlying source dataset(s) so the `gcp_dataset` service account does not need broad read access to those source datasets.
- By default, BigQuery queries are billed to `bigquery.projectId`. Set `bigquery.billingProjectId` if jobs should run in a different GCP project (the `gcp_dataset` service account must hold `roles/bigquery.jobUser` on that billing project).
- Set `bigquery.location` when the dataset lives outside the default query location, and set `bigquery.maxBytesBilled` to guard against unexpectedly expensive view scans.

## Mutation Rules (Terraform-Ready Contract)

- **`Idempotency-Key` (required on all writes)**: Send a fresh UUIDv4 on every distinct `POST`, `PATCH`, `DELETE`, or `actions/*` call. Reuse the exact same key only when retrying the identical request after an uncertain network result. Reusing a key with a different payload returns `422 idempotency_key_reused`.
- **`dryRun: true` preview**: Supported on create, update, pause, resume, run, and backfill without persisting changes or reserving the `Idempotency-Key` (MCP tools return the JSON preview body directly; HTTP headers like `X-Dry-Run` are not surfaced). Always preview create, update, and backfill changes before executing. Note that `delete_datahub_warehouse_integration` is approval-gated (`confirm_action`) on every invocation — including `dryRun: true` — and returns an empty body on `204` once confirmed.
- **Strong `etag` + `If-Match`**: `create`, `get`, `update`, `pause`, and `resume` return a quoted `etag` field in the JSON response body (MCP tools do not expose HTTP response headers directly). Pass that exact `etag` value in `If-Match` on `update`, `pause`, `resume`, and `delete` (`428 precondition_required` if omitted; `412 precondition_failed` if stale — re-read with `get_datahub_warehouse_integration` before retrying).
- **RFC 7396 Merge Patch (`update_datahub_warehouse_integration`)**: Only `lookbackDays`, `runCadenceHours`, and optional `bigquery` execution fields (`billingProjectId`, `connectionId`, `location`, `maxBytesBilled`) are mutable. Omit a field to keep its current value; set an optional field to `null` to clear it. Changing `dataset`, `warehouseType`, `bigquery.projectId`, `bigquery.dataset`, or `bigquery.view` requires creating a new integration.

## Async Runs and Backfills

- `run_datahub_warehouse_integration` triggers an immediate lookback run and returns a `DatahubOperation` JSON body (`id`, `operationUrl`, `status`, `metadata`).
- `backfill_datahub_warehouse_integration` accepts inclusive `startDate` and `endDate` (`YYYY-MM-DD`, UTC, bounded by the API's maximum window) and returns a `DatahubOperation` JSON body with `metadata.totalDays`, `metadata.completedDays`, and `metadata.failedDays`.
- Check status with `get_datahub_operation` using the returned `id` and short bounded pauses (MCP does not expose HTTP `Retry-After` or `Location` headers). Stop once `status` is `succeeded` or `failed`.
- `datahub.integration_not_active` (`409`): the integration is `paused`; resume it first via `resume_datahub_warehouse_integration`.
- `datahub.integration_disabled` (`409`): disabled by an operator; do not attempt to resume programmatically.

## Common Error Codes

| Code | Status | Resolution |
|---|---|---|
| `datahub.reserved_dataset` | 400 | Choose a dataset name that does not match a built-in cloud provider. |
| `datahub.credential_error` | 400 | Verify the `gcp_dataset` connection via `doit-cloud-connect` or supply an explicit `bigquery.connectionId`. |
| `datahub.invalid_backfill_range` | 400 | Fix `startDate`/`endDate` format (`YYYY-MM-DD`), ordering (`startDate <= endDate`), or max range. |
| `datahub.feature_not_entitled` | 403 | The customer's subscription does not include DataHub. Report clearly and stop. |
| `datahub.duplicate_integration` | 409 | Reuse or update the existing integration returned by `list_datahub_warehouse_integrations`. |
| `precondition_failed` | 412 | Re-read with `get_datahub_warehouse_integration` to get the fresh `etag`, then retry with a new `Idempotency-Key`. |
