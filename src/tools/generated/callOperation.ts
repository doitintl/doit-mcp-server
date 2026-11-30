import { z } from "zod";

import {
    createErrorResponse,
    createSuccessResponse,
    DOIT_API_BASE,
    formatZodError,
    handleGeneralError,
    makeDoitRequest,
} from "../../utils/util.js";
import { buildRequestPath } from "./requestPath.js";
import type { GeneratedTool } from "./types.js";

const GENERATED_REQUEST_TIMEOUT_MS = 30000;

function base64ToBytes(base64: string): Uint8Array {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

/**
 * File fields carry base64-encoded content (not a local path) so the same generated tool
 * works identically on stdio and the Worker — the Worker has no access to a caller's
 * local filesystem, so "read this path" isn't a viable contract on that transport.
 */
function buildMultipartBody(bodyFields: Record<string, unknown>, fileFields: string[]): FormData {
    const formData = new FormData();
    for (const [key, value] of Object.entries(bodyFields)) {
        if (fileFields.includes(key)) {
            // Uint8Array's `buffer` is typed as the broader ArrayBufferLike (which also
            // covers SharedArrayBuffer); base64ToBytes always allocates a plain
            // (non-shared) one. Cast to ArrayBuffer rather than BlobPart — this file is
            // type-checked under both the DOM lib (stdio) and the Workers lib, and only
            // ArrayBuffer is a recognized global in both.
            formData.append(key, new Blob([base64ToBytes(String(value)).buffer as ArrayBuffer]), key);
        } else {
            formData.append(key, String(value));
        }
    }
    return formData;
}

export async function handleGeneratedOperationRequest(tool: GeneratedTool, args: any, token: string) {
    try {
        const parsed = tool.zodSchema.parse(args ?? {}) as Record<string, unknown>;
        const customerContext = (args?.customerContext as string | undefined) || process.env.CUSTOMER_CONTEXT;
        const { metadata } = tool;

        const requestPath = buildRequestPath(metadata, parsed);

        const queryParams = new URLSearchParams();
        for (const paramName of metadata.queryParams) {
            // An explicit argument wins; otherwise an override default replaces the API's own.
            const value = parsed[paramName] ?? metadata.queryDefaults?.[paramName];
            if (Array.isArray(value)) {
                for (const item of value) {
                    queryParams.append(paramName, String(item));
                }
            } else if (value !== undefined) {
                queryParams.set(paramName, String(value));
            }
        }
        if (customerContext) {
            queryParams.set("customerContext", customerContext);
        }
        const queryString = queryParams.toString();
        const url = `${DOIT_API_BASE}${requestPath}${queryString ? `?${queryString}` : ""}`;

        const headers: Record<string, string> = {};
        for (const paramName of metadata.headerParams) {
            if (parsed[paramName] !== undefined) {
                headers[paramName] = String(parsed[paramName]);
            }
        }

        const bodyFields = Object.fromEntries(
            Object.entries(parsed).filter(
                ([key]) =>
                    !metadata.pathParams.includes(key) &&
                    !metadata.queryParams.includes(key) &&
                    !metadata.headerParams.includes(key) &&
                    // The server's continuation token is consumed before dispatch; never send it upstream.
                    !(metadata.resultPaged && key === "pageToken")
            )
        );
        const hasBody = Object.keys(bodyFields).length > 0;
        const body = !hasBody
            ? undefined
            : metadata.bodyEncoding === "multipart"
              ? buildMultipartBody(bodyFields, metadata.multipartFileFields)
              : bodyFields;

        // The operation's declared content type may not be plain application/json (e.g.
        // application/merge-patch+json), and makeDoitRequest defaults to application/json.
        // Multipart is left unset so fetch adds its own boundary.
        if (hasBody && metadata.bodyEncoding === "json") {
            headers["Content-Type"] = metadata.contentType ?? "application/json";
        }

        const pageTokenHeader = metadata.responsePageTokenHeader;
        let pageToken: string | null = null;
        const data = await makeDoitRequest<string>(url, token, {
            method: metadata.method.toUpperCase(),
            // This component lookup uses POST solely to carry read filters.
            readOnly:
                metadata.method.toLowerCase() === "post" &&
                metadata.pathTemplate === "/clouddiagrams/v1/statussheet/{id}/get",
            body,
            appendParams: false,
            // URL params are built above (appendParams: false), but makeDoitRequest still
            // needs the context to send the X-Tenant-Id header.
            customerContext,
            parseAs: "text",
            timeoutMs: GENERATED_REQUEST_TIMEOUT_MS,
            headers: Object.keys(headers).length > 0 ? headers : undefined,
            ...(pageTokenHeader
                ? {
                      onResponseHeaders: (responseHeaders: Headers) => {
                          pageToken = responseHeaders.get(pageTokenHeader) || null;
                      },
                  }
                : {}),
        });

        if (data === null) {
            return createErrorResponse(`Failed to call ${metadata.method.toUpperCase()} ${metadata.pathTemplate}`);
        }
        return createSuccessResponse(metadata.responsePageTokenHeader ? JSON.stringify({ data, pageToken }) : data);
    } catch (error) {
        if (error instanceof z.ZodError) {
            return createErrorResponse(formatZodError(error));
        }
        return handleGeneralError(error, `calling generated tool ${tool.name}`);
    }
}
