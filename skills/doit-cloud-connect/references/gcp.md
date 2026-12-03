# Google Cloud Cloud Connect

Use `provider: gcp` and choose the scope. For a new setup or feature expansion, settle open choices through the [onboarding interview](onboarding-interview.md).

| Scope | Identifiers | Use |
|---|---|---|
| `gcp_organization` | `organizationId` | Organization features and inherited project access. |
| `gcp_project` | `projectId` | Project features, including projects without an organization. |
| `gcp_dataset` | `projectId`, `datasetId` | One BigQuery dataset plus returned project prerequisites. |

Use a dedicated service account per customer and scope — each GCP service account (`uniqueId`)
can be registered to at most one GCP connection. Organization access does not replace
project-specific setup. Legacy connections with several organization bindings reject writes
with `409 connection_ambiguous` until reconciled.

For organization setup, first find a suitable existing project to host the service account.
If none is suitable, ask the customer whether they want to create one and wait for their
approval before creating it.
Organization IAM setup does not require a new billing account. The operator needs
`iam.roles.get` and `iam.roles.create` on the organization, plus access to read
and update its IAM policy. Organization Admin alone does not include custom-role management;
an authorized administrator can grant Organization Role Administrator for that work. The host
project also needs service-account management and API-enablement access. The artifact plan reads
current state and previews changes; it does not prove these write permissions. Do not grant
broader access automatically.

Domain-restricted sharing can reject the returned DoiT Token Creator principal, especially in
a new organization. If `iam.allowedPolicyMemberDomains` or `iam.managed.allowedPolicyMembers`
blocks that binding, stop before registration and involve the policy owner. Preserve the
organization restriction. Any authorized exception must cover only the necessary host project
and returned principal; do not disable organization-wide sharing restrictions or allow an entire
external domain automatically. See [Google's domain-restricted sharing guidance](https://docs.cloud.google.com/organization-policy/restrict-domains).

1. List with `provider: gcp` and the complete scope. Request fresh requirements for the desired
   features. Supply the host `identityInputs.projectId` for an organization scope and a dataset
   `serviceAccountId` when requested; respect entitlement and input findings. The top-level
   `permissions` and `additionalScopes` list the access for the selection; see
   [Read the requirements response](requirements-response.md), including `policyVersion` pinning.
2. Read the shell artifact's content, digest, parameters and changes. Run its read-only plan.
   Apply authorized changes through the existing IaC owner, or the returned script when appropriate.
   Preserve unrelated grants and conditions. The current setup binds the live service-account
   description to this customer; new registrations verify that marker. If an existing role lacks
   permissions, choose an unused `identityInputs.roleId` or involve its owner; the script never
   extends existing roles. Dataset setup also requires `bq`.
3. Preview and register with `provider: "gcp"`, `scopeKind`, the target scope IDs, descriptor `serviceAccount`
   fields `email`, `uniqueId`, `projectId`, and optional `roleId` copied from the artifact.
   The setup script grants access but does not register. Never create or submit a private key.
   Include the chosen `featureIds` and returned `featureInputs`. `bigqueryFinops` (`location`,
   default `US` on create) is only valid for `gcp_organization` (422 on project/dataset).
4. Inspect follow-ups and verification. After IAM changes, allow propagation and recheck the
   existing binding before repeating or broadening grants. Authentication checks identity;
   effective IAM checks are scope-specific. Dataset table samples can yield `partial` or `not_checked`; neither is a pass.
   IAM results do not prove service-perimeter access, feature readiness or data arrival.
5. Update with the current strong ETag and complete desired feature selection. Reconcile failed
   follow-ups through an update. On `PATCH` for a legacy `gcp_organization` connection with
   `bigquery-finops` and no recorded `projectLocation`, omitting `location` leaves it unset
   without defaulting to `US`. Reuse an idempotency key only for an identical retry; re-read after
   a stale ETag or uncertain result.
6. Preview disconnect with `cleanupScope: doit_only`. Registration and owned DoiT metadata are
   removed; service accounts, IAM, datasets, sinks and pipelines remain. Remove customer resources
   separately through their owner only when authorized.

Billing signup, exports and organization creation are separate workflows.
