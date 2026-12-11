# Cloud Analytics Modeling for DataHub Datasets

Proceed only after Step 3 confirms that the dataset's dimensions and metrics have materialized. Never guess metric keys or label keys — always discover them from the API first.

## 1. Discover Verified Keys

1. **Dataset schema**: Call `get_datahub_dataset` with the dataset `name`.
   - `dimensions[]`: each entry has `type` (for example, `fixed`, `label`, `project_label`, `system_label`) and `key`.
   - `metrics[]`: each entry has `key` and ingested event `count`.
2. **Extended metrics**: For custom/extended metric keys (anything other than standard basic metrics `cost`, `usage`, and `savings`, which use `type: "basic"` and appear only on `get_datahub_dataset`), call `list_extended_metrics` with `filter: "dataSource:billing-datahub"` to confirm the exact extended metric keys recognized by Cloud Analytics reports and custom metrics.
3. **Dimensions**: Call `list_dimensions` (and `get_dimension` for allowed values) when combining DataHub metrics with cloud billing dimensions such as `cloud_provider`, `service_description`, or `project_id`.

## 2. Create Allocations

Use `list_allocations` first to avoid duplicating existing rules. When segmenting cloud spend alongside DataHub business metrics (or scoping a custom metric variable to a DataHub dataset):

- Call `create_allocation` with verified dimension `type` and `key` values from Step 1. Use a **single allocation** (`rule`, producing `allocationType: "single"`) whenever the allocation will be referenced as `allocationId` in a custom metric variable — group allocations (`rules`) are rejected by `create_custom_metric`.
- Verify the created allocation with `get_allocation` before referencing it as a filter, group, or custom metric variable.

## 3. Create Unit-Economics Custom Metrics

To combine cloud cost with ingested DataHub business metrics (for example, cost per active user or cost per request):

1. Check existing custom metrics via `list_custom_metrics`.
2. Preview the new custom metric via `create_custom_metric` with `dryRun: true` and a fresh `Idempotency-Key`.
   - Each item in `variables[]` requires both `metric` and a single-allocation `allocationId` (do not send a `letter` property — array order assigns `A`..`E`).
   - Reference cloud cost with `metric: { type: "basic", value: "cost" }`.
   - Reference each DataHub extended metric with `metric: { type: "extended", value: "<verified_metric_key>" }` (or `type: "basic"` for standard `cost`, `usage`, or `savings`).
   - Combine variables in `formula` (for example, `A / B` for cost per unit).
3. Create the custom metric (`dryRun: false`) with a fresh `Idempotency-Key` and record its `id`.

## 4. Validate Numbers and Save the Report

1. Run an ad-hoc verification query with `run_query` using `dataSource: "billing-datahub"`, the target time range, the DataHub extended metric(s) or new custom metric ID, and any grouping dimensions.
2. Compare the returned totals and per-day/per-dimension values against the source BigQuery view aggregates over the exact same UTC date window. Investigate any mismatch (timezone boundary, lookback truncation, or missing label) before saving.
3. Save the report with `create_report` (`dataSource: "billing-datahub"`) and confirm it renders via `get_report_results`.
