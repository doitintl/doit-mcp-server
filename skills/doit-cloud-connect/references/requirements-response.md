# Read the requirements response

Read this when deciding what to take from a `get_cloud_connect_requirements` response, or when a customer wants to pin or upgrade the permissions DoiT is granted.

## Rendered access and artifacts

A response with selected `featureIds` describes the required access twice: as rendered policies, permissions or roles at the top level, and as deployable artifacts.

| Provider | Top-level rendered access |
|---|---|
| AWS | `trustPolicyDocument` (primary role trust), `inlinePolicies`, `managedPolicyArns`, `policies`, `auxiliaryRoles`, `oidcProviders` |
| Google Cloud | `permissions` (deduplicated union for the selected features, including setup permissions), `additionalScopes` (prerequisites at a secondary scope) |
| Azure | `roles` (`name`, `roleDefinitionId`) to assign at the management group |

Read the top-level fields when the task is about the access itself:

- Answering what access DoiT needs, or supporting a security review before anything is deployed.
- Comparing an existing role, service account or role assignments with current requirements during a repair or after `required_permission_missing`.
- Writing or updating the customer's own source (Terraform resources, CDK, Pulumi, Bicep, a reviewed script) without unpacking a template first.
- Comparing two policy versions before an upgrade.

Use an artifact when the returned implementation, or an adaptation of it, is what gets deployed. Only the artifact carries deployment parameters, its version or digest, the registration behavior (provider resource, callback or none), `requirementsSatisfied` and findings. The top-level fields say nothing about readiness and register nothing. Both describe the same snapshot: if an adapted deployment grants something different from the rendered access, surface the difference before applying.

A discovery call without `featureIds` returns these fields empty (`trustPolicyDocument` is `null`). Select features first.

AWS details:

- Documents are compact JSON strings. Parse them; do not retype or reformat them by hand.
- `policies` are customer-managed policies split to fit AWS's managed-policy size limit. Each `name` is a suffix for `<roleName>-<name>`; keep the split and attach all of them. `inlinePolicies` names are the literal inline policy names.
- Each `auxiliaryRoles` entry is a separate role with its own `trustPolicyDocument`, `managedPolicyArns` and `inlinePolicies`. `maxSessionDuration`, when present, is an ISO 8601 duration; convert it to seconds for IAM.
- `trustPolicyDocument` is expected to agree with `identity.trustedPrincipals` and `identity.externalId`. A mismatch blocks deployment until explained.

The rendered access follows the request's `featureIds` and `featureInputs`. For example, the AWS `real-time-data` policy is rendered only when `featureInputs.realTimeData` names the bucket, so resolve requirements with the same typed inputs the registration or update will send. `dry_run_cloud_connection_change` previews the DoiT-side record and available live checks for those inputs; it does not render policies. Use requirements for the access preview and the dry run for the registration preview.

## `policyVersion` and `catalogVersion`

| Field | What it is | Where it goes |
|---|---|---|
| `policyVersion` | Date (`YYYY-MM-DD`) of the immutable permission snapshot the access was rendered from. The same pin always renders the same policies, permissions and roles for the same request. | Optional input to `get_cloud_connect_requirements` only. |
| `catalogVersion` | Opaque token for the current setup contract, used for optimistic concurrency. It changes whenever the contract changes. | `register_cloud_connection`, `update_cloud_connection` and their dry runs. |

They are not interchangeable: never send a date as `catalogVersion` or a token as `policyVersion`.

Omit `policyVersion` by default. A new setup, a feature expansion and a repair should all resolve the latest snapshot. Record the returned `policyVersion` alongside the deployment so the customer can tell later which snapshot they applied.

Pass `policyVersion` when:

- The customer's source pins a snapshot (for example a Terraform variable) and wants plans without unrelated IAM changes. Re-resolve with that pin when resuming or re-reviewing the same deployment.
- Preparing an upgrade. Resolve once with the deployed pin and once without, compare the top-level rendered access, show the customer the added and removed access, deploy the reviewed change through the owning workflow, then store the new `policyVersion`.

A pin controls what is rendered, not what DoiT checks. Writes and verification evaluate against the current contract, so a deployment held at an older snapshot can report missing permissions for newer requirements. For the same reason, take `catalogVersion` for a register or update from a response resolved without a pin; one resolved under an older pin can be rejected as `onboarding.catalog_version_stale`.

An unpublished date returns `422 validation_failed` with a `details` entry for field `policyVersion` (issue `unknown_policy_version`) listing `supportedVersions`. Choose one of those versions or omit the pin; do not guess dates. A value that is not `YYYY-MM-DD` is rejected before the request is sent.
