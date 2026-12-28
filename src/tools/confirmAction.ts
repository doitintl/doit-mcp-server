import { z } from "zod";
import type { ApprovalStore } from "../utils/approval.js";
import { zodToMcpInputSchema } from "../utils/schemaHelpers.js";
import { createErrorResponse, formatZodError, handleGeneralError } from "../utils/util.js";

export const ConfirmActionArgumentsSchema = z.object({
    approvalToken: z
        .string()
        .min(1, "approvalToken is required and cannot be empty.")
        .describe(
            "The one-time, user-bound approval token returned by a staged write-gated call. Expires after five minutes. Exactly as received, no quoting changes."
        ),
});

/**
 * The "gate" tool. Annotated `destructiveHint: true` because this is the call that actually
 * performs the staged write: the original tool call only returned `status: "approval_required"`
 * with a summary, and the gated calls are operations that cannot be undone through the API.
 * Directory listings (e.g. the Claude Connectors Directory) also require every tool to
 * set `readOnlyHint` or `destructiveHint` to true, and this tool is not read-only.
 *
 * This tool should never be called without a prior write-action staging call.
 */
export const confirmActionTool = {
    name: "confirm_action",
    title: "Confirm pending action",
    coversEndpoint: null,
    description:
        "Runs a delete or another write that needs approval, which another " +
        'tool staged and returned as `status: "approval_required"` with a summary and a ' +
        "one-time approval token. Intended for use after the user has seen that summary and " +
        "approved it; a request made before the summary was shown is not approval. It runs " +
        "exactly the saved request, including its customer scope, and returns that operation's own " +
        "result or error. A token that is never confirmed expires after 5 minutes, and the staged action does not run. " +
        "The token is bound to the authenticated caller and must match exactly; a different caller cannot run the action. A token runs at most once, even if execution fails.",
    inputSchema: zodToMcpInputSchema(ConfirmActionArgumentsSchema),
    annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        openWorldHint: true,
    },
    _meta: {
        "openai/toolInvocation/invoking": "Confirming action...",
        "openai/toolInvocation/invoked": "Action confirmed",
    },
    securitySchemes: [{ type: "oauth2", scopes: ["read_data", "write_data"] }],
};

/**
 * Runs a previously-staged write-gated tool, identified by `approvalToken`. The caller supplies
 * `runOriginal` so this module does not have to depend on the full dispatch switch in
 * `toolsHandler.ts` — this keeps the wiring direction one-way and avoids a cycle.
 */
export async function handleConfirmActionRequest(
    args: any,
    apiToken: string,
    userKey: string,
    store: ApprovalStore,
    runOriginal: (toolName: string, args: any, apiToken: string) => Promise<any>
): Promise<any> {
    try {
        const { approvalToken } = ConfirmActionArgumentsSchema.parse(args);
        const pending = await store.consume(approvalToken, userKey);
        if (!pending) {
            return createErrorResponse(
                "Approval token unknown or expired. Re-issue the original tool call to get a fresh token."
            );
        }
        return await runOriginal(pending.toolName, pending.args, apiToken);
    } catch (error) {
        if (error instanceof z.ZodError) return createErrorResponse(formatZodError(error));
        return handleGeneralError(error, "handling confirm_action request");
    }
}
