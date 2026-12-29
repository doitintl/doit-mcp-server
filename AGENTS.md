# AGENTS.md

## Public Repo

This repository is public. Never include internal references anywhere visible in Git or GitHub:
**branch names, commit messages, PR titles, PR descriptions, PR comments, code, tests, skills, or docs.**

Do not include:
- Internal issue-tracker keys or links (e.g. Jira keys like `PROJ-1234` or tracker URLs)
- Names of private/internal repositories, private GitHub organizations, or links to private PRs/issues
- Internal staging/dev hostnames, customer names or IDs, internal wiki/chat links, or internal-only rollout notes

Keep cross-repo references generic (e.g. "the backend API" or "a separate private repo").
Before creating a branch, pushing commits, or opening/editing a PR, verify that the branch name,
commit messages, diff, PR title, and PR body contain no internal references. If a branch name
already contains an internal key, recreate the PR from a clean branch name and delete the old branch.

## Environment Setup

Requires Node.js `>=20` (the MCP SDK v2 packages set that floor). Install dependencies
before running any commands:

```sh
yarn install
```

**Yarn 4.18.1 via Corepack.** Enable Corepack before using Yarn. The root project and
`test/integration` are separate projects with their own modern `yarn.lock` files and
`packageManager` pins. Both use the `node-modules` linker. CI installs with
`yarn install --immutable`; migrate both projects and their workflows together.

**Never run `npm install`.** npm lockfiles are gitignored, rejected by the `no-npm-lockfiles`
pre-commit hook, and fail the `Enforce yarn` step in `test.yml`. `npm` is still used deliberately
for *publishing only* — `release.yml`'s `publish-npm` job needs the npm CLI for Trusted Publishing
(OIDC + provenance), which yarn cannot do. That is registry publication, not dependency management.
There is deliberately no local publish script: publishing happens only from that CI job.

## Project Overview

DoiT MCP Server is a Model Context Protocol (MCP) server that provides LLMs with access to the DoiT API.

This repo is the stdio MCP server plus a transport-independent core package:

1. **stdio server (`src/`)** - Core MCP server implementation using stdio transport
   - Published as `@doitintl/doit-mcp-server` on npm
   - Runs locally via `npx` or stdio connection
   - Entry point: `src/index.ts`

2. **Core export (`src/core.ts`)** - Transport-independent tools, prompts, and utilities
   - Published as the `@doitintl/doit-mcp-server/core` subpath
   - Consumed by a remote Cloudflare Worker that lives in a separate private repo

## Project Structure

### Main Package (`src/`)
```
src/
├── index.ts              # Entry point (stdio transport)
├── stdio.ts              # serveDoitStdio: serves 2025-era and 2026-07-28 clients (see docs/protocol-compatibility.md)
├── server.ts             # MCP server setup and request handlers (createServer is the per-connection factory)
├── channel/              # Opt-in Claude Code channel mode (see docs/channels.md)
├── tools/                # MCP tool implementations
│   └── __tests__/        # Tool tests
├── types/                # Tools and general type definitions
├── utils/                # Shared utilities
│   ├── util.ts           # General utilities (debugLog, etc.)
│   ├── prompts.ts        # MCP prompt definitions
│   ├── consts.ts         # Constants
│   ├── toolsHandler.ts   # Tool request handler
│   └── __tests__/        # Utility tests
└── __tests__/            # Server-level tests
```

The remote HTTP/SSE Worker (OAuth, Durable Objects, Streamable HTTP/SSE transport) lives in a
separate private repo and consumes this package's `/core` export.

## Development Commands

Use `yarn` for all package management and development tasks:

### Local Development
- `yarn check:dev` - Run type checking and linting (run after changes)
- `yarn test` - Run all tests
- `yarn lint` - Check code for linting issues
- `yarn type-check` - Run TypeScript type checking without emitting files
- `yarn build` - Build the project

### Fixing Issues
- `yarn check:fix` - Auto-fix linting and formatting issues
- `yarn lint:fix` - Auto-fix linting issues only
- `yarn format:fix` - Auto-fix formatting issues only

## Code Conventions

### Naming Conventions
- **Files**: Use camelCase for file names (e.g., `cloudIncidents.ts`)
- **Functions**: Use camelCase for function names
- **Types/Interfaces**: Use PascalCase for type and interface names, use types for structure, interfaces for behavior
- **Constants**: Use UPPER_SNAKE_CASE for constants
- **Tool names**: Use snake_case for tool and prompt names

### Tool Implementation Pattern

Each tool file in `src/tools/` should follow this pattern:

1. **Tool Definition**: Export a Zod argument schema with inline `.describe()` text and a tool object with `name`, `description`, and `inputSchema: zodToMcpInputSchema(ArgumentsSchema)`. Never write a separate JSON input schema.
2. **Handler Function**: Export a handler function that processes the tool request
3. **Tests**: Create corresponding test file in `__tests__/` directory in file name matching the module under test. vitest is used as testing framework

Example structure:
```typescript
import { z } from "zod";
import { zodToMcpInputSchema } from "../utils/schemaHelpers.js";

// Single source for runtime validation and parameter descriptions
export const MyToolSchema = z.object({
    param1: z.string().describe("Description of this parameter."),
});

// Derive the stdio schema from the same Zod schema exported for remote registration
export const myTool = {
    name: "my_tool",
    description: "Description of what the tool does",
    inputSchema: zodToMcpInputSchema(MyToolSchema),
};

// Handler: args typed as any, validated at runtime via Zod
export async function handleMyToolRequest(args: any, token: string) {
    const { param1 } = MyToolSchema.parse(args);
    // Implementation
}
```

### Tool descriptions and parameter help

Apply this guidance when adding or editing tool metadata, including generated overrides:

- Describe the tool's capability, when it applies, inputs, side effects, important preconditions, and result meanings or limits. Match the implementation; distinguish API-enforced requirements from recommended workflow steps.
- Keep parameter formats, accepted values, and field-specific caveats in the exported Zod schema's `.describe()` text. Keep essential use constraints in metadata even when a skill also explains them.
- Prefer concrete contract facts: "A stale etag returns 412" or "A passing prerequisite check does not prove deployed access." Tool-specific usage guidance is appropriate; imperative wording is not automatically forbidden.
- Avoid instructions about the model's role, response style, or unrelated behavior; forced unrelated tool calls; interference with other tools; system-prompt overrides; promotion; and fetching external behavioral instructions. A relevant tool reference can explain a capability or dependency without imposing an unconditional call sequence.
- Put extended task procedures and deployment examples in skills or references. Preserve essential input/output semantics when moving guidance; do not assume every client loads optional workflow material.

Anthropic's [tool-definition guidance](https://platform.claude.com/docs/en/agents-and-tools/tool-use/define-tools#best-practices-for-tool-definitions) recommends describing appropriate use and caveats. Its [connector review criteria](https://claude.com/docs/connectors/building/review-criteria#avoid-prompt-injection-patterns) reject behavioral redirection beyond the tool's function. These are different from a blanket ban on usage guidance. The placement choices above are this repo's authoring convention, not an Anthropic length or grammar rule.

### Utility Functions

Common utilities are located in `src/utils/util.ts`:
- `debugLog(message, level)` - Debug logging with levels

### Testing

- Place tests in `__tests__/` directories alongside the code they test
- Use descriptive test names that explain the behavior being tested
- Follow the existing test patterns in the codebase

## Adding New Tools

When adding a new MCP tool:

1. Create tool file in `src/tools/`
2. Define and export one Zod argument schema with inline `.describe()` text, then derive `inputSchema` with `zodToMcpInputSchema` (see example above). Both transports must use this same schema. Follow [tool-description guidance](#tool-descriptions-and-parameter-help) for the tool and its fields.
3. Implement handler function
4. Register tool in `src/server.ts` (stdio transport) — via `src/tools/handWrittenTools.ts`'s `HAND_WRITTEN_TOOLS` array
5. Export the tool and its schema from `src/core.ts` so the remote Worker (separate private repo) can register it
6. If the tool duplicates an OpenAPI operation from `src/tools/generated/openapi.json`, add `coversEndpoint: "method:path"` to the tool object itself (see `docs/generated-tools-coverage.md`) so the generator skips that operation automatically — no separate list to update
7. Add tests in `src/tools/__tests__/`

**Note**: Tools must be registered for stdio *and* exported from `src/core.ts` to be available in all deployment modes.

## Auto-generated tools (`src/tools/generated/`)

Every OpenAPI operation not covered by a hand-written tool above is exposed automatically:

- `openapi.json` — a pre-dereferenced (zero `$ref`) snapshot of the DoiT external API spec, checked in and statically imported by both transports (the Worker has no filesystem, so this can't be loaded at runtime). Refresh it manually with `yarn generate:refresh-spec` when the API spec changes.
- `../handWrittenTools.ts` — `HAND_WRITTEN_TOOLS` (every hand-written tool registered via stdio) and `COVERED_ENDPOINTS` (a `Set<string>` of `"method:path"` keys derived from each tool's own `coversEndpoint` field). See `docs/generated-tools-coverage.md` for the full mechanism.
- `generateTools.ts` — builds one tool per operation not in `coveredEndpoints` (snake_case name from `operationId`, Zod schema from the OpenAPI parameter/body schemas, `readOnlyHint`/`destructiveHint` from the HTTP method). Takes the covered-endpoints set as a parameter — both transports pass `COVERED_ENDPOINTS`.
- `src/__tests__/__snapshots__/toolSurface.json` — every tool and argument agents can call, nested fields included. A change to the tool contract must update it (`yarn vitest run src/__tests__/toolSurface.test.ts --update`); review that diff for lost tools or arguments.
- `src/__tests__/__snapshots__/handWrittenSchemaDrift.json` — spec request fields that hand-written tools with `coversEndpoint` do not accept. New drift fails `yarn test`; close the gap in the tool or accept it on purpose (`yarn vitest run src/__tests__/handWrittenSchemaDrift.test.ts --update`). See `docs/generated-tools-coverage.md`.
- `callOperation.ts` — generic request executor shared by both transports. Multipart file fields are base64-encoded content (not a local path) so the same tool contract works on stdio and the filesystem-less Worker.

Both transports inject their own tool registry into `executeToolHandler`'s `generatedTools` option (see `ToolHandlerOptions` in `src/utils/toolsHandler.ts`) rather than importing a shared singleton — stdio loads the spec via `fs`, the Worker via a static import, and the dispatch code in `toolsHandler.ts` stays transport-agnostic.

The project uses:
- **TypeScript** for type safety
- **Biome** for linting and formatting
- **Vitest** for testing
- **Zod** for schema validation

## Cloud Connect

- `src/tools/cloudConnect.ts` owns eight hand-written tools for the seven AWS/GCP/Azure `/onboarding/v2` operations (requirements, list/get/create/patch/delete connections, verify action) plus a read-only dry-run tool. Writes send `If-Match`, an `Idempotency-Key` (generated and echoed when not supplied) and PATCH as `application/merge-patch+json`. Export registry, schemas and handlers through `/core`; preserve full results in hosted dispatch.
- `skills/doit-cloud-connect/` is the canonical installable workflow. Edit its sources and run `yarn generate:skills`; never hand-edit the generated bundle. There is no offline catalog; a fresh requirements response is the only authority.
- GCP supports organization, project and BigQuery dataset scopes with keyless service-account descriptors. Azure supports management-group setup and fresh role-assignment verification; legacy tenant billing records are read-only. Diagnostics and event reporting remain outside this API version.
- Tests cover the transport contract, a real stdio lifecycle against a fake API, skill bytes/digests and hosted-safe core dispatch. A separately deployed Worker needs its own companion change and dependency release; publishing this package alone does not deploy hosted tools or qualify live cloud behavior.

## Channel mode

- `src/channel/` is the opt-in Claude Code channel (`DOIT_CHANNEL_EVENTS`): stdio only, 2025-era protocol only, one-way, polling anomalies and cloud incidents. It is not exported from `/core`. See [docs/channels.md](docs/channels.md).
- Event text reaches the model's context directly. Keep content a fixed sentence and pass API values only through `sanitizeMetaValue`; never forward titles, descriptions or other free text.
- `.claude-plugin/marketplace.json` (marketplace `doitintl`) and `plugins/doit/.claude-plugin/plugin.json` (plugin `doit`) package the channel for Claude Code. The plugin is events-only (`DOIT_CHANNEL_ONLY`): the plugin directory accepts local MCP servers only from Verified organizations, so the directory-listed DoiT plugin (a separate repo) carries the remote tools and this one carries the channel. The plugin runs the published npm package pinned to an exact version (the plugin directory refuses `@latest`), so it only gains a server change after a release; `prepare-release.sh` raises the plugin version and re-pins the package in the manifest and in `plugins/doit/README.md`. The plugin folder carries its own README and icon because the directory checks only that folder. Run `claude plugin validate .` and `claude plugin validate ./plugins/doit` after editing either manifest.
- `DOIT_CHANNEL_ONLY` serves events from a server with no tools, prompts or resources (`createChannelOnlyServer`), for clients that get the tools from another connection. It must never fall back to the full server, including when no event kind is configured.
- Nothing thrown by a source or by sending an event may escape a poll: `src/index.ts` treats unhandled rejections as fatal.

## Skills extension

- Add `skills/<name>/SKILL.md`, then run `yarn generate:skills`; do not edit the generated bundle manually.
- Keep skill files public and the registry filesystem-free. Preserve exact file bytes, frontmatter, and digest/size manifests. See [docs/skills.md](docs/skills.md).
