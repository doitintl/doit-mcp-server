import { z } from "zod";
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

export const ALLOCATIONS_URL = `${DOIT_API_BASE}/analytics/v1/allocations`;

export const GetAllocationArgumentsSchema = z
    .object({
        id: z.string().optional().describe("The ID of the allocation to retrieve."),
        name: z
            .string()
            .optional()
            .describe(
                "Case-insensitive substring search of only the first 200 allocations. Multiple matches return an ambiguity error listing names; id takes precedence."
            ),
    })
    .refine((d) => d.id || d.name, { message: "Either id or name must be provided." });

// Interfaces
export interface AllocationComponent {
    key: string;
    type: string;
    values: string[];
    inverse?: boolean;
    includeNull?: boolean;
    caseInsensitive?: boolean;
    mode: string;
}

export interface AllocationRule {
    components: AllocationComponent[];
    formula: string;
}

export interface AllocationListItem {
    id: string;
    name: string;
    owner: string;
    type: string;
    allocationType: "single" | "multiple";
    createTime: number;
    updateTime: number;
    urlUI: string;
}

export interface AllocationGroupRule {
    id: string;
    name: string;
    owner: string;
    description: string;
    type: string;
    createTime: number;
    updateTime: number;
}

export interface AllocationDetails {
    id: string;
    name: string;
    description: string;
    type: string;
    allocationType: "single" | "multiple";
    createTime: number;
    updateTime: number;
    anomalyDetection?: boolean;
    rule?: AllocationRule;
    rules?: AllocationGroupRule[];
    unallocatedCosts?: string | null;
}

export interface AllocationsResponse {
    pageToken?: string | null;
    allocations: AllocationListItem[];
}

// Tool metadata
export const getAllocationTool = {
    name: "get_allocation",
    title: "Get allocation",
    coversEndpoint: "get:/analytics/v1/allocations/{id}",
    description:
        "Use this when the user wants to view details of a specific cost allocation. Accepts either the allocation ID or a case-insensitive partial name. Name lookup searches only the first 200 allocations; multiple matches return an error listing names, and id takes precedence. Do NOT use this for listing all allocations (use list_allocations) or running queries (use run_query).",
    inputSchema: zodToMcpInputSchema(GetAllocationArgumentsSchema),
    annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true,
    },
    _meta: {
        "openai/toolInvocation/invoking": "Loading allocation...",
        "openai/toolInvocation/invoked": "Allocation loaded",
    },
    securitySchemes: [{ type: "oauth2", scopes: ["read_data"] }],
};

// Handle get allocation request
export async function handleGetAllocationRequest(args: any, token: string) {
    try {
        const parsed = GetAllocationArgumentsSchema.parse(args);
        const { customerContext } = args;
        let resolvedId = parsed.id;

        if (!resolvedId && parsed.name) {
            const listData = await makeDoitRequest<AllocationsResponse>(`${ALLOCATIONS_URL}?maxResults=200`, token, {
                method: "GET",
                customerContext,
            });
            const items = listData?.allocations ?? [];
            const result = matchByName(items, parsed.name);
            if ("error" in result) return createErrorResponse(result.error);
            // (multiple match case now handled as error by matchByName)
            resolvedId = result.resolved;
        }

        const allocationUrl = `${ALLOCATIONS_URL}/${encodeURIComponent(resolvedId as string)}`;

        try {
            const allocationData = await makeDoitRequest<AllocationDetails>(allocationUrl, token, {
                method: "GET",
                customerContext,
            });

            if (!allocationData) {
                return createErrorResponse("Failed to retrieve allocation data");
            }

            // Format the response
            const formattedAllocation = {
                id: allocationData.id,
                name: allocationData.name,
                description: allocationData.description,
                type: allocationData.type,
                allocationType: allocationData.allocationType,
                createTime: allocationData.createTime,
                updateTime: allocationData.updateTime,
                anomalyDetection: allocationData.anomalyDetection,
                rule: allocationData.rule,
                rules: allocationData.rules,
                unallocatedCosts: allocationData.unallocatedCosts,
            };

            return createSuccessResponse(JSON.stringify(formattedAllocation, null, 2));
        } catch (error) {
            return handleGeneralError(error, "making DoiT API request");
        }
    } catch (error) {
        if (error instanceof z.ZodError) {
            return createErrorResponse(formatZodError(error));
        }
        return handleGeneralError(error, "handling allocation request");
    }
}
