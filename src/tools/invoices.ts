import { z } from "zod";
import { zodToMcpInputSchema } from "../utils/schemaHelpers.js";
import {
    createErrorResponse,
    createSuccessResponse,
    DOIT_API_BASE,
    formatDate,
    handleGeneralError,
    makeDoitRequest,
} from "../utils/util.js";

export const INVOICES_BASE_URL = `${DOIT_API_BASE}/billing/v1/invoices`;

// Invoice interface matching the API response
export interface Invoice {
    id: string;
    invoiceDate: number;
    platform: string;
    dueDate: number;
    status: string;
    totalAmount: number;
    balanceAmount: number;
    currency: string;
    url: string;
}

// Arguments schema for getting a single invoice
export const GetInvoiceArgumentsSchema = z.object({
    id: z.string().describe("The ID of the invoice to retrieve."),
});

// Tool definition for getting a single invoice
export const getInvoiceTool = {
    name: "get_invoice",
    title: "Get invoice",
    coversEndpoint: "get:/billing/v1/invoices/{id}",
    description:
        "Use this when the user wants to view details of a specific invoice by its ID. Returns full invoice data including line items and status. Do NOT use this for listing all invoices (use list_invoices) or cost analysis (use run_query).",
    inputSchema: zodToMcpInputSchema(GetInvoiceArgumentsSchema),
    annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true,
    },
    _meta: {
        "openai/toolInvocation/invoking": "Loading invoice details...",
        "openai/toolInvocation/invoked": "Invoice details loaded",
    },
    securitySchemes: [{ type: "oauth2", scopes: ["read_data"] }],
};

// Handler for the tool
export async function handleGetInvoiceRequest(args: any, token: string) {
    try {
        const { customerContext } = args;
        if (!args.id) {
            return createErrorResponse("Invoice ID is required");
        }
        const url = `${INVOICES_BASE_URL}/${encodeURIComponent(args.id)}`;
        const data: Invoice | null = await makeDoitRequest<Invoice>(url, token, {
            appendParams: true,
            customerContext,
        });
        if (!data) {
            return createErrorResponse("Failed to fetch invoice: No data returned");
        }
        // Format invoiceDate and dueDate
        const formattedData = {
            ...data,
            invoiceDateFormatted: formatDate(data.invoiceDate),
            dueDateFormatted: formatDate(data.dueDate),
        };
        return createSuccessResponse(JSON.stringify(formattedData));
    } catch (error) {
        return handleGeneralError(error, "retrieving invoice");
    }
}
