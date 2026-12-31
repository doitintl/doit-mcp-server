import { z } from "zod";
import type { Annotation, AnnotationsResponse } from "../types/annotations.js";
import { zodToMcpInputSchema } from "../utils/schemaHelpers.js";
import {
    createErrorResponse,
    createSuccessResponse,
    DOIT_API_BASE,
    formatZodError,
    handleGeneralError,
    makeDoitRequest,
    matchByName,
} from "../utils/util.js";

export const ANNOTATIONS_BASE_URL = `${DOIT_API_BASE}/analytics/v1/annotations`;

// Schema and metadata for get annotation
export const GetAnnotationArgumentsSchema = z
    .object({
        id: z
            .string()
            .transform((val) => val.trim())
            .pipe(z.string().min(1))
            .optional()
            .describe("The ID of the annotation to retrieve."),
        content: z
            .string()
            .optional()
            .describe(
                "Case-insensitive substring search of only the first 200 annotations. Multiple matches return an ambiguity error listing content; id takes precedence."
            ),
    })
    .refine((d) => d.id || d.content, { message: "Either id or content must be provided." });

export const getAnnotationTool = {
    name: "get_annotation",
    title: "Get annotation",
    coversEndpoint: "get:/analytics/v1/annotations/{id}",
    description:
        "Use this when the user wants to view details of a specific annotation. Accepts either the annotation ID or a partial content match (case-insensitive) within the first 200 annotations. Multiple matches return an ambiguity error listing content; id takes precedence. Do NOT use this for listing all annotations (use list_annotations) or labels (use list_labels).",
    inputSchema: zodToMcpInputSchema(GetAnnotationArgumentsSchema),
    annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true,
    },
    _meta: {
        "openai/toolInvocation/invoking": "Loading annotation...",
        "openai/toolInvocation/invoked": "Annotation loaded",
    },
    securitySchemes: [{ type: "oauth2", scopes: ["read_data"] }],
};

export async function handleGetAnnotationRequest(args: any, token: string) {
    try {
        const parsed = GetAnnotationArgumentsSchema.parse(args);
        const { customerContext } = args;
        let resolvedId = parsed.id;

        if (!resolvedId && parsed.content) {
            const listData = await makeDoitRequest<AnnotationsResponse>(
                `${ANNOTATIONS_BASE_URL}?maxResults=200`,
                token,
                { method: "GET", customerContext }
            );
            const items = (listData?.annotations ?? []).map((a: any) => ({ ...a, name: a.content }));
            const result = matchByName(items, parsed.content, "name");
            if ("error" in result) return createErrorResponse(result.error);
            // (multiple match case now handled as error by matchByName)
            resolvedId = result.resolved;
        }

        const url = `${ANNOTATIONS_BASE_URL}/${encodeURIComponent(resolvedId as string)}`;
        const data = await makeDoitRequest<Annotation>(url, token, { method: "GET", customerContext });
        if (!data) {
            return createErrorResponse("Failed to retrieve annotation");
        }
        return createSuccessResponse(JSON.stringify(data, null, 2));
    } catch (error) {
        if (error instanceof z.ZodError) return createErrorResponse(formatZodError(error));
        return handleGeneralError(error, "handling get annotation request");
    }
}
