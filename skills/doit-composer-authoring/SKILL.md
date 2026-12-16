---
name: doit-composer-authoring
description: Author, validate, review and save DoiT Composer recipes from resource-class schemas, including query filters, metrics, governance pillars, publication, approval and save recovery.
license: MIT
metadata:
  doit/skill-version: "1"
---

# DoiT Composer recipe authoring

Use the DoiT MCP Composer tools with access to the intended customer tenant. The tools accept a
full recipe, not a prompt. Build the recipe in the AI client from current resource-class schemas;
no separate model or service writes it.

## Workflow

1. Call `list_composer_resource_classes` to find resource classes. Use `provider` to narrow the
   index and `pageToken` for later pages. The default page is 50 classes; the maximum is 100.
2. Call `get_composer_resource_class_schema` for each selected class. The default `compact` view
   contains the property, relation and metric keys needed for a recipe. Use exact keys, operators,
   aggregations and time units from that response rather than inventing them.
3. Build a full recipe using the shape below. Give every query node a unique key and matching
   `id`. Use the same key for `issuedResource` when choosing the findings node yourself.
4. Call `validate_composer_recipe({ recipe })`. This POST is read-only and needs no approval. It
   returns `valid`, the completed `recipe`, `errors[]`, and `warnings[]`. An invalid recipe returns
   a normal tool result with `valid: false`; repair every reported path and validate again.
5. Show the user the completed recipe and all warnings. If the caller-authored recipe changes
   after validation, validate it again. Keep that current caller-authored recipe for save; the
   completed response is review output, not a source of stale metadata.
6. When the user explicitly requests the save, call `save_composer_recipe` with the current
   caller-authored recipe and the intended top-level `isPublic`. The first call only stages an
   approval summary; it does not save. The summary names the recipe, tenant, visibility, severity,
   pillars, standards, node count, resource classes and issued resource, and quotes the
   description, remediation steps, impact explanation and reference URL that will be saved.
   Provider and scanning behavior are derived again during save. Only caller-authored recipe
   fields are sent; completed fields such as `provider` and `pillars` are dropped before the
   request.
7. After the user approves that exact summary, call `confirm_action` with the returned
   `approvalToken`. The token expires after five minutes, is bound to the caller, and works at most
   once. Confirmation executes the staged recipe unchanged; replacement arguments are ignored.
   Missing approval storage or user identity fails closed without saving.
8. A successful save returns `recipeId`. The recipe opens in the Composer console and scans on the
   next run unless its provider is `general`. Scanning can be turned off in the console.

Save is not idempotent. A `502` with an unknown save outcome means the recipe may exist: inspect
`list_composer_recipes` before another save. Only a `503` Problem Details response marked
`retryable` was refused before any write and is safe to retry; treat any other `5xx` as an unknown
outcome. A `429` includes `Retry-After`.

## Recipe envelope

Validation takes only the recipe and an optional customer scope:

```json
{
  "recipe": {
    "title": "Example recipe",
    "query": {}
  },
  "customerContext": "optional-tenant-id"
}
```

Save adds top-level visibility:

```json
{
  "recipe": {
    "title": "Example recipe",
    "query": {}
  },
  "isPublic": false,
  "customerContext": "optional-tenant-id"
}
```

The empty `query` objects above illustrate the envelope only; a valid recipe needs at least one
query node. Use the full examples below for the node shape.

Caller-authored recipe fields:

| Field | Rule |
| --- | --- |
| `title` | Required by server validation. |
| `description` | Optional explanation of the finding. |
| `severity` | `critical`, `high`, `medium`, or `low`; completion defaults an omitted value to `medium`. |
| `pillar` | At least one of `Security`, `Cost`, `Operations`, or `Performance`. |
| `standard` | Optional compliance standard strings. |
| `query` | One to 20 nodes, keyed by node ID. |
| `issuedResource` | Optional query-node key; completion derives it when omitted. |
| `issuedResourceClass` | Optional class for the findings node; completion derives it. |
| `remediationSteps` | Optional manual remediation instructions. |
| `impactExplanation` | Optional explanation of the impact. |
| `referenceUrl` | Optional remediation reference URI. |

Dry-run completion adds or derives `provider`, the stored `pillars` object, `visualizationState`,
remediation mappings, `customer`, `author`, `lastUpdatedBy`, and `isPublic`. These completed fields
are review output. Save the current caller-authored recipe, and validate it again after any edit;
the API recomputes completion. Identity fields from the verified credential win, so recipe fields
must not be used to select a tenant or actor.

`isPublic` is a top-level save argument, not a recipe-owned setting. It defaults to `false`, shown
as Draft. `true` is shown as Published. A Published recipe owned by the `doit` customer is visible
to every DoiT customer; publication in another customer does not share it across customers.

## Query nodes

Every node requires this shape:

```json
{
  "id": "node-1",
  "title": "AWS EC2 Instance #1",
  "resourceClass": "awsEC2Instance",
  "filtersGroups": {
    "id": 1,
    "operator": "and",
    "childrenGroups": []
  },
  "properties": {},
  "comparisons": {},
  "relations": {},
  "arrayParentToContainsCondition": {}
}
```

The node's key in `query` must match `id`. `resourceClass` comes from the index. Filter group IDs
are integers, and each property filter's `group` refers to its filter group. `childrenGroups` can
contain nested groups with the same `id`, `operator`, and `childrenGroups` shape.

Property filters use exact keys from the class schema:

```json
{
  "group": 1,
  "timespan": {
    "relation": "last",
    "value": 7,
    "unit": "day"
  },
  "aggregation": "Average",
  "pointsAggregation": "Avg",
  "conditions": [
    [
      {
        "negate": false,
        "operator": "<=",
        "value": 25
      }
    ]
  ]
}
```

Conditions also support the schema's `isNull`, `exist`, `keyCondition`, and `valueCondition`
fields. Operators depend on the property or metric type. Metric `aggregation` values come from the
metric's `aggregations`; `pointsAggregation` is `Avg`, `Sum`, `Min`, or `Max`. Timespan relations
are `last`, `next`, or `this`, with `day`, `week`, or `month` units.

Relations are keyed by the relation path from the class schema. Set every relation's `negate` to
`false`; negated relations are unsupported. Relation property filters use the same property-filter
shape. Omit `groupBy` from every query node; it is unsupported in this recipe format.

## Worked example: unfiltered EC2 findings

This recipe finds every EC2 instance. Empty property, comparison, and relation maps are intentional.

```json
{
  "recipe": {
    "title": "EC2 instance inventory",
    "description": "Reports every EC2 instance for review.",
    "severity": "low",
    "pillar": ["Operations"],
    "standard": [],
    "issuedResource": "node-1",
    "query": {
      "node-1": {
        "id": "node-1",
        "title": "AWS EC2 Instance #1",
        "resourceClass": "awsEC2Instance",
        "filtersGroups": {
          "id": 1,
          "operator": "and",
          "childrenGroups": []
        },
        "properties": {},
        "comparisons": {},
        "relations": {},
        "arrayParentToContainsCondition": {}
      }
    }
  }
}
```

Validate this body, review the completed result, then pass the current caller-authored `recipe` to
save. Validate again if anything changes after that review.

## Worked example: low CPU utilization

This recipe finds EC2 instances whose average CPU utilization is at most 25 percent over seven
days. The metric key illustrates the exact key form supplied by the EC2 class schema; use the key
from the current schema response when validating.

```json
{
  "recipe": {
    "title": "Low CPU EC2 instances",
    "description": "Average CPU utilization is at most 25 percent over seven days.",
    "severity": "high",
    "pillar": ["Cost"],
    "standard": [],
    "issuedResource": "node-1",
    "query": {
      "node-1": {
        "id": "node-1",
        "title": "AWS EC2 Instance #1",
        "resourceClass": "awsEC2Instance",
        "filtersGroups": {
          "id": 1,
          "operator": "and",
          "childrenGroups": []
        },
        "properties": {
          "awsEC2/InstanceId~metric~AWS/EC2.CPUUtilization": {
            "group": 1,
            "timespan": {
              "relation": "last",
              "value": 7,
              "unit": "day"
            },
            "aggregation": "Average",
            "pointsAggregation": "Avg",
            "conditions": [
              [
                {
                  "negate": false,
                  "operator": "<=",
                  "value": 25
                }
              ]
            ]
          }
        },
        "comparisons": {},
        "relations": {},
        "arrayParentToContainsCondition": {}
      }
    }
  }
}
```

## Multiple nodes and providers

Use unique node keys, node IDs, and filter group IDs. Set `issuedResource` to the node whose
findings the recipe should produce. Completion derives one provider when all nodes share it and
`general` when providers are mixed. A `general` recipe is valid but does not scan; its dry-run
warnings explain this, and the save approval notes that scan behavior depends on the provider
derived during save.

## Limits and result sizes

- Recipe request body: at most 64 KiB.
- Query: 1 to 20 nodes.
- Resource-class index: 50 classes per page by default, 100 maximum.
- Resource-class detail: use the default `compact` view; `full` can exceed the MCP result cap.
- MCP tool result: keep each response below 140,000 characters.
- Starting request budgets: 30 dry runs and 10 saves per user per minute. The API's `429` response
  and `Retry-After` header govern the available capacity.
- Approval token: one use, one caller, five minutes.

Validation errors are returned together with JSON Pointer `path`, stable `code`, and readable
`message` fields. Save refusals preserve the same `errors[]`; fix the paths and validate again
instead of retrying an invalid save.
