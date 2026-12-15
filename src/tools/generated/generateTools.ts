import type { OpenAPIV3 } from "openapi-types";
import { z } from "zod";

import { APPROVAL_GATED_DESCRIPTION } from "../../utils/approval.js";
import { RESULT_PAGE_TOKEN_SCHEMA } from "../../utils/resultPaging.js";
import { resolveCustomerContext, TENANT_ID_HEADER } from "../../utils/util.js";
import { isExcludedOperation } from "./excludedOperations.js";
import { toolOverrides } from "./overrides.js";
import { buildRequestPath } from "./requestPath.js";
import { type JsonSchema, schemaToZod } from "./schemaToZod.js";
import { type GeneratedTool, HTTP_METHODS, type OperationMetadata } from "./types.js";

/** Vendor extension on an operation that names its MCP tool, overriding the operationId. */
export const MCP_NAME_EXTENSION = "x-mcp-name";

const TOOL_NAME_PATTERN = /^[a-z][a-z0-9_]*$/;

function snakeCase(value: string): string {
    return value
        .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
        .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
        .replace(/[^a-zA-Z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .toLowerCase();
}

/**
 * The tool name for an operation: the spec's `x-mcp-name` when it is a snake_case name,
 * else the snake-cased operationId, else one derived from the method and path.
 * Returns `undefined` for an `x-mcp-name` that is present but not a valid tool name.
 */
export function toolNameFor(
    method: string,
    pathTemplate: string,
    operation: OpenAPIV3.OperationObject
): string | undefined {
    const mcpName = (operation as Record<string, unknown>)[MCP_NAME_EXTENSION];
    if (mcpName !== undefined) {
        return typeof mcpName === "string" && TOOL_NAME_PATTERN.test(mcpName) ? mcpName : undefined;
    }
    return snakeCase(operation.operationId || `${method}_${pathTemplate.replace(/[{}/]/g, "_")}`);
}

/**
 * OpenAPI lets a parameter be declared once on the path item and shared by every operation
 * under it.
 */
function mergeParameters(
    pathLevel: OpenAPIV3.ParameterObject[],
    operationLevel: OpenAPIV3.ParameterObject[]
): OpenAPIV3.ParameterObject[] {
    const merged = new Map<string, OpenAPIV3.ParameterObject>();
    for (const parameter of [...pathLevel, ...operationLevel]) {
        merged.set(`${parameter.in}:${parameter.name}`, parameter);
    }
    return [...merged.values()];
}

/**
 * A placeholder with no matching path parameter would ship a tool whose request URL still
 * contains the literal `{name}`, so callers get a 404 instead of a result.
 */
function findUndeclaredPlaceholders(pathTemplate: string, pathParams: string[]): string[] {
    const placeholders = [...pathTemplate.matchAll(/{([^}]+)}/g)].map(([, name]) => name);
    return placeholders.filter((name) => !pathParams.includes(name));
}

function findJsonContent(
    content: Record<string, OpenAPIV3.MediaTypeObject> | undefined
): [string, OpenAPIV3.MediaTypeObject] | undefined {
    return Object.entries(content ?? {}).find(([contentType]) => /^application\/([\w.-]+\+)?json$/.test(contentType));
}

/**
 * The generic generated-tool path (callOperation.ts) sends `Accept: application/json` and
 * reads a single response body, so an operation whose success response is only ever a
 * text/event-stream (SSE) can't work over it — makeDoitRequest gets a 406/unparseable body,
 * returns null, and the tool reports an opaque "Failed to call ...". Such endpoints must be
 * hand-written to consume the stream (see handleBuildCloudflowRequest in src/tools/cloudflow.ts)
 * or excluded (excludedOperations.json). Skip here — like the undeclared-placeholder guard —
 * so a future SSE endpoint can't silently ship a generic tool that can only ever fail.
 */
function isEventStreamOnlyOperation(operation: OpenAPIV3.OperationObject): boolean {
    const success = (operation.responses?.["200"] ?? operation.responses?.["201"]) as
        | OpenAPIV3.ResponseObject
        | undefined;
    const contentTypes = Object.keys(success?.content ?? {});
    return contentTypes.length > 0 && contentTypes.every((type) => type.split(";")[0].trim() === "text/event-stream");
}

const MAX_SUMMARY_BODY_CHARS = 500;

function formatSummaryBody(bodyFields: Record<string, unknown>): string {
    const serialized = JSON.stringify(bodyFields);
    if (serialized.length <= MAX_SUMMARY_BODY_CHARS) return serialized;
    return `${serialized.slice(0, MAX_SUMMARY_BODY_CHARS)}... (truncated)`;
}

/**
 * Destructive operations are irreversible, so they go through the server-side two-phase approval
 * flow (`approval_required` → `confirm_action`) rather than relying on the client honouring
 * `destructiveHint`, which is advisory only. The summary is the text the user confirms, so it
 * names the resolved request method, path, query parameters, body targets, and effective customer
 * scope — and throws, minting no approval, for args that would not resolve safely.
 */
function buildApprovalSummary(operationSummary: string | undefined, metadata: OperationMetadata, zodSchema: z.ZodType) {
    return (args: Record<string, unknown>) => {
        // Validated the same way the executor will, so no approval is minted for a call
        // that confirm_action could never run.
        const parsed = zodSchema.parse(args ?? {}) as Record<string, unknown>;
        const requestPath = buildRequestPath(metadata, parsed);

        const queryEntries: [string, string][] = [];
        const queryParams = new URLSearchParams();
        for (const paramName of metadata.queryParams) {
            if (paramName === "customerContext") continue;
            const value = parsed[paramName] ?? metadata.queryDefaults?.[paramName];
            if (value !== undefined) {
                const str = String(value);
                queryParams.set(paramName, str);
                queryEntries.push([paramName, str]);
            }
        }
        const queryString = queryParams.toString();
        const requestTarget = `${requestPath}${queryString ? `?${queryString}` : ""}`;

        const bodyFields = Object.fromEntries(
            Object.entries(parsed).filter(
                ([key]) =>
                    !metadata.pathParams.includes(key) &&
                    !metadata.queryParams.includes(key) &&
                    !metadata.headerParams.includes(key) &&
                    !(metadata.resultPaged && key === "pageToken")
            )
        );
        const hasBody = Object.keys(bodyFields).length > 0;

        const targetParts = [
            ...metadata.pathParams.map((name) => `${name}=${JSON.stringify(String(parsed[name] ?? ""))}`),
            ...queryEntries.map(([name, value]) => `${name}=${JSON.stringify(value)}`),
        ];
        const target = targetParts.join(", ");
        const customerContext = resolveCustomerContext(
            typeof args?.customerContext === "string" ? args.customerContext : undefined
        );
        const scope = customerContext ? ` for customer ${customerContext}` : "";
        const methodUpper = metadata.method.toUpperCase();
        const label = operationSummary ?? `${methodUpper} ${metadata.pathTemplate}`;
        const bodySuffix = hasBody ? ` with body ${formatSummaryBody(bodyFields)}` : "";
        return `${label}${target ? ` (${target})` : ""}${scope}. This cannot be undone: ${methodUpper} ${requestTarget}${bodySuffix}.`;
    };
}

/**
 * Builds one MCP tool per OpenAPI operation not already covered by a hand-written tool.
 * `coveredEndpoints` is derived from every hand-written tool's own `coversEndpoint` field
 * (see src/tools/handWrittenTools.ts) — callers pass COVERED_ENDPOINTS from that module.
 */
export function generateTools(document: OpenAPIV3.Document, coveredEndpoints: Set<string>): GeneratedTool[] {
    const tagDescriptions = new Map((document.tags ?? []).map((tag) => [tag.name, tag.description] as const));
    const tools: GeneratedTool[] = [];
    const seenNames = new Set<string>();

    for (const [pathTemplate, pathItem] of Object.entries(document.paths ?? {})) {
        if (!pathItem) continue;

        for (const method of HTTP_METHODS) {
            const operation = pathItem[method];
            if (!operation) continue;
            if (coveredEndpoints.has(`${method}:${pathTemplate}`.toLowerCase())) continue;
            if (isExcludedOperation(method, pathTemplate, operation.tags)) continue;

            if (isEventStreamOnlyOperation(operation)) {
                console.error(
                    `Skipping generated tool for ${method.toUpperCase()} ${pathTemplate}: response is text/event-stream only (SSE); the generic generated-tool path cannot consume a stream. Hand-write a tool that consumes the stream, or add it to excludedOperations.json.`
                );
                continue;
            }

            const parameters = mergeParameters(
                (pathItem.parameters ?? []) as OpenAPIV3.ParameterObject[],
                (operation.parameters ?? []) as OpenAPIV3.ParameterObject[]
            );
            const pathParams = parameters.filter((parameter) => parameter.in === "path");
            const queryParams = parameters.filter((parameter) => parameter.in === "query");
            // Tenant selection is carried by the single authoritative `customerContext` input
            // (which makeDoitRequest sends as both X-Tenant-Id and ?customerContext=), so never
            // expose a separate X-Tenant-Id header parameter that could diverge from it.
            const headerParams = parameters.filter(
                (parameter) =>
                    parameter.in === "header" && parameter.name.toLowerCase() !== TENANT_ID_HEADER.toLowerCase()
            );

            // Built mutably, then frozen into a schema by z.object() below. zod 4's own
            // ZodRawShape is Readonly, so it can't type a shape that's still being filled in.
            const shape: Record<string, z.ZodType> = {};
            for (const parameter of [...pathParams, ...queryParams, ...headerParams]) {
                const zodType = schemaToZod(parameter.schema as unknown as JsonSchema);
                shape[parameter.name] = parameter.required ? zodType : zodType.optional();
            }

            const requestBodyContent = (operation.requestBody as OpenAPIV3.RequestBodyObject | undefined)?.content;
            const [jsonContentType, jsonMediaType] = findJsonContent(requestBodyContent) ?? [];
            const jsonBodySchema = jsonMediaType?.schema as unknown as JsonSchema | undefined;
            const multipartBodySchema = requestBodyContent?.["multipart/form-data"]?.schema as unknown as
                | JsonSchema
                | undefined;

            const bodyEncoding: OperationMetadata["bodyEncoding"] = jsonBodySchema ? "json" : "multipart";
            const requestBodySchema = jsonBodySchema ?? multipartBodySchema;
            const multipartFileFields: string[] = [];

            if (requestBodySchema?.properties) {
                for (const [key, propSchema] of Object.entries(requestBodySchema.properties)) {
                    const zodType = schemaToZod(propSchema);
                    shape[key] = requestBodySchema.required?.includes(key) ? zodType : zodType.optional();
                    if (bodyEncoding === "multipart" && propSchema.format === "binary") {
                        multipartFileFields.push(key);
                    }
                }
            }

            const metadata: OperationMetadata = {
                method,
                pathTemplate,
                pathParams: pathParams.map((parameter) => parameter.name),
                queryParams: [...queryParams.map((parameter) => parameter.name), "customerContext"],
                headerParams: headerParams.map((parameter) => parameter.name),
                bodyEncoding,
                contentType: jsonContentType,
                multipartFileFields,
            };

            // Dropping just this operation rather than throwing: generateTools runs at module load
            // (see registry.ts), so a single malformed upstream path must not take down the server
            // and every other tool with it. The bundled spec is asserted clean in the tests.
            const undeclared = findUndeclaredPlaceholders(pathTemplate, metadata.pathParams);
            if (undeclared.length > 0) {
                console.error(
                    `Skipping generated tool for ${method.toUpperCase()} ${pathTemplate}: URL placeholders with no declared path parameter: ${undeclared.join(", ")}`
                );
                continue;
            }

            // Every operation supports scoping to a customer, but the OpenAPI spec itself has
            // no notion of this (callOperation.ts reads it as a query param) — declare it here
            // so it's visible to callers instead of only working if you already know about it.
            shape.customerContext = z
                .string()
                .optional()
                .describe(
                    "Scope the request to a specific customer by ID. Required for DoiT employees (whose token isn't tied to a single customer); omit for direct customer users."
                );

            // Same skip-don't-throw policy as above: a bad or clashing name drops one operation.
            const name = toolNameFor(method, pathTemplate, operation);
            if (name === undefined) {
                console.error(
                    `Skipping generated tool for ${method.toUpperCase()} ${pathTemplate}: ${MCP_NAME_EXTENSION} must be a snake_case string matching ${TOOL_NAME_PATTERN}.`
                );
                continue;
            }
            if (seenNames.has(name)) {
                console.error(
                    `Skipping generated tool for ${method.toUpperCase()} ${pathTemplate}: another operation already generates the tool name "${name}".`
                );
                continue;
            }
            seenNames.add(name);
            const override = toolOverrides[name];
            if (override?.responsePageTokenHeader) {
                metadata.responsePageTokenHeader = override.responsePageTokenHeader;
            }
            if (override?.queryDefaults) {
                metadata.queryDefaults = override.queryDefaults;
            }

            const baseDescription =
                operation.description ?? operation.summary ?? `${method.toUpperCase()} ${pathTemplate}`;
            const tagDescription = tagDescriptions.get(operation.tags?.[0] ?? "");
            const isPaginated = queryParams.some((parameter) => parameter.name === "pageToken");
            const paginationNote =
                isPaginated && !override?.responsePageTokenHeader
                    ? " This endpoint is paginated: a response with a non-empty `pageToken` has more results, returned when that value is passed as the `pageToken` parameter. A missing, null, or empty `pageToken` marks the last page."
                    : "";
            // Guidance the spec cannot carry — see overrides.ts. Tool descriptions ride in every
            // tools/list response, which makes them the only guidance channel that reaches every
            // consumer of the core export from this repo alone.
            const description = `${tagDescription ? `${tagDescription} ` : ""}${baseDescription}${paginationNote}${
                override?.descriptionSuffix ? ` ${override.descriptionSuffix}` : ""
            }`;

            const isReadOnly = override?.readOnly ?? method === "get";
            // Opted-in list reads without upstream paging take the server's continuation token.
            if (override?.resultPaged && isReadOnly && !("pageToken" in shape)) {
                shape.pageToken = RESULT_PAGE_TOKEN_SCHEMA;
                metadata.resultPaged = true;
            }
            const zodSchema = z.object(shape);
            const isApprovalGated = override?.approvalGated ?? method === "delete";

            tools.push({
                name,
                // Every operation in the bundled spec has a summary (asserted in the tests); the
                // fallback only keeps a future summary-less operation from shipping untitled.
                title: operation.summary?.trim() || `${method.toUpperCase()} ${pathTemplate}`,
                description: isApprovalGated ? `${description} ${APPROVAL_GATED_DESCRIPTION}` : description,
                zodSchema,
                metadata,
                annotations: {
                    readOnlyHint: isReadOnly,
                    destructiveHint: !isReadOnly,
                    openWorldHint: true,
                },
                securitySchemes: [
                    {
                        type: "oauth2",
                        scopes: isReadOnly ? ["read_data"] : ["read_data", "write_data"],
                    },
                ],
                ...(isApprovalGated ? { summary: buildApprovalSummary(operation.summary, metadata, zodSchema) } : {}),
            });
        }
    }

    return tools;
}
