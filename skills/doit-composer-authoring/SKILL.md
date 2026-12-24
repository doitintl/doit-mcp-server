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
   `id`. Use the same key for `issuedResource` when choosing the findings node yourself. Don't
   send an `id` for the recipe itself.
4. Call `create_composer_recipe({ recipe, dryRun: true })`. A dry run saves nothing and needs no
   approval. It returns `valid`, the completed `recipe`, `errors[]`, and `warnings[]`. An invalid
   recipe returns a normal tool result with `valid: false`; repair every reported path and run the
   dry run again.
5. Show the user the completed recipe and all warnings. `valid: true` means the recipe passed
   validation, not that a save will succeed: a token without the Manager permission or an email
   is still refused. If the caller-authored recipe changes
   after the dry run, run it again. Keep that current caller-authored recipe for the save; the
   completed response is review output, not a source of stale metadata.
6. When the user explicitly requests the save, call `create_composer_recipe` with the current
   caller-authored recipe, the intended top-level `isPublic`, and no `dryRun`. That call only
   stages an approval summary of the exact request; it does not save. The summary lists
   `isPublic` before the recipe body when it is set.
7. After the user approves that exact summary, call `confirm_action` with the returned
   `approvalToken`. The token expires after five minutes, is bound to the caller, and works at most
   once. Confirmation executes the staged request unchanged; replacement arguments are ignored.
   Missing approval storage or user identity fails closed without saving.
8. A successful save returns `201` with `recipeId`. The recipe runs on the next scan, unless its
   completed `provider` is `general`: that recipe is saved, but the scanner skips it.
   `list_composer_recipes` shows a recipe only after a scan reports results for it.

For five minutes after a save, saving the same recipe again as the same user returns `409` with
code `composer-api.duplicate_recipe_save` and creates nothing. Treat it as already saved. The tool
error doesn't include the existing recipe's ID, so point the user to the Console's Composer recipe
list, and don't change the recipe just to get past it. Changing only `isPublic`, property order or
string escaping still counts as the same recipe. After five minutes the same save creates another
recipe; there is no `Idempotency-Key`.

A `502` on a save means the recipe may have been saved, and the API can't confirm it: there is no
lookup by recipe ID, and `list_composer_recipes` doesn't show the recipe until a scan reports
results. Don't save again automatically; ask the user to look for the recipe
in the Console's Composer recipe list first. A `503` means nothing was saved and the request is
safe to retry; treat any other `5xx` on a save as an unknown outcome. A `429` includes
`Retry-After`.

## Access

- Dry run: the Cloud Insights entitlement, the Cloud Insights Read-only or Manager permission,
  and a Composer entitlement.
- Save: the Cloud Insights entitlement, the Cloud Insights Manager permission, a Composer
  entitlement, and an API token with a verified email. A token without an email, such as a
  service account's, gets `403`.
- A read-only token gets `403` for both dry runs and saves.
- The schema tools need the Cloud Insights entitlement and the Read-only or Manager permission,
  but no Composer entitlement.

## Recipe envelope

A dry run takes the recipe, `dryRun: true`, and an optional customer scope:

```json
{
  "recipe": {
    "title": "Example recipe",
    "pillar": ["Operations"],
    "query": {
      "node-1": {
        "id": "node-1",
        "title": "",
        "resourceClass": "awsEC2Instance",
        "filtersGroups": { "id": 0, "operator": "and", "childrenGroups": [] }
      }
    }
  },
  "dryRun": true,
  "customerContext": "optional-tenant-id"
}
```

A save sends the same `recipe`, omits `dryRun`, and adds top-level visibility:

```json
{
  "recipe": {
    "title": "Example recipe",
    "pillar": ["Operations"],
    "query": {
      "node-1": {
        "id": "node-1",
        "title": "",
        "resourceClass": "awsEC2Instance",
        "filtersGroups": { "id": 0, "operator": "and", "childrenGroups": [] }
      }
    }
  },
  "isPublic": false,
  "customerContext": "optional-tenant-id"
}
```

A body-level `id` next to `recipe`, or a `recipe` that isn't an object, returns `400` in both
modes. An `id` inside `recipe` is reported as `recipe.id_not_allowed` in a dry run and returns
`400` on save. `subscribed` is accepted and ignored. An unknown query parameter returns `400`.

Caller-authored recipe fields:

| Field | Rule |
| --- | --- |
| `title` | Required by validation; a missing one is `/title`, `recipe.title_required`. |
| `description` | Optional; defaults to an empty string. |
| `severity` | `critical`, `high`, `medium`, or `low`; defaults to `medium`. |
| `pillar` | Required by validation: at least one of `Security`, `Cost`, `Operations`, `Performance`. A missing one is `/pillar`, `recipe.pillar_required`. Duplicates are dropped. |
| `standard` | Optional compliance standard strings. Duplicates are dropped. |
| `query` | Required: one to 20 nodes, keyed by node ID. |
| `issuedResource` | Optional query-node key for the findings. Defaults to the first key of `query`; a value that isn't a key of `query` is replaced by it. At most 255 characters. |
| `issuedResourceClass` | Ignored; the class comes from the `issuedResource` node. A non-string value is `recipe.field_invalid`. |
| `remediationSteps` | Optional manual remediation instructions. |
| `impactExplanation` | Optional explanation of the impact. |
| `referenceUrl` | Optional remediation link. Must start with `http://` or `https://` and contain no spaces, or it is `recipe.reference_url_invalid`. A blank value counts as missing. |

Text can't contain a NUL character or an incomplete Unicode character, such as half an emoji.

Defaults for `severity`, `description`, and `issuedResource` are applied without an error or
warning; check the completed recipe to see them.

A dry run always returns the fully completed recipe, valid or not. Completion adds or derives
`provider`, the stored `pillars` object, `visualizationState`, remediation mappings, `customer`,
`author`, `lastUpdatedBy`, and `isPublic`. These completed fields are review output. Save the
current caller-authored recipe, and validate it again after any edit; the API recomputes
completion. `customer`, `author`, and `lastUpdatedBy` come from the API token, and visibility and
ownership fields inside `recipe` are ignored, so recipe fields can't select a tenant or actor.

`isPublic` is a top-level save argument, not a recipe-owned setting. It defaults to `false`, shown
as Draft in the Console. `true` is shown as Published. Only this top-level field controls
publication. For DoiT's own public catalog account, a Published recipe is visible to every customer
whose Composer entitlement covers it; a dry run reports this as `publication.all_customers`, a save
doesn't.

## Query nodes

Every node needs `id`, `title` (which may be empty), `resourceClass`, and `filtersGroups`. The
`properties`, `comparisons`, `relations`, and `arrayParentToContainsCondition` maps are optional;
the Console sends them empty when unused:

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

The node's key in `query` must equal `id` and can't contain `~` (`node.id_invalid`). A node field
the scanner doesn't use, such as a misspelled `propertiez`, is only a `node.field_unknown`
warning, so fix it before saving: the scanner ignores that filter. `resourceClass` comes from the index. Filter group
`id`s are integers, `operator` is `and` or `or`, and each property filter's `group` is the `id` of
its filter group. `childrenGroups` can contain nested groups with the same `id`, `operator`, and
`childrenGroups` shape.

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

A metric filter needs `timespan`, `aggregation`, and `pointsAggregation`, none of them null.
Metric `aggregation` values come from the metric's `aggregations`; `pointsAggregation` is `Avg`,
`Sum`, `Min`, or `Max`. A timespan has `relation` (`last`, `next`, or `this`), an integer `value`,
and `unit` (`day`, `week`, or `month`). Every metric condition is a number condition, and `isNull`
isn't accepted there.

A property condition's fields depend on the property's `type` in the class schema:

- `number`: `negate`, `operator` (`=`, `>=`, or `<=`), and a number `value`.
- `string`: `negate`, `operator` (`=` or `RegEx`), and a string or integer `value`. A `RegEx`
  value is a Python regular expression, not a glob: use `prod`, not `*prod*`. Avoid nested
  repeats such as `(a+)+$`: they pass validation but can be very slow to scan.
- `boolean`: a boolean `value` and no `operator`.
- `datetime` and `timestamp`: `negate`, plus `relation`, `unit`, and an integer `value` as in a
  timespan.

`negate` must be a boolean where it applies. A boolean `isNull` alone is enough in a property
condition; the other fields are then ignored.

Some filters take other fields:

- A tag filter's key ends in `~tag`. Its conditions need `exist` and `keyCondition`;
  `valueCondition` is optional and can't be null. Both are `string` conditions.
- A cost filter's key ends in `~cost`. It needs `timespan`, `aggregation`, `blended` (a boolean),
  and `costTypes` (a list of strings). Its conditions are `number` conditions.
- The `ipAddress` filter of an `externalIP` node takes `negate` with `address` and `netmask`, or
  with `fromAddress` and `toAddress`.

Relations are keyed by a relation `key` from the class schema. Set every relation filter's `negate`
to `false`; `true` is a validation error. To filter on the other node's properties, set them in
that node's own `properties`: the scanner ignores property filters set on a relation, and validation
doesn't report them. Only a network-access relation reads `properties`, and only its `access`.

Omit `groupBy` from every query node; it returns `query.group_by_unsupported`.

Comparisons are keyed by this node's property `key`, then by the other node's key in `query`, then
by that node's property `key`. Each one holds an `operator`:

- Both properties must have the same `type`; `datetime` and `timestamp` count as the same
  (`comparison.types_mismatch`).
- `string` and `boolean` properties take only `=` and `!=`. `number`, `datetime` and `timestamp`
  also take `>`, `<`, `>=`, and `<=`.
- Two query nodes can have only one comparison between the same node classes
  (`comparison.duplicate`). The node class is the part of a property `key` before the last `/`.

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

Dry-run this body, review the completed result, then pass the current caller-authored `recipe` to
the save. Run the dry run again if anything changes after that review.

## Worked example: low CPU utilization

This recipe finds EC2 instances whose average CPU utilization is at most 25 percent over seven
days. The metric key is copied from the EC2 class schema; use the key from the current schema
response when validating.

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
          "EC2-describeInstances.Reservations[item].Instances[item]/InstanceId~metric~AWS/EC2.CPUUtilization": {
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

Use unique node keys, node IDs, and filter group IDs. Link every node to the others, directly or
through another node, with a relation or a comparison. An unlinked node is `query.disconnected`,
reported only once the rest of the query is valid, so run the dry run again after other fixes. Set `issuedResource` to the node whose
findings the recipe should produce; otherwise it defaults to the first key of `query`. Completion
derives the provider shared by the query's resource classes, or `general` when they differ or none
is known. A `general` recipe is valid and can be saved, but the scanner skips it, so it never
produces results. A dry run reports this as the `provider.general_skipped` warning; a save
doesn't, so check the dry-run warnings before saving. The provider is derived again during save.

## Limits and result sizes

- Recipe request body: at most 64 KiB; a larger body returns `413`.
- Completed recipe: also at most 64 KiB. It is larger than the request because completion adds
  `visualizationState`; one over the limit is reported as `recipe.body_too_large` at the path
  `""`.
- Query: 1 to 20 nodes, nested at most 32 levels deep (`query.too_deep`).
- Regular expressions: at most 1,000 characters each, and 4,000 in total for a recipe's different
  ones (`property.pattern_too_long`). One Python can't compile is `property.pattern_invalid`.
- Resource-class index: 50 classes per page by default, 100 maximum.
- Resource-class detail: use the default `compact` view; `full` can exceed the MCP result cap.
- MCP tool result: keep each response below 140,000 characters.
- Rate limits: dry runs and saves have separate per-user limits, currently 15 dry runs and 5
  saves per minute. Exceeding one returns `429` with `Retry-After`.
- Approval token: one use, one caller, five minutes.

Validation errors are returned together with JSON Pointer `path` (relative to `recipe`; `/isPublic`
points to the top-level field), stable `code`, and readable `message` fields. An invalid recipe on
save returns `400 validation_failed` and saves nothing. That tool error has only the first five
messages, without paths, so run a dry run to see every path instead of retrying the save. Other save refusals return `400 validation_failed` with an
empty or missing `errors` list, or `403`.
