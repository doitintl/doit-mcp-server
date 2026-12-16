import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { generateTools } from "../../tools/generated/generateTools.js";
import { loadGeneratedToolsSpec } from "../../tools/generated/loadSpec.js";
import type { GeneratedTool } from "../../tools/generated/types.js";
import { COVERED_ENDPOINTS } from "../../tools/handWrittenTools.js";
import { MemoryApprovalStore } from "../approval.js";
import { executeToolHandler } from "../toolsHandler.js";
import { makeDoitRequest } from "../util.js";

// Mock the underlying HTTP layer so "running" a write-gated tool never actually
// hits the DoiT API. We only want to assert that the approval gate keeps us from
// reaching the handler's API call on an un-confirmed write-gated tool.
vi.mock("../util.js", async (importOriginal) => {
    const actual = await importOriginal<typeof import("../util.js")>();
    return { ...actual, makeDoitRequest: vi.fn().mockResolvedValue({ ok: true }) };
});

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(makeDoitRequest).mockClear();
});

afterEach(() => {
    vi.resetAllMocks();
    vi.restoreAllMocks();
});

describe("executeToolHandler approval gate", () => {
    const apiToken = "fake-api-token";
    const userKey = "stdio-local";

    // Args that pass create_ticket's Zod schema (all six ticket fields required).
    const validTicketArgs = {
        ticket: {
            body: "Need help with billing.",
            created: "2026-04-22T00:00:00Z",
            platform: "amazon_web_services",
            product: "billing",
            severity: "high",
            subject: "Billing question",
        },
    } as const;

    const deleteWidgetTool: GeneratedTool = {
        name: "delete_widget",
        description: "Deletes a widget.",
        zodSchema: z.object({ id: z.string(), customerContext: z.string().optional() }),
        metadata: {
            method: "delete",
            pathTemplate: "/widgets/{id}",
            pathParams: ["id"],
            queryParams: ["customerContext"],
            headerParams: [],
            bodyEncoding: "json",
            multipartFileFields: [],
        },
        annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
        securitySchemes: [{ type: "oauth2", scopes: ["read_data", "write_data"] }],
        summary: (args) => `Delete a widget (id=${JSON.stringify(String(args.id))}).`,
    };
    const createWidgetTool: GeneratedTool = {
        ...deleteWidgetTool,
        name: "create_widget",
        metadata: { ...deleteWidgetTool.metadata, method: "post", pathTemplate: "/widgets", pathParams: [] },
        summary: undefined,
    };
    const generatedTools = new Map<string, GeneratedTool>([
        [deleteWidgetTool.name, deleteWidgetTool],
        [createWidgetTool.name, createWidgetTool],
    ]);

    it("generated DELETE tools return approval_required without calling the API on the first call", async () => {
        const approvalStore = new MemoryApprovalStore();
        const response = await executeToolHandler("delete_widget", { id: "w-1" }, apiToken, {
            userKey,
            approvalStore,
            generatedTools,
        });

        const parsed = JSON.parse(response.content[0].text);
        expect(parsed.status).toBe("approval_required");
        expect(parsed.approvalToken).toMatch(/^[0-9a-f-]{36}$/);
        expect(parsed.summary).toBe('Delete a widget (id="w-1").');
        expect(makeDoitRequest).not.toHaveBeenCalled();
        expect(approvalStore.size()).toBe(1);
    });

    it("a generated DELETE whose path param would resolve to a sibling endpoint mints no approval", async () => {
        const approvalStore = new MemoryApprovalStore();
        const specTools = new Map(
            generateTools(loadGeneratedToolsSpec(), COVERED_ENDPOINTS).map((tool) => [tool.name, tool])
        );
        const response = await executeToolHandler(
            "delete_user_geographic_access_scope",
            { targetCustomerId: "T", userId: ".." },
            apiToken,
            { userKey, approvalStore, generatedTools: specTools }
        );

        expect(response.isError).toBe(true);
        expect(response.content[0].text).toContain("userId");
        expect(approvalStore.size()).toBe(0);
        expect(makeDoitRequest).not.toHaveBeenCalled();
    });

    it("confirm_action with a valid token runs the staged DELETE exactly once", async () => {
        const approvalStore = new MemoryApprovalStore();
        const first = await executeToolHandler("delete_widget", { id: "w-1" }, apiToken, {
            userKey,
            approvalStore,
            generatedTools,
        });
        const { approvalToken } = JSON.parse(first.content[0].text);

        await executeToolHandler("confirm_action", { approvalToken: approvalToken }, apiToken, {
            userKey,
            approvalStore,
            generatedTools,
        });

        expect(makeDoitRequest).toHaveBeenCalledTimes(1);
        expect(makeDoitRequest).toHaveBeenCalledWith(
            expect.stringContaining("/widgets/w-1"),
            apiToken,
            expect.objectContaining({ method: "DELETE" })
        );
        expect(approvalStore.size()).toBe(0);
    });

    it("two un-confirmed DELETE calls mint two distinct tokens", async () => {
        const approvalStore = new MemoryApprovalStore();
        const r1 = await executeToolHandler("delete_widget", { id: "w-1" }, apiToken, {
            userKey,
            approvalStore,
            generatedTools,
        });
        const r2 = await executeToolHandler("delete_widget", { id: "w-1" }, apiToken, {
            userKey,
            approvalStore,
            generatedTools,
        });

        const t1 = JSON.parse(r1.content[0].text).approvalToken;
        const t2 = JSON.parse(r2.content[0].text).approvalToken;
        expect(t1).not.toBe(t2);
        expect(approvalStore.size()).toBe(2);
    });

    it("generated non-DELETE tools run directly without an approval envelope", async () => {
        const approvalStore = new MemoryApprovalStore();
        const response = await executeToolHandler("create_widget", { id: "w-1" }, apiToken, {
            userKey,
            approvalStore,
            generatedTools,
        });

        expect(String(response.content[0].text)).not.toContain("approval_required");
        expect(makeDoitRequest).toHaveBeenCalledTimes(1);
        expect(makeDoitRequest).toHaveBeenCalledWith(
            expect.stringContaining("/widgets"),
            apiToken,
            expect.objectContaining({ method: "POST" })
        );
        expect(approvalStore.size()).toBe(0);
    });

    it("without userKey/approvalStore non-gated tools still run", async () => {
        vi.mocked(makeDoitRequest).mockResolvedValue({ id: "ticket-new-1" });

        await executeToolHandler("create_ticket", validTicketArgs, apiToken, {});

        expect(makeDoitRequest).toHaveBeenCalledTimes(1);
    });

    it.each([
        ["no approval store", { userKey }],
        ["no user key", { approvalStore: new MemoryApprovalStore() }],
        ["an empty user key", { userKey: "", approvalStore: new MemoryApprovalStore() }],
    ])("a gated DELETE fails closed with %s: nothing is staged or sent", async (_label, gate) => {
        const response = await executeToolHandler("delete_widget", { id: "w-1" }, apiToken, {
            ...gate,
            generatedTools,
        });

        expect(response.isError).toBe(true);
        expect(response.content[0].text).toContain("approval is unavailable");
        expect(makeDoitRequest).not.toHaveBeenCalled();
        if (gate.approvalStore) expect(gate.approvalStore.size()).toBe(0);
    });

    it("confirm_action fails closed without an approval store", async () => {
        const response = await executeToolHandler("confirm_action", { approvalToken: "t" }, apiToken, {
            userKey,
            generatedTools,
        });

        expect(response.isError).toBe(true);
        expect(response.content[0].text).toContain("approval is unavailable");
        expect(makeDoitRequest).not.toHaveBeenCalled();
    });

    it("confirm_action runs the exact saved args and adapts the result under the staged tool's name", async () => {
        const approvalStore = new MemoryApprovalStore();
        const convertResponse = vi.fn((response: any, toolName: string) => ({ ...response, adaptedAs: toolName }));
        const first = await executeToolHandler("delete_widget", { id: "w-1", customerContext: "cust-a" }, apiToken, {
            userKey,
            approvalStore,
            generatedTools,
            convertResponse,
        });
        expect(convertResponse).not.toHaveBeenCalled();

        // Arguments sent with confirm_action (another target, another customer) are ignored.
        const confirmed = await executeToolHandler(
            "confirm_action",
            { approvalToken: JSON.parse(first.content[0].text).approvalToken, id: "w-2", customerContext: "cust-b" },
            apiToken,
            { userKey, approvalStore, generatedTools, convertResponse }
        );

        expect(makeDoitRequest).toHaveBeenCalledTimes(1);
        const [url, , init] = vi.mocked(makeDoitRequest).mock.calls[0];
        expect(url).toContain("/widgets/w-1");
        expect(url).toContain("customerContext=cust-a");
        expect(init).toMatchObject({ method: "DELETE", customerContext: "cust-a" });
        expect(convertResponse).toHaveBeenCalledWith(expect.anything(), "delete_widget");
        expect(confirmed.adaptedAs).toBe("delete_widget");
    });

    it("a staged action is rejected after its TTL and for another user key", async () => {
        vi.useFakeTimers();
        try {
            const approvalStore = new MemoryApprovalStore();
            const stage = async () =>
                JSON.parse(
                    (
                        await executeToolHandler("delete_widget", { id: "w-1" }, apiToken, {
                            userKey,
                            approvalStore,
                            generatedTools,
                        })
                    ).content[0].text
                ).approvalToken;

            const expired = await stage();
            vi.advanceTimersByTime(5 * 60 * 1000 + 1);
            const late = await executeToolHandler("confirm_action", { approvalToken: expired }, apiToken, {
                userKey,
                approvalStore,
                generatedTools,
            });

            const foreign = await stage();
            const otherUser = await executeToolHandler("confirm_action", { approvalToken: foreign }, apiToken, {
                userKey: "someone-else",
                approvalStore,
                generatedTools,
            });
            // The mismatched attempt consumed the token, so the owner cannot replay it either.
            const owner = await executeToolHandler("confirm_action", { approvalToken: foreign }, apiToken, {
                userKey,
                approvalStore,
                generatedTools,
            });

            for (const result of [late, otherUser, owner]) {
                expect(result.content[0].text).toContain("Approval token unknown or expired");
            }
            expect(makeDoitRequest).not.toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });

    it("confirm_action with an unknown token returns a clean error (no throw)", async () => {
        const approvalStore = new MemoryApprovalStore();
        const response = await executeToolHandler(
            "confirm_action",
            { approvalToken: "00000000-0000-0000-0000-000000000000" },
            apiToken,
            { userKey, approvalStore }
        );

        expect(makeDoitRequest).not.toHaveBeenCalled();
        expect(response.content[0].text).toContain("Approval token unknown or expired");
    });

    it("create_ticket runs directly — hand-written writes are not gated by default", async () => {
        // Locks in the disabled-approval behavior: even with both userKey and approvalStore
        // supplied (i.e. the gate would fire if `create_ticket` were registered), we expect
        // the handler to call the DoiT API directly and return the API response — not an
        // `approval_required` envelope. Re-enabling the WRITE_GATED_SUMMARIES entry in
        // `src/utils/toolsHandler.ts` should make this test fail; that's intentional.
        const { makeDoitRequest } = await import("../util.js");
        (makeDoitRequest as unknown as ReturnType<typeof vi.fn>).mockClear();
        (makeDoitRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "ticket-new-1" });

        const approvalStore = new MemoryApprovalStore();
        const response = await executeToolHandler("create_ticket", validTicketArgs, apiToken, {
            userKey,
            approvalStore,
        });

        expect(makeDoitRequest).toHaveBeenCalledTimes(1);
        const parsed = JSON.parse(response.content[0].text);
        expect(parsed.status).not.toBe("approval_required");
        expect(parsed.approvalToken).toBeUndefined();
        expect(approvalStore.size()).toBe(0);
    });

    it("non-gated tools pass through even with the gate enabled", async () => {
        const { makeDoitRequest } = await import("../util.js");
        (makeDoitRequest as unknown as ReturnType<typeof vi.fn>).mockClear();
        (makeDoitRequest as any).mockResolvedValue({ budgets: [], rowCount: 0 });

        const approvalStore = new MemoryApprovalStore();
        const response = await executeToolHandler("list_budgets", {}, apiToken, { userKey, approvalStore });

        expect(makeDoitRequest).toHaveBeenCalledTimes(1);
        expect(response.content[0].text).toContain("budgets");
    });

    it("gates remove_cloud_connection behind approval_required and rejects traversal connectionIds before stashing", async () => {
        vi.mocked(makeDoitRequest).mockClear();
        const approvalStore = new MemoryApprovalStore();
        const removeArgs = {
            provider: "aws",
            connectionId: "aws-conn-1",
            expectedEtag: '"2.abc"',
            cleanupScope: "doit_only",
            customerContext: "cust-42",
        };

        const bad = await executeToolHandler(
            "remove_cloud_connection",
            { ...removeArgs, connectionId: "%2e%2e" },
            apiToken,
            { userKey, approvalStore }
        );
        expect(bad.isError).toBe(true);
        expect(approvalStore.size()).toBe(0);
        expect(makeDoitRequest).not.toHaveBeenCalled();

        const staged = await executeToolHandler("remove_cloud_connection", removeArgs, apiToken, {
            userKey,
            approvalStore,
        });
        const envelope = JSON.parse(staged.content[0].text);
        expect(envelope.status).toBe("approval_required");
        expect(envelope.summary).toContain('provider="aws"');
        expect(envelope.summary).toContain('connectionId="aws-conn-1"');
        expect(envelope.summary).toContain('cleanupScope="doit_only"');
        expect(envelope.summary).toContain("for customer cust-42");
        expect(envelope.summary).toContain(
            "DELETE /onboarding/v2/cloud-connect/aws/accounts/aws-conn-1?cleanupScope=doit_only."
        );
        expect(makeDoitRequest).not.toHaveBeenCalled();

        vi.mocked(makeDoitRequest).mockResolvedValueOnce(null);
        const confirmed = await executeToolHandler(
            "confirm_action",
            { approvalToken: envelope.approvalToken },
            apiToken,
            { userKey, approvalStore }
        );
        expect(confirmed.isError).not.toBe(true);
        expect(makeDoitRequest).toHaveBeenCalledTimes(1);
    });

    it("snapshots active CUSTOMER_CONTEXT at stage time so confirm_action runs against the approved customer", async () => {
        vi.mocked(makeDoitRequest).mockClear();
        const approvalStore = new MemoryApprovalStore();
        const realGenerated = new Map(
            generateTools(loadGeneratedToolsSpec(), COVERED_ENDPOINTS).map((tool) => [tool.name, tool])
        );
        const originalCustomerContext = process.env.CUSTOMER_CONTEXT;
        process.env.CUSTOMER_CONTEXT = "cust-staged";
        try {
            const staged = await executeToolHandler("delete_alert", { id: "alert-1" }, apiToken, {
                userKey,
                approvalStore,
                generatedTools: realGenerated,
            });
            const envelope = JSON.parse(staged.content[0].text);
            expect(envelope.summary).toContain("for customer cust-staged");

            process.env.CUSTOMER_CONTEXT = "cust-switched";
            await executeToolHandler("confirm_action", { approvalToken: envelope.approvalToken }, apiToken, {
                userKey,
                approvalStore,
                generatedTools: realGenerated,
            });

            expect(makeDoitRequest).toHaveBeenCalledWith(
                expect.stringContaining("customerContext=cust-staged"),
                apiToken,
                expect.objectContaining({ customerContext: "cust-staged" })
            );
        } finally {
            if (originalCustomerContext === undefined) delete process.env.CUSTOMER_CONTEXT;
            else process.env.CUSTOMER_CONTEXT = originalCustomerContext;
        }
    });

    it("normalizes non-string customerContext during remove_cloud_connection staging so confirmed scope matches summary", async () => {
        vi.mocked(makeDoitRequest).mockClear();
        const approvalStore = new MemoryApprovalStore();
        const originalCustomerContext = process.env.CUSTOMER_CONTEXT;
        process.env.CUSTOMER_CONTEXT = "cust-env";
        try {
            const staged = await executeToolHandler(
                "remove_cloud_connection",
                {
                    provider: "aws",
                    connectionId: "aws-conn-1",
                    expectedEtag: '"2.abc"',
                    cleanupScope: "doit_only",
                    customerContext: 123,
                },
                apiToken,
                { userKey, approvalStore }
            );
            const envelope = JSON.parse(staged.content[0].text);
            expect(envelope.summary).toContain("for customer cust-env");

            delete process.env.CUSTOMER_CONTEXT;
            vi.mocked(makeDoitRequest).mockResolvedValueOnce(null);
            await executeToolHandler("confirm_action", { approvalToken: envelope.approvalToken }, apiToken, {
                userKey,
                approvalStore,
            });

            expect(makeDoitRequest).toHaveBeenCalledWith(
                expect.stringContaining("/onboarding/v2/cloud-connect/aws/accounts/aws-conn-1"),
                apiToken,
                expect.objectContaining({ customerContext: "cust-env" })
            );
        } finally {
            if (originalCustomerContext === undefined) delete process.env.CUSTOMER_CONTEXT;
            else process.env.CUSTOMER_CONTEXT = originalCustomerContext;
        }
    });
});

describe("save_composer_recipe approval gate", () => {
    const apiToken = "fake-api-token";
    const userKey = "stdio-local";
    const recipe = {
        title: "EC2 instance inventory",
        severity: "low",
        pillar: ["Operations"],
        provider: "aws",
        issuedResource: "node-1",
        query: {
            "node-1": {
                id: "node-1",
                title: "AWS EC2 Instance #1",
                resourceClass: "awsEC2Instance",
                filtersGroups: { id: 1, operator: "and", childrenGroups: [] },
                properties: {},
                comparisons: {},
                relations: {},
                arrayParentToContainsCondition: {},
            },
        },
    };
    const saveArgs = { recipe, isPublic: false, customerContext: "customer-a" };

    async function stageSave(approvalStore: MemoryApprovalStore) {
        const staged = await executeToolHandler("save_composer_recipe", saveArgs, apiToken, {
            userKey,
            approvalStore,
        });
        return JSON.parse(staged.content[0].text);
    }

    it("stages a readable approval without calling the API", async () => {
        const approvalStore = new MemoryApprovalStore();

        const envelope = await stageSave(approvalStore);

        expect(envelope.status).toBe("approval_required");
        expect(envelope.summary).toContain('Save Composer recipe: "EC2 instance inventory"');
        expect(envelope.summary).toContain("other providers scan on the next run");
        expect(makeDoitRequest).not.toHaveBeenCalled();
        expect(approvalStore.size()).toBe(1);
    });

    it.each([
        ["no approval store", { userKey }],
        ["no user key", { approvalStore: new MemoryApprovalStore() }],
        ["an empty user key", { userKey: "", approvalStore: new MemoryApprovalStore() }],
    ])("fails closed with %s", async (_label, gate) => {
        const response = await executeToolHandler("save_composer_recipe", saveArgs, apiToken, gate);

        expect(response.isError).toBe(true);
        expect(response.content[0].text).toContain("approval is unavailable");
        expect(makeDoitRequest).not.toHaveBeenCalled();
        if (gate.approvalStore) expect(gate.approvalStore.size()).toBe(0);
    });

    it("sends exactly the staged recipe once and refuses token reuse", async () => {
        const approvalStore = new MemoryApprovalStore();
        const envelope = await stageSave(approvalStore);
        vi.mocked(makeDoitRequest).mockResolvedValue({ recipeId: 321 });

        const confirmed = await executeToolHandler(
            "confirm_action",
            {
                approvalToken: envelope.approvalToken,
                recipe: { query: {} },
                customerContext: "customer-b",
            },
            apiToken,
            { userKey, approvalStore }
        );
        const replayed = await executeToolHandler(
            "confirm_action",
            { approvalToken: envelope.approvalToken },
            apiToken,
            { userKey, approvalStore }
        );

        expect(confirmed.isError).toBeUndefined();
        expect(makeDoitRequest).toHaveBeenCalledTimes(1);
        const [, , request] = vi.mocked(makeDoitRequest).mock.calls[0];
        expect(request?.body).toEqual({ recipe, isPublic: false });
        expect(request?.customerContext).toBe("customer-a");
        expect(replayed.content[0].text).toContain("Approval token unknown or expired");
    });

    it("refuses an expired token without saving", async () => {
        vi.useFakeTimers();

        try {
            const approvalStore = new MemoryApprovalStore();
            const envelope = await stageSave(approvalStore);
            vi.advanceTimersByTime(5 * 60 * 1000 + 1);

            const confirmed = await executeToolHandler(
                "confirm_action",
                { approvalToken: envelope.approvalToken },
                apiToken,
                { userKey, approvalStore }
            );

            expect(confirmed.content[0].text).toContain("Approval token unknown or expired");
            expect(makeDoitRequest).not.toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });

    it("refuses another user's token and burns it before the owner can save", async () => {
        const approvalStore = new MemoryApprovalStore();
        const envelope = await stageSave(approvalStore);

        const otherUser = await executeToolHandler(
            "confirm_action",
            { approvalToken: envelope.approvalToken },
            apiToken,
            { userKey: "another-user", approvalStore }
        );
        const ownerConfirmation = { approvalToken: envelope.approvalToken };
        const owner = await executeToolHandler("confirm_action", ownerConfirmation, apiToken, {
            userKey,
            approvalStore,
        });

        expect(otherUser.content[0].text).toContain("Approval token unknown or expired");
        expect(owner.content[0].text).toContain("Approval token unknown or expired");
        expect(makeDoitRequest).not.toHaveBeenCalled();
    });
});
