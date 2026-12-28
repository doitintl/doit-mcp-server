import { randomUUID } from "node:crypto";
import { createSuccessResponse } from "./util.js";

/**
 * Represents a write-gated tool call that has been staged but not yet executed.
 * The original tool handler is re-invoked only after the matching approval token
 * is consumed via the `confirm_action` tool.
 */
export interface PendingAction {
    toolName: string;
    args: any;
    /**
     * Identity the approval is bound to. On stdio this is a constant (single-user process);
     * a multi-user consumer derives it from the authenticated user. Never a session id and
     * never client-supplied.
     */
    userKey: string;
    /** Unix millis when this pending action stops being valid. */
    expiresAt: number;
}

/**
 * Storage interface for pending write-gated actions. stdio uses the in-memory store below; a
 * consumer that may stage and confirm in different processes supplies durable storage, so
 * tokens survive between the stage and confirm round-trips.
 */
export interface ApprovalStore {
    stash(token: string, pending: PendingAction): Promise<void>;
    /**
     * Looks up and removes the pending action iff the token exists, is unexpired, and the
     * supplied `userKey` matches. Returns null otherwise. Always single-use: the row is
     * deleted whether we return it, it was expired, or the user key mismatched.
     */
    consume(token: string, userKey: string): Promise<PendingAction | null>;
}

/** Default TTL for pending approval tokens: 5 minutes. */
export const APPROVAL_TTL_MS = 5 * 60 * 1000;

/**
 * Appended to the description of every write-gated tool, so the advertised contract matches the
 * two-step behaviour enforced by `executeToolHandler`. Kept next to the TTL it states.
 */
export const APPROVAL_GATED_DESCRIPTION =
    "Two-step: a call with valid arguments that needs approval changes nothing. It returns " +
    '`status: "approval_required"` with a summary of the exact request and a one-time ' +
    "`approvalToken`. The saved request runs only when `confirm_action` is called with that " +
    `token after the user approves the summary. The token is bound to the caller and expires after ${APPROVAL_TTL_MS / 60_000} minutes.`;

/** Returned instead of running a write-gated tool when no approval store or identity is wired. */
export const APPROVAL_UNAVAILABLE_MESSAGE =
    "This action requires user approval, but approval is unavailable for this connection, so nothing was staged or run.";

/**
 * In-memory `ApprovalStore` used by the stdio transport. Safe for single-process use only;
 * it is not shared across processes.
 */
export class MemoryApprovalStore implements ApprovalStore {
    private readonly map = new Map<string, PendingAction>();

    async stash(token: string, pending: PendingAction): Promise<void> {
        this.sweep();
        this.map.set(token, pending);
    }

    async consume(token: string, userKey: string): Promise<PendingAction | null> {
        this.sweep();
        const p = this.map.get(token);
        if (!p) return null;
        // Always evict on lookup, even on mismatch, to avoid leaking a valid token
        // across identities on subsequent attempts.
        this.map.delete(token);
        if (p.userKey !== userKey || p.expiresAt < Date.now()) return null;
        return p;
    }

    /** Visible for tests. */
    size(): number {
        return this.map.size;
    }

    private sweep(): void {
        const now = Date.now();
        for (const [k, v] of this.map) {
            if (v.expiresAt < now) this.map.delete(k);
        }
    }
}

/**
 * Generates an unguessable one-time approval token.
 *
 * Imported from `node:crypto` so it works on Node 18 (where the Web Crypto global
 * is not yet exposed by default) and in runtimes that provide Node compatibility.
 */
export function mintApprovalToken(): string {
    return randomUUID();
}

/**
 * Builds the structured response returned to the LLM when a write-gated tool has been
 * staged but not yet executed. The `summary` is what the user approves; `confirm_action`
 * with `approvalToken` then runs the staged call.
 */
export function buildApprovalResponse(token: string, summary: string) {
    const next = [
        "This action has not run, and the user has not seen this summary yet.",
        "Asking for the action earlier does not count as approval of this summary.",
        `confirm_action with { approvalToken: "${token}" } runs it once the user has seen`,
        "the summary and approved it.",
        "An unconfirmed token expires on its own.",
    ].join(" ");

    return createSuccessResponse(
        JSON.stringify(
            {
                status: "approval_required",
                approvalToken: token,
                summary,
                next,
            },
            null,
            2
        )
    );
}
