---
name: doit-composer-authoring
description: Write, dry-run, fix and save DoiT Composer recipes that find cloud resources matching a set of conditions, such as unencrypted volumes, idle instances or missing settings. Covers resource classes, property, relation and metric conditions, validation errors and approval.
license: MIT
metadata:
  doit/skill-version: "1"
  doit/api-contract: "insights/v2"
---

# DoiT Composer recipe authoring

A Composer recipe describes cloud resources to look for. Each scan reports the matching resources
as results. A dry run needs any Cloud Insights permission. A save needs the Cloud Insights Manager
permission and a token that belongs to a user. Both need Composer in the customer's plan.

## Workflow

1. **Find the resource classes.** Call `list_composer_resource_classes`, with `provider` when it
   is known, and read more pages until the class is found. While a response has a `pageToken` or
   `nextPageToken`, call again with that value as the `pageToken` argument.
2. **Read each class.** Call `get_composer_resource_class_schema` for every class in the recipe.
   Keep the default `compact` view; `full` is much larger. A large class, such as `awsS3Bucket`,
   comes in parts: read every part the same way, until a response has no token.
3. **Write the recipe.** Copy each `key` exactly as returned. Do not guess keys, operators or
   aggregations.
4. **Dry run.** Call `create_composer_recipe` with `dryRun: true`. It saves nothing and runs
   without approval.
5. **Fix and repeat.** Each error has a `path` to the field and a `message`. Change those fields
   and dry run again until `valid` is `true`.
6. **Show the recipe to the user.** State in plain words what it matches, its severity and
   `isPublic`, and repeat every warning from the dry run.
7. **Save only when the user asks.** Call `create_composer_recipe` with the same recipe and no
   `dryRun`. It saves nothing yet and returns an approval request with a summary.
8. **Show the summary and wait.** Tell the user what will be saved, whether it is public and in
   which account, then ask. "Save it" came before the summary, so it is not the approval. Call
   `confirm_action` only after the user says yes. A saved recipe runs on the next scan.

A valid dry run shows that the recipe is well formed. It does not show how many resources match.

## Recipe shape

- `title`, `query` and at least one `pillar` (`Cost`, `Operations`, `Performance`, `Security`) are
  needed. `severity` is `critical`, `high`, `medium` (the default) or `low`.
- `query` holds 1 to 20 nodes. Each node's `id` equals its key in `query`.
- `issuedResource` is the key of the node whose resources become the results. It defaults to the
  first node.
- With more than one node, connect every node through `relations` or `comparisons`.
- `isPublic` sits next to `recipe`, not inside it. Leave it out unless the user asks to publish.

### Filter groups

Every node needs `filtersGroups` with an integer `id` and an `operator` of `and` or `or`. Each
property filter names its group in `group`. For nested logic, add `childrenGroups`: a list of
groups of the same shape, each with its own `id`.

### Conditions

`conditions` is a list of lists. The outer list means OR and each inner list means AND.

| Property type | Condition |
|---|---|
| `string` | `{"negate": false, "operator": "=", "value": "running"}`; the operator can also be `RegEx` |
| `number` | `{"negate": false, "operator": ">=", "value": 100}`; the operator is `=`, `>=` or `<=` |
| `boolean` | `{"value": false}` |
| `datetime`, `timestamp` | `{"negate": true, "relation": "last", "value": 30, "unit": "day"}`; no operator |
| Any type | `{"isNull": true}` for resources where the property has no value |

A metric filter goes under `properties` with the metric's `key`. It also needs `timespan`,
`aggregation` and `pointsAggregation`, with values from the class schema.

### Relations

Under `relations`, use the relation's `key`, then the target node's key, then
`{"negate": false}`. The target node's class must be in the relation's `targetResourceClasses`.

## Examples

These are complete `create_composer_recipe` arguments. Confirm the keys with
`get_composer_resource_class_schema` before reusing them.

### Property conditions: running EC2 instances that still allow IMDSv1

```json
{
  "dryRun": true,
  "recipe": {
    "title": "Running EC2 instances that still allow IMDSv1",
    "description": "Running instances whose metadata service accepts requests without a session token.",
    "severity": "high",
    "pillar": [
      "Security"
    ],
    "remediationSteps": "Set the instance metadata option HttpTokens to required.",
    "referenceUrl": "https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-service.html",
    "issuedResource": "instance",
    "query": {
      "instance": {
        "id": "instance",
        "title": "EC2 instance",
        "resourceClass": "awsEC2Instance",
        "filtersGroups": {
          "id": 0,
          "operator": "and"
        },
        "properties": {
          "EC2-describeInstances.Reservations[item].Instances[item]/State.Name": {
            "group": 0,
            "conditions": [
              [
                {
                  "negate": false,
                  "operator": "=",
                  "value": "running"
                }
              ]
            ]
          },
          "EC2-describeInstances.Reservations[item].Instances[item]/MetadataOptions.HttpTokens": {
            "group": 0,
            "conditions": [
              [
                {
                  "negate": false,
                  "operator": "=",
                  "value": "optional"
                }
              ]
            ]
          }
        }
      }
    }
  }
}
```

### Relation: EC2 instances with an unencrypted EBS volume

```json
{
  "dryRun": true,
  "recipe": {
    "title": "EC2 instances with an unencrypted EBS volume",
    "description": "Instances that have at least one attached EBS volume without encryption.",
    "severity": "high",
    "pillar": [
      "Security"
    ],
    "issuedResource": "instance",
    "query": {
      "instance": {
        "id": "instance",
        "title": "EC2 instance",
        "resourceClass": "awsEC2Instance",
        "filtersGroups": {
          "id": 0,
          "operator": "and"
        },
        "relations": {
          "EC2-describeInstances.Reservations[item].Instances[item]~EC2-describeInstances.Reservations[item].Instances[item]-EC2-describeVolumes.Volumes[item].Attachments[item]": {
            "volume": {
              "negate": false
            }
          }
        }
      },
      "volume": {
        "id": "volume",
        "title": "Unencrypted EBS volume",
        "resourceClass": "awsEBSVolume",
        "filtersGroups": {
          "id": 0,
          "operator": "and"
        },
        "properties": {
          "EC2-describeVolumes.Volumes[item]/Encrypted": {
            "group": 0,
            "conditions": [
              [
                {
                  "value": false
                }
              ]
            ]
          }
        }
      }
    }
  }
}
```

### Metric: EC2 instances with low CPU for two weeks

```json
{
  "dryRun": true,
  "recipe": {
    "title": "EC2 instances with low CPU for two weeks",
    "description": "Running instances whose average CPU stayed at or below 5% over the last 14 days.",
    "severity": "medium",
    "pillar": [
      "Cost"
    ],
    "issuedResource": "instance",
    "query": {
      "instance": {
        "id": "instance",
        "title": "EC2 instance",
        "resourceClass": "awsEC2Instance",
        "filtersGroups": {
          "id": 0,
          "operator": "and"
        },
        "properties": {
          "EC2-describeInstances.Reservations[item].Instances[item]/State.Name": {
            "group": 0,
            "conditions": [
              [
                {
                  "negate": false,
                  "operator": "=",
                  "value": "running"
                }
              ]
            ]
          },
          "EC2-describeInstances.Reservations[item].Instances[item]/InstanceId~metric~AWS/EC2.CPUUtilization": {
            "group": 0,
            "timespan": {
              "relation": "last",
              "value": 14,
              "unit": "day"
            },
            "aggregation": "Average",
            "pointsAggregation": "Avg",
            "conditions": [
              [
                {
                  "negate": false,
                  "operator": "<=",
                  "value": 5
                }
              ]
            ]
          }
        }
      }
    }
  }
}
```

## Limits

- **Not supported:** resources without a relation (`negate: true` on a relation) and `groupBy`.
- **Tags, costs, events and vulnerabilities** are not in the class schema. Do not guess their
  keys. Suggest building those recipes in the DoiT Console.
- **One provider per recipe.** A recipe that mixes providers can be saved, but scans skip it. The
  dry run warns about it.
- **Regular expressions** can be refused when they could run too slowly, such as `(a+)+`. Use a
  simpler pattern.
- **Size:** 64 KiB per request.
- **No updates or deletes.** The tools can only create. Change or delete a recipe in the Console.

## When a save fails

- **409:** the same recipe was saved in the last 5 minutes, so it already exists. Do not save it
  again. Changing only `isPublic` gives the same answer.
- **502, or no clear answer:** the recipe may have been saved. Ask the user to check the Console
  before saving again. `list_composer_recipes` shows a recipe only after it has results.
- **503:** nothing was saved. Try again later.
- **429:** too many calls in a short time. Wait, then try again.
- **403:** the user lacks the permission or the plan, or the token belongs to a service account.
