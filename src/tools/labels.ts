import { z } from "zod";
import type { Label, LabelsResponse } from "../types/labels.js";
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

export const LABELS_BASE_URL = `${DOIT_API_BASE}/analytics/v1/labels`;

// Schema and metadata for get label
export const GetLabelArgumentsSchema = z
    .object({
        id: z
            .string()
            .transform((val) => val.trim())
            .pipe(z.string().min(1))
            .optional()
            .describe("The ID of the label to retrieve."),
        name: z
            .string()
            .optional()
            .describe(
                "Case-insensitive substring search of only the first 200 labels. Multiple matches return an ambiguity error listing names; id takes precedence."
            ),
    })
    .refine((d) => d.id || d.name, { message: "Either id or name must be provided." });

export const getLabelTool = {
    name: "get_label",
    title: "Get label",
    coversEndpoint: "get:/analytics/v1/labels/{id}",
    description:
        "Use this when the user wants to view details of a specific DoiT console label (not a cloud resource label). Accepts either the label ID or a case-insensitive partial name. Name lookup searches only the first 200 labels; multiple matches return an error listing names, and id takes precedence. Do NOT use this for listing all labels (use list_labels) or annotations (use list_annotations).",
    inputSchema: zodToMcpInputSchema(GetLabelArgumentsSchema),
    annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true,
    },
    _meta: {
        "openai/toolInvocation/invoking": "Loading label...",
        "openai/toolInvocation/invoked": "Label loaded",
    },
    securitySchemes: [{ type: "oauth2", scopes: ["read_data"] }],
};

export async function handleGetLabelRequest(args: any, token: string) {
    try {
        const parsed = GetLabelArgumentsSchema.parse(args);
        const { customerContext } = args;
        let resolvedId = parsed.id;

        if (!resolvedId && parsed.name) {
            const listData = await makeDoitRequest<LabelsResponse>(`${LABELS_BASE_URL}?maxResults=200`, token, {
                method: "GET",
                customerContext,
            });
            const items = listData?.labels ?? [];
            const result = matchByName(items, parsed.name);
            if ("error" in result) return createErrorResponse(result.error);
            // (multiple match case now handled as error by matchByName)
            resolvedId = result.resolved;
        }

        const url = `${LABELS_BASE_URL}/${encodeURIComponent(resolvedId as string)}`;
        const data = await makeDoitRequest<Label>(url, token, { method: "GET", customerContext });
        if (!data) {
            return createErrorResponse("Failed to retrieve label");
        }
        return createSuccessResponse(JSON.stringify(data, null, 2));
    } catch (error) {
        if (error instanceof z.ZodError) return createErrorResponse(formatZodError(error));
        return handleGeneralError(error, "handling get label request");
    }
}
