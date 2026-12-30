# Changelog

## v7.2.1 (2026-12-30)

**Full diff:** [`v7.2.0...v7.2.1`](../../compare/v7.2.0...v7.2.1)

### Bug Fixes

- fix(generated): send body fields that share a name with a parameter (`be56307`)

### Other Changes

- test: allow new API spec wording so the snapshot refresh passes (`60bfdef`)
## v7.2.0 (2026-12-30)

**Full diff:** [`v7.1.0...v7.2.0`](../../compare/v7.1.0...v7.2.0)

### Features

- feat(composer): add tools to snooze and unsnooze recipe results (`234d5dc`)

### Bug Fixes

- fix(composer): correct the retry advice on the snooze tools (`e584f72`)
## v7.1.0 (2026-12-29)

**Full diff:** [`v7.0.0...v7.1.0`](../../compare/v7.0.0...v7.1.0)

### Features

- feat(composer): add recipe authoring tools and guide (`8780153`)

### Bug Fixes

- fix(composer): say a failed dry run can be retried (`41be466`)
- fix(paging): restart when the data version changes between parts (`2ea183b`)
- fix(composer): keep the recipe node order in the approval (`9197250`)
- fix(composer): report an oversized dry run as a size error (`a719980`)
- fix(approval): stop naming the API key's home customer (`24dc75b`)
- fix(approval): name the API key's own customer in the summary (`41e6406`)
- fix(approval): say an earlier request is not approval (`2794375`)
- fix(composer): return large resource classes in parts (`13b3320`)
- fix(composer): say when marking a recipe public has no effect (`ab6e082`)
- fix(composer): say in the approval that a recipe is saved or public (`2ed4f5e`)

### Other Changes

- docs(composer): name both page token fields in the guide (`db2335c`)
- test(composer): require approval on the recipe save tool (`e799464`)
## v7.0.0 (2026-12-29)

**Full diff:** [`v6.6.0...v7.0.0`](../../compare/v6.6.0...v7.0.0)

### Breaking Changes

- `create_budget` and `update_budget` no longer accept `scope`; a call that sends it is rejected and nothing is changed. Use `scopes: [{ id: "attribution", type: "attribution", values: [<allocation IDs>] }]` instead.
- `create_budget` now requires `scopes`.
- `maxResults` is now a number, not a string, on `list_commitments`, `list_cloudflows`, `list_cloudflow_connections` and `list_cloudflow_templates`.
- `/core` no longer exports the tool objects and `*ArgumentsSchema` schemas (22 exports) of 11 tools that are now generated from the OpenAPI spec: `get_report_config`, `list_commitments`, `get_commitment`, `list_cloudflows`, `list_cloudflow_connections`, `get_cloudflow_connection`, `list_cloudflow_templates`, `get_cloudflow_template`, `create_datahub_dataset`, `get_aws_account` and `get_cloud_connect_supported_features`. The tools keep their names; `/core` consumers get them from `generateTools` instead.

### Features

- feat(tools): show OpenAPI parameter descriptions on generated tool inputs (`2cd5575`)
- feat(tools): filter list_tickets and return validate_user permissions (`14fdb2d`)
- feat(alerts): accept ignoreValuesRange and scope matching options (`07fd7ba`)
- feat(budgets)!: accept growth, rollover and data source; drop removed scope (`d69fbd3`)
- feat(reports): accept count, limit and forecast fields on report tools (`03ae833`)
- feat: refresh generated OpenAPI spec snapshot (`a53fd1e`)

### Bug Fixes

- fix(ci): put --update after the test paths in the spec refresh (`04f5e65`)
- fix(budgets): reject removed scope in the schema and allow seasonal budgets (`ab6846f`)

### Chores

- chore(deps): bump hono from 4.13.18 to 4.13.27 in /test/integration (`1036b65`)
- chore(deps): bump vite from 8.3.5 to 8.4.5 (`6dce371`)
- chore(deps): bump semver from 5.7.2 to 5.7.3 (`9910f61`)

### Other Changes

- test: drop create_datahub_dataset from the schema drift baseline (`b7f06c4`)
- refactor(tools)!: serve 11 tools from the generated OpenAPI flow (`79f452d`)
- test: fail on spec fields hand-written tools do not accept (`1cf0bf0`)
- test: read allOf schemas and merge union variants in the tool surface walker (`08978fe`)
- test: snapshot every tool and argument agents can call (`a5c5e51`)
## v6.6.0 (2026-12-17)

**Full diff:** [`v6.5.0...v6.6.0`](../../compare/v6.5.0...v6.6.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`2f35879`)

### Chores

- chore(deps): bump semver from 7.8.5 to 7.8.6 in /test/integration (`3b06808`)
- chore(deps): bump vite from 8.3.5 to 8.4.4 in /test/integration (`6c0ec18`)
## v6.5.0 (2026-12-17)

**Full diff:** [`v6.4.0...v6.5.0`](../../compare/v6.4.0...v6.5.0)

### Features

- feat(generated): add the dashboards v2 operations to the v2 snapshot (`b9c46e0`)
## v6.4.0 (2026-12-15)

**Full diff:** [`v6.3.0...v6.4.0`](../../compare/v6.3.0...v6.4.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (#447) (`68c21b7`)
- feat(skills): add doit-datahub-onboarding skill and DataHub v2 warehouse tools (#445) (`b2f3104`)

### Other Changes

- test: unblock the daily OpenAPI snapshot refresh (`2bf1999`)
## v6.3.0 (2026-12-10)

**Full diff:** [`v6.2.0...v6.3.0`](../../compare/v6.2.0...v6.3.0)

### Features

- feat(cloud-connect): send catalogVersion via If-Catalog-Version header (`5370b7c`)
- feat(cloud-connect): support policyVersion pinning and rendered access summaries (`fddf10b`)

### Chores

- chore(deps): bump cross-spawn from 7.0.6 to 7.1.2 in /test/integration (`771a630`)

### Other Changes

- refactor(cloud-connect): slim policyVersion PR to input forwarding (`8361a66`)
## v6.2.0 (2026-12-04)

**Full diff:** [`v6.1.0...v6.2.0`](../../compare/v6.1.0...v6.2.0)

### Features

- feat(cloud-connect): use typed featureInputs and create dry-run resource previews (`8f941ba`)

### Bug Fixes

- fix(cloud-connect): reject unsupported domain-scoped GCP identifiers (`8987c85`)
- fix(cloud-connect): support domain-scoped GCP IDs and clarify docs (`c65e0a1`)
- fix(skills): remove temporary azure root elevation after cloud connect setup (`f7551ac`)

### Chores

- chore(deps): bump cross-spawn from 6.0.6 to 6.0.10 (`a8915f6`)

### Other Changes

- docs(cloud-connect): align AWS dry-run docs with baselineChecks status (`7bca571`)
## v6.1.0 (2026-12-02)

**Full diff:** [`v6.0.0...v6.1.0`](../../compare/v6.0.0...v6.1.0)

### Features

- feat: send a doit-mcp-server User-Agent header (`bc90afe`)
- feat(reports): add excludePartialIntervals to report config tools (`ce42f67`)

### Bug Fixes

- fix: merge caller headers case-insensitively over request defaults (`a2abeb1`)
- fix(reports): match the snapshot's excludePartialIntervals description to the API spec (`faf8038`)

### Other Changes

- docs(reports): describe each no-complete-interval outcome for excludePartialIntervals (`26fb9d0`)
- docs(reports): drop the legacy time intervals from excludePartialIntervals (`418134c`)
## v6.0.0 (2026-11-24)

**Full diff:** [`v5.1.0...v6.0.0`](../../compare/v5.1.0...v6.0.0)

### Features

- feat(cloud-connect)!: address v2 cutover review findings (`d9d4b0a`)
- feat(cloud-connect): route Cloud Connect tools to per-provider onboarding v2 endpoints (`13bd9d9`)

### Bug Fixes

- fix(security): harden destructive approvals, path validation, and tenant routing (#424) (`286e6ec`)

### Other Changes

- docs: clarify public-repo rules against internal references in AGENTS.md (`d04d808`)
## v5.1.0 (2026-11-18)

**Full diff:** [`v5.0.1...v5.1.0`](../../compare/v5.0.1...v5.1.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`21b618f`)

### Other Changes

- docs(cloud-connect): do not restrict where the agent may look for IaC (`963621e`)
- docs(cloud-connect): phrase plan confirmation positively (`fde2b6a`)
- docs(cloud-connect): limit IaC search to the working directory and user-named locations (`9077cab`)
- docs(cloud-connect): clarify discovery of existing IaC and ownership (`108e2f6`)
- docs(cloud-connect): require text-based plan confirmation (`389de32`)
- docs(cloud-connect): formalize search for existing IaC and deployment ownership (`d875e1d`)
## v5.0.1 (2026-11-16)

**Full diff:** [`v5.0.0...v5.0.1`](../../compare/v5.0.0...v5.0.1)

### Bug Fixes

- fix(alerts): accept the empty workspace discovery returns for shared channels (`085ed79`)
- fix(alerts): accept Slack channel recipients on create and update (`eba7af6`)
## v5.0.0 (2026-11-16)

**Full diff:** [`v4.0.0...v5.0.0`](../../compare/v4.0.0...v5.0.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`72ec38c`)

### Bug Fixes

- fix(paging)!: require an explicit continuation scope (`37c41f8`)
- fix(paging)!: refuse continuation tokens of the previous format (`6634910`)
- fix(paging): bind continuation tokens to a scope and an expiry (`09799ff`)

### Chores

- chore(deps): bump hono from 4.13.12 to 4.13.18 in /test/integration (`a959146`)
- chore(deps): bump @hono/node-server in /test/integration (`f41db25`)
## v4.0.0 (2026-11-12)

**Full diff:** [`v3.1.0...v4.0.0`](../../compare/v3.1.0...v4.0.0)

### Features

- feat(plugin): make the doit plugin events-only (`4c295b3`)

### Bug Fixes

- fix(support)!: align inquiry workflows with bounded catalogs (`61c971a`)
- fix(prompts): resolve platform before looking up inquiry products (`2ee3982`)

### Chores

- chore(plugin): point the plugin's support link at support.doit.com (`f9730d7`)

### Other Changes

- test(prompts): align server assertions with bounded search pages (`a87efbd`)
- refactor(tools): right-size list defaults to prevent mcp response limits (`d7b25ae`)
## v3.1.0 (2026-11-12)

**Full diff:** [`v3.0.0...v3.1.0`](../../compare/v3.0.0...v3.1.0)

### Features

- feat(channel): add channel-only mode that serves events and no tools (`74ace40`)
## v3.0.0 (2026-11-12)

**Full diff:** [`v2.16.0...v3.0.0`](../../compare/v2.16.0...v3.0.0)

### Features

- feat: package the channel as a Claude Code plugin and marketplace (`01fd50e`)
- feat: add opt-in Claude Code channel mode to the stdio server (`4c89cbd`)
- feat(paging): implement server-side result splitting for large tool outputs (`4a8bf52`)
- feat(approval): enforce strict two-step confirmation for delete tools (`5c0200b`)

### Bug Fixes

- fix(paging): address review findings on cursors, anchors and stray tokens (`3d05fb9`)
- fix(paging): keep continuation positions absolute and never split results that fit (`6601e51`)
- fix(paging): keep upstream cursors out of split result parts (`c8125ca`)

### Other Changes

- refactor(paging): make result paging an explicit per-tool opt-in (`359746e`)
- docs(paging): trim comments to the non-obvious ones (`82e6b7a`)
- docs(approval): describe core consumers generically in comments (`0822d73`)
- docs(approval)!: note the approvalToken argument of confirm_action (`56860f2`)
- refactor(approval): rename token to approvalToken in confirm_action (`6651373`)
## v2.16.0 (2026-11-11)

**Full diff:** [`v2.15.0...v2.16.0`](../../compare/v2.15.0...v2.16.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`fbc0912`)
- feat: refresh generated OpenAPI spec snapshot (`6d37de9`)
- feat: refresh generated OpenAPI spec snapshot (`e54471d`)
## v2.15.0 (2026-11-05)

**Full diff:** [`v2.14.0...v2.15.0`](../../compare/v2.14.0...v2.15.0)

### Features

- feat: support config.displaySettings on report tools (`0b85d42`)
- feat: support folderId on create_report and update_report (`f59ccb0`)

### Other Changes

- test: name mismatched displaySettings in live report contract failures (`1227476`)
- test: add --skip-data-checks to live report contracts for accounts without billing rows (`a45d494`)
- test: pass DOIT_API_BASE through to the live report contract server (`45c1522`)
- test: cover folderId and displaySettings in live report contracts (`41cdac5`)
## v2.14.0 (2026-11-05)

**Full diff:** [`v2.13.0...v2.14.0`](../../compare/v2.13.0...v2.14.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`c30dba7`)
## v2.13.0 (2026-11-04)

**Full diff:** [`v2.12.1...v2.13.0`](../../compare/v2.12.1...v2.13.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`85ad27b`)

### Bug Fixes

- fix(cloud-connect): improve azure identifier validation error messages (`1f96c19`)

### Other Changes

- docs(cloud-connect): refine onboarding interview and discovery flow (`249707f`)
- docs(cloud-connect): update onboarding interview for browser and tool support (`a20ef7c`)
- docs(cloud-connect): update onboarding interview for azure management groups (`a6e1d64`)
- docs(cloud-connect): add onboarding interview guidance (`9ee8933`)
- docs(cloudflow): remove stale guidance files (`db1c10e`)
## v2.12.1 (2026-11-03)

**Full diff:** [`v2.12.0...v2.12.1`](../../compare/v2.12.0...v2.12.1)

### Other Changes

- docs(aws): add guide for removing unused feature permissions (`d60664d`)
## v2.12.0 (2026-11-03)

**Full diff:** [`v2.11.0...v2.12.0`](../../compare/v2.11.0...v2.12.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`f2555a0`)
- feat(cloud-connect): implement azure management group support (`1543110`)

### Bug Fixes

- fix(refresh-spec): allow only the x-doit-doc-anchors components extension (`77d78e9`)
- fix(refresh-spec): accept x- extension keys in components (`414672f`)

### Other Changes

- test(refresh-spec): drop the components extension test (`bbeb90d`)
## v2.11.0 (2026-11-02)

**Full diff:** [`v2.10.0...v2.11.0`](../../compare/v2.10.0...v2.11.0)

### Features

- feat(reports): accept the attribution data source in report tools (`f4a56c7`)
- feat(cloud-connect): refine gcp registration and dataset validation (`10038eb`)
- feat(cloud-connect): add support for google cloud platform (`dacfb23`)

### Bug Fixes

- fix(cloud-connect): enforce 12-digit aws account id validation (`7e643b0`)

### Chores

- chore(cloud-connect): remove stale node_modules symlink (`b1aae90`)

### Other Changes

- style(reports): format the data source list for biome (`7295ce3`)
- docs(cloud-connect): update preview and dry-run guidance (`bba39d4`)
- docs(cloud-connect): add external_id verification guidance for terraform (`ca4a271`)
- refactor(cloud-connect): standardize gcp id validation and update documentation (`824176c`)
- docs(cloud-connect): clarify gcp host project creation policy (`540676a`)
- docs(cloud-connect): clarify gcp organization host project requirements (`bf14311`)
- docs(cloud-connect): add gcp organization setup guidance and update skill version (`7c02fa2`)
- docs(cloud-connect): refine gcp reference documentation (`de175fe`)
## v2.10.0 (2026-10-29)

**Full diff:** [`v2.9.2...v2.10.0`](../../compare/v2.9.2...v2.10.0)

### Features

- feat(cloudflow): append skill guide URIs to tool descriptions for legacy clients (`8d37e45`)
- feat(cloudflow): migrate authoring guidance to on-demand skill (`64eb1c4`)

### Other Changes

- refactor(cloudflow): remove legacy skill instructions from server initialization (`3d08a82`)
## v2.9.2 (2026-10-29)

**Full diff:** [`v2.9.1...v2.9.2`](../../compare/v2.9.1...v2.9.2)

### Other Changes

- docs(cloudflow): update delivery status and worker adoption details (`050d03c`)
## v2.9.1 (2026-10-28)

**Full diff:** [`v2.9.0...v2.9.1`](../../compare/v2.9.0...v2.9.1)

### Chores

- chore(deps): bump qs from 6.16.0 to 6.17.0 in /test/integration (`ddf6e47`)
- chore(yarn): clean up configuration and dockerignore (`49398af`)

### Other Changes

- build(docker): optimize build context and secure sensitive files (`4ad78de`)
- docs(yarn): remove outdated global hardlinks configuration (`5c817c8`)
- build(deps): migrate to yarn 4 and enable corepack (`8ac5e84`)
## v2.9.0 (2026-10-27)

**Full diff:** [`v2.8.1...v2.9.0`](../../compare/v2.8.1...v2.9.0)

### Features

- feat(aws): update organization artifact to use file-based structure (`f08813f`)
- feat(aws): add support for organization root and OU requirements (`8dea395`)

### Other Changes

- test(aws): update organization artifact integration test for file-based structure (`c4f76f9`)
- docs(aws): clarify migration confirmation rules for cloud connect roles (`6bf0bea`)
- docs(aws): clarify guidance on preserving existing roles during onboarding (`ed5556d`)
- docs(aws): clarify guidance on preserving existing identity and controller (`9d0dd3d`)
- docs(aws): clarify role and controller preservation guidance (`9c6b5e4`)
## v2.8.1 (2026-10-26)

**Full diff:** [`v2.8.0...v2.8.1`](../../compare/v2.8.0...v2.8.1)

### Other Changes

- docs(aws): add guidance for organization root and OU rollouts (`6f05be4`)
## v2.8.0 (2026-10-26)

**Full diff:** [`v2.7.2...v2.8.0`](../../compare/v2.7.2...v2.8.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`cae5891`)

### Chores

- chore(deps): bump zod from 4.6.5 to 4.6.6 (`230e30d`)
- chore(deps): bump undici from 6.29.0 to 6.29.1 (`56ff649`)
- chore(deps): bump fast-uri from 3.1.7 to 3.1.9 in /test/integration (`7ac88d9`)
- chore(deps): bump vite from 8.2.2 to 8.3.5 in /test/integration (`b57de59`)
## v2.7.2 (2026-10-23)

**Full diff:** [`v2.7.1...v2.7.2`](../../compare/v2.7.1...v2.7.2)

### Bug Fixes

- fix(cloud-connect): ensure etag round-trip consistency with compressed responses (`ddf71d5`)
## v2.7.1 (2026-10-21)

**Full diff:** [`v2.7.0...v2.7.1`](../../compare/v2.7.0...v2.7.1)

### Chores

- chore(deps): bump vite from 8.3.2 to 8.3.5 (`35c032b`)
- chore(deps-dev): bump @modelcontextprotocol/sdk in /test/integration (`f841150`)
- chore(deps): bump @modelcontextprotocol/server from 2.2.0 to 2.3.0 (`3fb1dc6`)
- chore(deps-dev): bump @modelcontextprotocol/client in /test/integration (`c04df9b`)

### Other Changes

- test(skills): use unlinkSync for symlink cleanup in registry tests (`e64b922`)
## v2.7.0 (2026-10-20)

**Full diff:** [`v2.6.0...v2.7.0`](../../compare/v2.6.0...v2.7.0)

### Features

- feat(cloud-connect): refactor documentation and add provider-specific references (`6cd93d0`)
- feat: refresh generated OpenAPI spec snapshot (`9027ed9`)
- feat(cloud-connect): update catalog and documentation for mvp release (`0ce0cfb`)
- feat(cloud-connect): enforce validation schemas for cloud connect tools (`7587d05`)
- feat(cloud-connect): implement cloud connect mvp tools and workflow (`e22519b`)

### Other Changes

- docs(cloud-connect): clarify manual registration and deployment workflows (`6fc206a`)
- test(cloud-connect): fix formatting in skill delivery test (`4606543`)
- refactor(cloud-connect): remove deprecated assets snippet from documentation (`1b59e63`)
- docs(cloud-connect): remove delivery guide and update skills reference (`d746f9f`)
- refactor(cloud-connect): remove deprecated azure and gcp reference docs (`308b1c5`)
- docs(cloud-connect): clarify cloudformation update and verification behavior (`1e2d9f0`)
- docs(cloud-connect): document cloudformation member template behavior (`2753146`)
- docs(cloud-connect): clarify diagnostic event provenance and pagination (`03eae00`)
- docs(cloud-connect): update aws and gcp reference documentation (`ec701ed`)
## v2.6.0 (2026-10-19)

**Full diff:** [`v2.5.0...v2.6.0`](../../compare/v2.5.0...v2.6.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`96ac24a`)
- feat: refresh generated OpenAPI spec snapshot (`7daf93d`)
- feat(mcp): improve mime type detection and validate frontmatter values (`ad89d90`)
- feat(mcp): filter skill files via git and validate utf-8 (`8e7e427`)
- feat: refresh generated OpenAPI spec snapshot (`5aa43c1`)
- feat(mcp): export confirm action tool and schema (`8ca5fa7`)
- feat(mcp): implement skills extension support (`b900c57`)

### Other Changes

- refactor(mcp): move skill registration logic to separate module (`129ff59`)
- refactor(mcp): move frontmatter parsing to build-time (`f50f3ed`)
- test(mcp): update package exports expectation to remove skills directory (`5df2452`)
- build(mcp): remove skills directory from package files (`5e5b239`)
- build(docker): install git during build to support skill file filtering (`e2bdbbf`)
- docs(mcp): simplify skills extension documentation (`2e14224`)
## v2.5.0 (2026-10-13)

**Full diff:** [`v2.4.0...v2.5.0`](../../compare/v2.4.0...v2.5.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`262a000`)
- feat: refresh generated OpenAPI spec snapshot (`fef9257`)

### Chores

- chore(deps): bump source-map-js from 1.2.1 to 1.2.2 (`0f2ac98`)
## v2.4.0 (2026-10-09)

**Full diff:** [`v2.3.0...v2.4.0`](../../compare/v2.3.0...v2.4.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`b46b1be`)
- feat: refresh generated OpenAPI spec snapshot (`39a3425`)
## v2.3.0 (2026-10-07)

**Full diff:** [`v2.2.0...v2.3.0`](../../compare/v2.2.0...v2.3.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`733da64`)
- feat(tool): support explicit read-only semantics for POST lookups (`6d740a9`)
- feat: refresh generated OpenAPI spec snapshot (`a2ad820`)
- feat(tools): add support for account contracts and refine tool documentation (`43d19e0`)
- feat(reports): add name filter support to list reports tool (`dd11381`)
- feat(tool): implement response size limits and metrics (`ae48761`)
- feat(auth): restrict employee-only tools to authorized users (`f8cfa19`)

### Bug Fixes

- fix(tools): update diagram tool annotations for datahub contracts (`fa629af`)
- fix(reports): enforce report update contracts and improve dimension mapping (`ac704f9`)
- fix(tools): ensure budgets array is always returned in list response (`a275c8f`)
- fix(tools): allow updating allocation rules without requiring a name (`fff62ff`)
- fix(utils): allow read-only POST requests to provide safe retry advice (`34c14d4`)
- fix(tools): enforce access control and layer limits for diagram components (`d1847b7`)
- fix(cloudflow): enforce owner constraints and clarify retry guidance (`44b64d3`)
- fix(tools): align ticket creation product parameter to use display name (`dbf4862`)
- fix(tools): update cloud diagram and datahub tool schemas and logic (`456507a`)
- fix(tools): improve alert validation and insight category filtering (`1d3ae28`)
- fix(tools): ensure customer context is preserved across resource lookups (`ee3ebd4`)
- fix(tools): clarify report query contracts and tool documentation (`606ee43`)
- fix(tools): enforce strict resource contract validation and documentation (`23b3e47`)
- fix(tools): clarify filter logic, pagination, and tool descriptions (`76d2ac0`)
- fix(tools): clarify filter logic and key usage constraints (`b7e3c59`)
- fix(tools): inline report filter description to improve readability (`8e758e2`)
- fix(tools): clarify report filter syntax and key requirements (`91aac7b`)
- fix(tools): clarify component data parameter description (`a92f5f2`)
- fix(tools): update filter descriptions for budgets and reports (`98bf02e`)
- fix(tools): refine tool descriptions and add validation for tool references (`1eeb432`)
- fix(auth): prevent formatters from masking error status (`e49c31c`)
- fix(auth): enforce employee-only tool access via email domain (`a0f4afa`)
- fix(tools): expand behavioral check to input schemas and refine descriptions (`0db702a`)

### Chores

- chore(deps): bump proxy-addr from 2.0.7 to 2.0.8 in /test/integration (`8df0377`)
- chore(deps): bump source-map-js from 1.2.1 to 1.2.2 in /test/integration (`7ad0890`)

### Other Changes

- docs(cloudflow): remove obsolete validation documentation (`a326443`)
- docs(tools): remove obsolete diagram and datahub validation evidence (`6b0f2ea`)
- docs(tools): remove obsolete support and account validation report (`f09a280`)
- docs(tools): remove obsolete insights and alerts validation report (`7d57314`)
- docs(tools): update diagram and datahub validation evidence (`774f44b`)
- docs(tools): update insights and alerts validation evidence (`9c6bc3f`)
- docs(cloudflow): add pre-change comparison data to validation docs (`2d60a34`)
- docs(tools): update support and account tool validation documentation (`001af96`)
- docs(cloudflow): document live development API validation results (`30b213b`)
- docs(utils): remove obsolete api request error documentation (`2e81119`)
- refactor(cloudflow): update runtime guidance and tool API contracts (`02f6b98`)
- refactor(utils): improve api error handling and remediation guidance (`ef9e84e`)
- refactor(tools): align alerts and insights with API contracts (`c3775ae`)
- docs(tools): remove obsolete resource contract validation documentation (`a331e43`)
- refactor(tools): enforce strict allocation and permission contracts (`83d6ec3`)
- refactor(utils): propagate sanitized api errors instead of returning null (`0ac7d9b`)
- test(tools): simplify schema parity tests by removing redundant assertions (`e86dd62`)
- refactor(tools): derive tool input schemas from zod definitions (`d50f321`)
- test(tools): centralize and enforce behavioral text validation (`07f40a1`)
- test(auth): hide employee-only tools in integration tests (`d31575f`)
- refactor(auth): perform employee check locally via JWT claims (`88f21d0`)
- refactor(tools): remove behavioral instructions from tool descriptions (`d8d0f66`)
## Unreleased

- Tool responses are capped at 140,000 serialized characters. Oversized reads return
  actionable errors; completed writes return compact success receipts.
- Each dispatched tool call now emits one JSON response-size metrics event to stderr
  on stdio. Some clients display stderr in their logs or UI; stdout remains reserved
  for MCP protocol messages. Metrics contain no tool arguments or response bodies.

## v2.2.0 (2026-10-02)

**Full diff:** [`v2.1.1...v2.2.0`](../../compare/v2.1.1...v2.2.0)

### Features

- feat(stdio): serve 2025-era and 2026-07-28 clients via serveStdio (`4ba4f7b`)

## v2.1.1 (2026-10-01)

**Full diff:** [`v2.1.0...v2.1.1`](../../compare/v2.1.0...v2.1.1)

### Bug Fixes

- fix: harden generated path params against decoded-slash traversal (`a0d1322`)
- fix: escape spec-derived keys in refresh-spec error output (`520a8c6`)
- fix: reject external $refs when refreshing the OpenAPI snapshot (`2a3d97a`)
- fix: reject dot/empty path params in generated tools (`e4f281f`)

### Other Changes

- build: remove local npm publish script (`a2e5bc9`)
- ci(release-pr): scope app private key to a main-only environment (`ce19ca3`)
- docs: remove internal repo and issue references (`8187fcd`)
- docs: remove internal issue references (`9a5ed00`)
- ci(release): publish to npm from main only (`0c6d889`)
- ci(release): gate npm publish behind protected `npm` environment (`435fd94`)
## v2.1.0 (2026-10-01)

**Full diff:** [`v2.0.0...v2.1.0`](../../compare/v2.0.0...v2.1.0)

### Features

- feat(tools): update changeCustomer destructive hint (`6eac6d5`)
- feat(tools): add titles to all tools and enforce MCP hints (`46697ec`)

### Chores

- chore(deps-dev): bump integration test dev deps (`df0b984`)
- chore(deps-dev): bump biome, openapi-parser, typescript, vitest (`5baea7f`)
- chore(deps): bump qs from 6.15.0 to 6.16.0 in /test/integration (`363c664`)

### Other Changes

- test(tools): update list tools request handler mock (`c7f8a4e`)
## v2.0.0 (2026-10-01)

**Full diff:** [`v1.13.0...v2.0.0`](../../compare/v1.13.0...v2.0.0)

### Breaking Changes

- Node.js `>=20` is now required (was `>=18`) — the MCP SDK v2 packages set that floor.
- `/core` consumers must move to zod 4 — the exported `*ArgumentsSchema` objects are zod 4 and do not compose with zod 3 schemas.
- Tool `inputSchema` is now JSON Schema draft 2020-12 (was draft-07), and `.min()` constraints that apply after a `.trim()` transform are no longer advertised. Runtime validation is unchanged.
- The MCP wire protocol is **unchanged** (2025 era, up to `2025-11-25`) — this release swaps dependencies only.

### Features

- feat!: migrate from @modelcontextprotocol/sdk v1 to the v2 server package (`bca3541`) — v1 is superseded by the split packages; `@modelcontextprotocol/server` replaces it.

### Chores

- chore: migrate to zod 4 and drop Node 18 (`ea668e2`) — required by SDK v2, which does not support zod 3.
- Dropped `zod-to-json-schema` — zod-3 only with no v4 successor; replaced by zod 4's native `z.toJSONSchema`.

### Other Changes

- ci: name test jobs by role and run shared checks once (`341528b`)
- ci: run both test suites on Node 20 and 22 (`98e8329`)

## v1.13.0 (2026-10-01)

**Full diff:** [`v1.12.1...v1.13.0`](../../compare/v1.12.1...v1.13.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`5a60427`)

### Chores

- chore(deps): bump hono from 4.12.5 to 4.13.12 in /test/integration (`e9a83bf`)
- chore(deps): bump hono from 4.12.9 to 4.13.12 (`ab6fe25`)
- chore(deps): bump fast-uri from 3.1.7 to 3.1.8 (`bc97c96`)
## v1.12.1 (2026-09-30)

**Full diff:** [`v1.12.0...v1.12.1`](../../compare/v1.12.0...v1.12.1)

### Other Changes

- Revert "fix: stop sending legacy customerContext query param" (`54977d0`)
## v1.12.0 (2026-09-30)

**Full diff:** [`v1.11.0...v1.12.0`](../../compare/v1.11.0...v1.12.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`5cd5c59`)
- feat: refresh generated OpenAPI spec snapshot (`37aa00d`)

### Bug Fixes

- fix: stop sending legacy customerContext query param (`d1c6159`)
## v1.11.0 (2026-09-28)

**Full diff:** [`v1.10.0...v1.11.0`](../../compare/v1.10.0...v1.11.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`ec890fd`)
## v1.10.0 (2026-09-22)

**Full diff:** [`v1.9.0...v1.10.0`](../../compare/v1.9.0...v1.10.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`2bf771e`)
## v1.9.0 (2026-09-21)

**Full diff:** [`v1.8.0...v1.9.0`](../../compare/v1.8.0...v1.9.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`bd9288d`)
- feat: refresh generated OpenAPI spec snapshot (`7d875a8`)
## v1.8.0 (2026-09-15)

**Full diff:** [`v1.7.0...v1.8.0`](../../compare/v1.7.0...v1.8.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`8f4cf14`)
## v1.7.0 (2026-09-14)

**Full diff:** [`v1.6.0...v1.7.0`](../../compare/v1.6.0...v1.7.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`0c2f39c`)

### Chores

- chore: update runtime deps still capped by node 18 (`2f90209`)
## v1.6.0 (2026-09-11)

**Full diff:** [`v1.5.0...v1.6.0`](../../compare/v1.5.0...v1.6.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`56e0b76`)

### Chores

- chore: vitest from 3.2.7 -> 3.1.3 for node 18 (`d727d49`)
- chore: pre-commit ping tag hash (`02774dd`)
- chore(deps): bump dev dependencies to their Node 18 ceiling (`a6f06c4`)
## v1.5.0 (2026-09-10)

**Full diff:** [`v1.4.1...v1.5.0`](../../compare/v1.4.1...v1.5.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`05a4414`)

### Chores

- chore(deps): bump @hono/node-server in /test/integration (`a4fcf92`)
- chore(deps): bump nanoid from 3.3.11 to 3.3.18 (`8223710`)
- chore(deps): bump fast-uri from 3.1.0 to 3.1.7 in /test/integration (`0c34cd6`)
- chore(deps): bump qs from 6.15.0 to 6.16.0 (`8522bb7`)
- chore(deps): bump fast-uri from 3.1.0 to 3.1.7 (`cb39ee1`)
- chore(deps-dev): bump vitest from 3.2.4 to 4.1.11 in /test/integration (`32cb3b0`)
## v1.4.1 (2026-09-10)

**Full diff:** [`v1.4.0...v1.4.1`](../../compare/v1.4.0...v1.4.1)

### Chores

- chore: drop Cloudflare-era deps and npm remnants, enforce yarn (`58ce749`)
- chore(deps): bump js-yaml from 4.3.0 to 4.3.2 (`0cb281c`)
## v1.4.0 (2026-09-09)

**Full diff:** [`v1.3.0...v1.4.0`](../../compare/v1.3.0...v1.4.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`60b6166`)
## v1.3.0 (2026-09-08)

**Full diff:** [`v1.2.0...v1.3.0`](../../compare/v1.2.0...v1.3.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`b690c75`)
## v1.2.0 (2026-09-07)

**Full diff:** [`v1.1.0...v1.2.0`](../../compare/v1.1.0...v1.2.0)

### Features

- feat: refresh generated OpenAPI spec snapshot (`7107839`)

### Bug Fixes

- fix(api): send customerContext also as x-tenant-id header (`3ddaa5e`)
## v1.1.0 (2026-09-04)

**Full diff:** [`v1.0.1...v1.1.0`](../../compare/v1.0.1...v1.1.0)

### Features

- feat: deliver CloudFlow authoring guidance to the model (`cc8a08f`)

### Chores

- chore: pin yarn 1 to match the committed lockfiles and CI (`f00e7d4`)

### Other Changes

- docs: spec — deliver CloudFlow authoring guidance to the model (`1aed3d5`)
## v1.0.1 (2026-09-04)

**Full diff:** [`v1.0.0...v1.0.1`](../../compare/v1.0.0...v1.0.1)

### Chores

- chore: refresh-spec uses feat not chore commits (`7a50703`)
## v1.0.0 (2026-09-04)

**Full diff:** [`v0.22.1...v1.0.0`](../../compare/v0.22.1...v1.0.0)

### Bug Fixes

- fix(tests): lint (`0a4a931`)
- fix(prompts): remove deprecated legacy prompts keep only 3 (`697fa6f`)
- fix: exclude SSE-only ask_ava streaming op and guard the generator (`471f824`)

### Chores

- chore(utils)!: remove toSnakeCase utility not used anymore (`2d0aa28`)
## v0.22.1 (2026-09-04)

**Full diff:** [`v0.22.0...v0.22.1`](../../compare/v0.22.0...v0.22.1)

### Bug Fixes

- fix: hand-write build_cloud_flow so it consumes the SSE build stream (`767cc3a`)

### Chores

- chore: refresh generated OpenAPI spec snapshot (`d3ae911`)

### Other Changes

- docs: document API-token bearer auth for the remote endpoint (`479b346`)
## v0.22.0 (2026-09-02)

**Full diff:** [`v0.21.0...v0.22.0`](../../compare/v0.21.0...v0.22.0)

### Features

- feat: require server-side approval for every generated DELETE tool (`ddf5dba`)

### Bug Fixes

- fix: encode customerContext and anomaly id before building request URLs (`24e5c30`)
- fix(ci): use the APP_ID variable the repo actually defines (`deb40e4`)
- fix(ci): mint the app token from a client ID via create-github-app-token v3 (`59981e1`)

### Chores

- chore: drop accidentally committed node_modules symlink (`dae4a13`)

### Other Changes

- docs: add SECURITY.md with vulnerability reporting policy (`41e67d5`)
- docs: refresh README auth, /mcp path, and connection examples (#244) (`ff7f21e`)
- ci: open the release PR with a GitHub App token so its checks run (`cb67fbc`)
## v0.21.0 (2026-08-31)

**Full diff:** [`v0.20.0...v0.21.0`](../../compare/v0.20.0...v0.21.0)

### Features

- feat(ci): open a release PR automatically when unreleased commits land on main (`7ac8be5`)

### Bug Fixes

- fix(ci): require a changelog entry before the release workflow tags a commit (`e6de650`)
## v0.20.0 (2026-08-26)

**Full diff:** [`v0.19.3...v0.20.0`](../../compare/v0.19.3...v0.20.0)

### Features

- feat: add cloudflow import/export tools

## v0.19.3 (2026-08-25)

### Bug Fixes

- fix: report operationId renames in the spec-refresh diff (`6c012b9`)
- fix: improve budget tool input validation for slack channels

## v0.19.2 (2026-08-19)

**Full diff:** [`v0.19.1...v0.19.2`](../../compare/v0.19.1...v0.19.2)

### Features

- feat: run the spec refresh daily instead of weekly (`f468465`)

### Bug Fixes

- fix(cloudflow): ensure cloud flow trigger URL is restricted (`dda10c6`)
## v0.19.1 (2026-08-18)

**Full diff:** [`v0.19.0...v0.19.1`](../../compare/v0.19.0...v0.19.1)

### Bug Fixes

- fix(generated-tools): merge path-level params and honor +json content types (#225) (`040e63c`)
## v0.19.0 (2026-08-17)

**Full diff:** [`v0.16.0...v0.19.0`](../../compare/v0.16.0...v0.19.0)

### Features

- feat: publish to npm on release tag via trusted publishing (`1d2201b`)
- feat: scheduled OpenAPI snapshot refresh honoring an exclusion policy — snapshot refreshed 130 → 170 operations, adding 31 generated tools (`c1eb459`)
- feat: expose remote runtime helpers from core (#217) (`3d23ff0`)
- feat: add transport-independent core API (`4acc4ba`)
- feat: expose core package subpath (`31b89b9`)
- feat(insights): add post_insight_result and update_insight_status tools (`d37309c`)

### Bug Fixes

- fix: address MCP reliability issues (#215) (`67f6d3b`)

### Other Changes

- docs: add MCP vs public API and CLI coverage research (`b7c9d25`)
- Remove Cloudflare Worker subdirectory after repo split (#218) (`27721b1`)
- docs: clarify released core package install (`8d5e328`)
- test: assert published core artifact boundary (`76dd966`)

## v0.16.0 (2026-07-13)

**Full diff:** [`v0.15.0...v0.16.0`](../../compare/v0.15.0...v0.16.0)

### Features

- feat: auto-generate MCP tools for OpenAPI operations not yet hand-covered (#208) (`7743978`)
- feat(cloudflow): add create_cloudflow_connection and update_cloudflow_connection tools (`08577ce`)
- feat(folders): add create_folder and update_folder tools (`4f6171e`)
- feat(clouddiagrams,permissions): add get_cloud_diagram_components and update_resource_permissions tools (`6a83b2a`)

### Bug Fixes

- fix(permissions): set destructiveHint: true on update_resource_permissions (`f41218b`)
## v0.15.0 (2026-07-07)

### Features

- feat(themes): add set_active_theme and update_theme tools (`9cd6fb9`)
- feat(cloudflow): add list_cloudflows tool (`776b3fc`)
- feat(cloudflow): add list_cloudflow_templates and get_cloudflow_template tools (`cefa729`)
- feat(cloudflow): add refine_cloudflow MCP tool (`ef81b43`)
- feat: add search_customers doer tool (`089f5bf`)
- feat(cloudflow): add list_cloudflow_connections and get_cloudflow_connection tools (`557f7b3`)
- feat(clouddiagrams): add get_cloud_diagram_cost_snapshot and get_cloud_diagram_resource_relationships tools (`1c0640d`)
- feat(clouddiagrams): add list_cloud_diagram_activity_groups and list_cloud_diagram_node_activities tools (`91d34ba`)
- feat(clouddiagrams): add get_cloud_diagrams_stats and search_cloud_diagrams tools (`25f0b78`)
- feat(api): add get_active_theme and get_insight tools (`42b1174`)
- feat(api): add list_account_team and get_resource_permissions tools (`9ffd33d`)
- feat(aws): add get_aws_account and get_cloud_connect_supported_features tools (`fd0d009`)

### Bug Fixes

- fix: improve cloud diagram stats tool desc (`366b335`)
- fix: use session mcp url for widget domain (`97c4b5a`)

## v0.14.0 (2026-06-19)

### Features

- feat(cors): support browser-origin MCP clients and sync discovery fallback (`0021c9c`)
- feat: add list_themes and get_theme tools (Cloud Analytics custom themes API) (`eb294c2`)
- feat: add list_folders and get_folder tools (Cloud Analytics Folders API) (`8c286c7`)

### Bug Fixes

- fix oauth flow after main merge (`1691265`)
- chore: disable server-enforced approval flow for `create_ticket`; confirmation UX is now delegated to the MCP client via the tool's `destructiveHint: true` annotation.
- chore: remove `confirm_action` from the advertised tool surface on both transports (stdio and HTTP/SSE Worker). With no tool minting approval tokens there is nothing to confirm, so the gate-handler tool is no longer listed. Clients enumerating tools will see one fewer entry.

## v0.13.0 (2026-05-07)

### Features

- feat: server-enforced approval flow for create_ticket (#159) (`fbd77f3`)
- feat: enhance widget resource error handling and fallback content (#163) (`0930e17`)

### Bug Fixes

- fix: install Worker dependencies before deploy (#166) (`e837790`)

### Other Changes

- Update yarn.lock to include new Cloudflare worker dependencies and versions (`57ad47c`)
- Add MCP transport diagnostics for tools loading investigation (#164) (`f06c13d`)

## v0.12.0 (2026-04-29)

### Features

- feat: enhance DoitMCPAgent and widget resource handling (#160) (`5e024c8`)
- feat: enhance user validation handling with new parsing function (#161) (`13a5470`)
- feat: implement MCP client tracking context for enhanced request handling (#156) (`70e66ff`)
- feat: add ask_ava_sync tool for querying cloud cost insights (`bb15f87`)
- feat: add widget configs for insights, cost_breakdown, cost_trend (`676ff1a`)
- feat: add list_insights and get_insight_resources tools (`6502bf2`)
- feat: add create_ticket_comment tool for adding comments to tickets (#152) (`3ea5fb6`)
- feat: add cost_breakdown, cost_trend, compare_spend wrapper tools (`40c4092`)
- feat: proxy anomaly chart images through CF Worker for CSP compat (`a538276`)
- feat: redesign onboarding screen with DoiT logo and progress bar (`f116ae0`)

### Chores

- chore: improve CI to compile check http server, better test (`8bbb29c`)
- chore: pin biomejs to 2.4.10 latest now, and specific version (`19a03f0`)

## v0.11.0 (2026-04-01)

### Features

- feat: add list_ticket_comments tool for retrieving comments on support tickets (`0dd7352`)

## v0.10.0 (2026-04-01)

### Features

- feat: add commitment management tools for listing and retrieving comm… (#147) (`0b5127e`)
- feat: add get_ticket tool for retrieving support ticket details (#148) (`22314c2`)
- feat: add invite_user tool for inviting new users (#145) (`ea8511a`)
- feat: add update_user tool for user information updates (#144) (`72ee461`)
- feat: add get_report_config tool for retrieving report configurations (`3c6a0e7`)
- feat: add send_datahub_events tool for event ingestion (#142) (`420b2f2`)
- feat: add create and update DataHub dataset tools with request handlers (#140) (`835485f`)
- feat: OpenAI Apps SDK compliance for ChatGPT app submission (`79f3fff`)

## v0.9.0 (2026-03-26)

### Features

- feat: add doit-mcp-api agent skill (#131) (`c0010d6`)
- feat: add get_asset tool and update assets handling (#135) (`3619b5f`)
- feat: add label assignment tools and update documentation (#134) (`2c49a7e`)
- feat: add create_label and update_label tools (#133) (`a7ceb24`)
- feat: add create_annotation and update_annotation tools with corresponding request handlers and tests (`3695051`)
- feat(mcp): add skills (#123) (`1eeeb25`)
- feat: add list_annotations and get_annotation tools (#130) (`e77fb29`)
- feat: add update_report tool and related functionality (`96885fc`)
- feat: add create_report tool and related functionality (#127) (`25e83b8`)
- feat: add create_alert tool and related functionality (#125) (`97bf079`)
- feat: update alert (#126) (`4a487f2`)

## v0.8.0 (2026-03-19)

### Features

- feat: add update_budget tool (`7332fee`)

## v0.7.0 (2026-03-18)

### Features

- feat: tool create_budget (`204a09e`)

## v0.6.0 (2026-03-18)

### Features

- feat: add tool get_budget (`3b00e68`)
- feat: add list_budgets tool (`c915657`)
- feat: add find_cloud_diagrams tool and related functionality (`8717dab`)
- feat: add search expert inquriy prompt (`49be95f`)
- feat: add prompts for expert inquiry (`1a2c59b`)

### Bug Fixes

- fix(security): update hono from 4.8.3 to 4.12.7 (`5ceab08`)

### Chores

- chore: better expert inquiry search prompt and tests (`8c92570`)
- chore: better tests/docs (`f5ce130`)

### Other Changes

- refactor: move filterFields to prompts (`f422dd0`)
- refactor: prompts from utils to top level package split into modules (`d50350c`)

## v0.5.0 (2026-03-11)

### Features

- feat: add get_label tool (`0c0185a`)
- feat: add scripts to help create changelog and release notes (`cbf1c46`)
- feat: add tool list_labels (`252a60c`)
- feat: add list_products tool (`4a4c75d`)
- feat: add list_roles tool (`bc03860`)
- feat: define zodToInputSchema to re-use zod schemas for tool schema (`2ee514e`)
- feat: add list_users tool (`1296ee8`)

### Bug Fixes

- fix: tool error messages are now valid MCP error response (`65ec4bf`)

### Chores

- chore: add github workflow to check commit message formats (`6307b92`)
- chore: add pre-commit config (`94dc343`)
- chore: improve docs (`86cf624`)
- chore: biomjs format and lint integration tests (`16855e6`)
- chore: add integration test setup for stdio server (`b6479d6`)
- chore: improve tests, mock console.error to prevent stderr messages (`03b743e`)
