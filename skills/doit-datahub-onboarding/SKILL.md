---
name: doit-datahub-onboarding
description: Guide end-to-end DoiT DataHub onboarding from BigQuery warehouse ingestion through step-based metadata readiness checks and Cloud Analytics modeling (allocations, custom metrics, and unit-economics reports). Delegates GCP dataset connection setup to doit-cloud-connect.
license: MIT
metadata:
  doit/skill-version: "1"
  doit/api-contract: "datahub/v2"
---

# DoiT DataHub Onboarding

Requires DoiT MCP tools and customer-authorized access to the source BigQuery project and dataset. Loading this skill grants no permission to create or modify cloud resources, views, warehouse integrations, or analytics objects.

## Scope and delegation

- **GCP dataset connection setup (`gcp_dataset` + `datahub-bigquery`)**: Delegate entirely to `skill://doit-cloud-connect/SKILL.md` (specifically `skill://doit-cloud-connect/references/gcp.md`). Do not duplicate IAM scripts, service account setup, or Cloud Connect registration steps here.
- **BigQuery warehouse ingestion (`datahub/v2`)**: Read [BigQuery warehouse ingestion](references/warehouse-bigquery.md) for the required BigQuery view contract, `dryRun=true` preview workflow, strong ETag / `Idempotency-Key` mutation rules, and async `run` / `backfill` operation checks.
- **Cloud Analytics modeling (`analytics/v1`)**: Read [Cloud Analytics modeling](references/analytics-modeling.md) once ingested metadata has materialized to discover exact metric/dimension keys and create allocations, custom metrics, and reports.

## Step-based workflow

Execute in discrete, resumable steps. Never block in a long polling loop waiting for background metadata materialization.

### Step 1: Confirm target dataset, BigQuery view, and Cloud Connect readiness

1. Confirm the target DataHub dataset `dataset` name (cannot match a built-in cloud provider such as `google-cloud`, `amazon-web-services`, or `microsoft-azure`), source BigQuery `projectId`, `dataset` (default `doit_datahub`), and `view` (default `datahub_metrics`).
2. Check existing GCP connections via `list_cloud_connections` (`provider: "gcp"`) for a healthy `gcp_dataset` connection covering the source `projectId` + `dataset` with the `datahub-bigquery` feature enabled.
3. If no healthy connection exists, switch to `skill://doit-cloud-connect/SKILL.md` (`references/gcp.md`) to onboard and verify the `gcp_dataset` connection first, then return here with the verified `connectionId`.
4. Ensure the source BigQuery view matches the required DataHub schema in [BigQuery warehouse ingestion](references/warehouse-bigquery.md).

### Step 2: Create and run the BigQuery warehouse integration

1. Inspect existing integrations via `list_datahub_warehouse_integrations` to avoid duplicates.
2. Call `create_datahub_warehouse_integration` with `dryRun: true` and a fresh UUIDv4 `Idempotency-Key` first. Verify the previewed `dataset`, `bigquery` coordinates, `lookbackDays`, and `runCadenceHours`.
3. Create the integration (`dryRun: false`) with a fresh `Idempotency-Key`. Note the returned `id` and quoted `etag` field from the JSON response body (MCP tools return response bodies rather than HTTP headers; pass that exact `etag` value in `If-Match` for all subsequent `update`, `pause`, `resume`, and `delete` mutations).
4. If historical dates are needed beyond `lookbackDays`, call `backfill_datahub_warehouse_integration` (preview with `dryRun: true` first); otherwise wait for the initial run or call `run_datahub_warehouse_integration`.
5. Check the returned operation `id` from the `DatahubOperation` JSON body via `get_datahub_operation` with short bounded pauses (MCP does not surface HTTP `Retry-After` or `Location` headers) until `status` is `succeeded` or `failed`. If `failed`, inspect the RFC 9457 `error` (`code`, `detail`) and fix the view, credentials, or query limits before retrying.

### Step 3: Check DataHub metadata readiness (step-based, non-blocking)

Ingested rows appear in DataHub before Cloud Analytics metadata finishes materializing (typically 1–11 minutes after first ingest).

1. Call `get_datahub_dataset` once for the target dataset and inspect `dimensions`, `metrics`, and `records`. Right after a first ingest, `get_datahub_dataset` may return `404` until the next 10-minute metadata sync runs; once `dimensions` and `metrics` populate, `records` may still be omitted for up to ~15 minutes while the dataset summary cache refreshes.
2. For custom/extended metric keys (anything other than the standard basic metrics `cost`, `usage`, and `savings`, which are queried with `type: "basic"`), call `list_extended_metrics` filtered to `billing-datahub` (`filter: "dataSource:billing-datahub"`) and confirm every expected extended metric key is listed.
3. **Readiness rule**: Metadata is ready once `dimensions`/`metrics` are present on `get_datahub_dataset` (even if `records` is still omitted) **and** every expected custom/extended metric key appears in `list_extended_metrics` (basic metrics `cost`, `usage`, and `savings` appear on `get_datahub_dataset` only and are not returned by `list_extended_metrics`). If `get_datahub_dataset` returns `404` or expected keys are missing, do not busy-wait or repeatedly poll within the same turn — report the completed ingestion operation ID, ingested row count, and the exact next check to run in a follow-up turn once metadata has materialized.

### Step 4: Model and verify in Cloud Analytics

Once Step 3 confirms all expected dimensions and extended metrics are present, follow [Cloud Analytics modeling](references/analytics-modeling.md) to:

1. Build any required allocations (`create_allocation`) using verified dimension keys.
2. Build derived unit-economics custom metrics (`create_custom_metric`, previewing with `dryRun: true` first) using verified extended metric keys.
3. Validate numbers with `run_query` (`dataSource: "billing-datahub"`) and compare totals against source BigQuery aggregates before saving the final report via `create_report`.
