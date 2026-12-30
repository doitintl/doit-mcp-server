export const HTTP_METHODS = ["get", "put", "post", "delete", "patch"] as const;

export type HttpMethod = (typeof HTTP_METHODS)[number];

export type OperationMetadata = {
    method: HttpMethod;
    pathTemplate: string;
    pathParams: string[];
    queryParams: string[];
    headerParams: string[];
    bodyEncoding: "json" | "multipart";
    contentType?: string;
    /** Only operations opted in by an override wrap their text body with a pageToken. */
    responsePageTokenHeader?: string;
    /** Query parameters sent when the caller omits them (see overrides.ts). */
    queryDefaults?: Record<string, string | number | boolean>;
    /** The operation has no paging of its own; its pageToken is the server's continuation token. */
    resultPaged?: boolean;
    multipartFileFields: string[];
    /** Body fields exposed under another argument name (see bodyFields.ts): argument name to API name. */
    renamedBodyFields?: Record<string, string>;
    /** Result text when the API succeeds with an empty body (see overrides.ts). */
    emptyResponseText?: string;
};

export type GeneratedTool = {
    name: string;
    /** Human-readable display name, from the OpenAPI operation summary. */
    title: string;
    description: string;
    zodSchema: import("zod").ZodObject<import("zod").ZodRawShape>;
    metadata: OperationMetadata;
    annotations: {
        readOnlyHint: boolean;
        destructiveHint: boolean;
        openWorldHint: boolean;
    };
    securitySchemes: [{ type: "oauth2"; scopes: string[] }];
    /**
     * Set only on write-gated operations (every DELETE, plus overrides). Produces the human-readable
     * summary the user is asked to confirm before `confirm_action` runs the call — the
     * generated counterpart of WRITE_GATED_SUMMARIES in src/utils/toolsHandler.ts.
     */
    summary?: (args: Record<string, unknown>) => string;
    isDryRun?: (args: Record<string, unknown>) => boolean;
};
