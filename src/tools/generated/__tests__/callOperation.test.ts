import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { DOIT_API_BASE, makeDoitRequest } from "../../../utils/util.js";
import { handleGeneratedOperationRequest } from "../callOperation.js";
import type { GeneratedTool } from "../types.js";

vi.mock("../../../utils/util.js", async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        makeDoitRequest: vi.fn(),
    };
});

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
    vi.resetAllMocks();
    vi.restoreAllMocks();
});

function buildTool(overrides: Partial<GeneratedTool> = {}): GeneratedTool {
    return {
        name: "get_widget",
        description: "Get a widget",
        zodSchema: z.object({ id: z.string(), pageToken: z.string().optional() }),
        metadata: {
            method: "get",
            pathTemplate: "/widgets/{id}",
            pathParams: ["id"],
            queryParams: ["pageToken"],
            headerParams: [],
            bodyEncoding: "json",
            multipartFileFields: [],
        },
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
            openWorldHint: true,
        },
        securitySchemes: [{ type: "oauth2", scopes: ["read_data"] }],
        ...overrides,
    };
}

describe("handleGeneratedOperationRequest", () => {
    const mockToken = "fake-token";

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("substitutes path params and appends query params", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue("{}");

        await handleGeneratedOperationRequest(buildTool(), { id: "abc", pageToken: "p1" }, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(
            `${DOIT_API_BASE}/widgets/abc?pageToken=p1`,
            mockToken,
            expect.objectContaining({
                method: "GET",
                appendParams: false,
                parseAs: "text",
            })
        );
    });

    it("appends customerContext as a query param when provided", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue("{}");

        await handleGeneratedOperationRequest(buildTool(), { id: "abc", customerContext: "cust-1" }, mockToken);

        const [url] = (makeDoitRequest as vi.Mock).mock.calls[0];
        expect(url).toContain("customerContext=cust-1");
    });

    it("passes customerContext to makeDoitRequest so it is also sent as the tenant header", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue("{}");

        await handleGeneratedOperationRequest(buildTool(), { id: "abc", customerContext: "cust-1" }, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(
            expect.any(String),
            mockToken,
            expect.objectContaining({ customerContext: "cust-1" })
        );
    });

    it("passes the CUSTOMER_CONTEXT env fallback to makeDoitRequest", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue("{}");
        const original = process.env.CUSTOMER_CONTEXT;
        process.env.CUSTOMER_CONTEXT = "env-cust";

        try {
            await handleGeneratedOperationRequest(buildTool(), { id: "abc" }, mockToken);
        } finally {
            if (original === undefined) delete process.env.CUSTOMER_CONTEXT;
            else process.env.CUSTOMER_CONTEXT = original;
        }

        expect(makeDoitRequest).toHaveBeenCalledWith(
            expect.any(String),
            mockToken,
            expect.objectContaining({ customerContext: "env-cust" })
        );
    });

    it("sends leftover fields as a JSON body for non-GET operations", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue("{}");
        const tool = buildTool({
            metadata: {
                method: "post",
                pathTemplate: "/widgets",
                pathParams: [],
                queryParams: [],
                headerParams: [],
                bodyEncoding: "json",
                multipartFileFields: [],
            },
            zodSchema: z.object({ name: z.string() }),
        });

        await handleGeneratedOperationRequest(tool, { name: "test" }, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(
            `${DOIT_API_BASE}/widgets`,
            mockToken,
            expect.objectContaining({ method: "POST", body: { name: "test" } })
        );
    });

    it("sends the operation's declared content type for a non-plain JSON body", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue("{}");
        const tool = buildTool({
            metadata: {
                method: "patch",
                pathTemplate: "/customers/v1/customers",
                pathParams: [],
                queryParams: [],
                headerParams: [],
                bodyEncoding: "json",
                contentType: "application/merge-patch+json",
                multipartFileFields: [],
            },
            zodSchema: z.object({ currency: z.string().optional() }),
        });

        await handleGeneratedOperationRequest(tool, { currency: "USD" }, mockToken);

        const [, , options] = (makeDoitRequest as vi.Mock).mock.calls[0];
        expect(options.body).toEqual({ currency: "USD" });
        expect(options.headers).toEqual({
            "Content-Type": "application/merge-patch+json",
        });
    });

    it("sends header params as request headers and excludes them from the body", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue("{}");
        const tool = buildTool({
            zodSchema: z.object({ id: z.string(), "Idempotency-Key": z.string() }),
            metadata: {
                method: "post",
                pathTemplate: "/widgets/{id}/actions/resend",
                pathParams: ["id"],
                queryParams: [],
                headerParams: ["Idempotency-Key"],
                bodyEncoding: "json",
                multipartFileFields: [],
            },
        });

        await handleGeneratedOperationRequest(tool, { id: "abc", "Idempotency-Key": "key-1" }, mockToken);

        const [, , options] = (makeDoitRequest as vi.Mock).mock.calls[0];
        expect(options.headers).toEqual({ "Idempotency-Key": "key-1" });
        expect(options.body).toBeUndefined();
    });

    it("builds a multipart FormData body from base64 file fields", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue("{}");
        const tool = buildTool({
            zodSchema: z.object({ file: z.string(), name: z.string() }),
            metadata: {
                method: "post",
                pathTemplate: "/uploads",
                pathParams: [],
                queryParams: [],
                headerParams: [],
                bodyEncoding: "multipart",
                multipartFileFields: ["file"],
            },
        });

        await handleGeneratedOperationRequest(
            tool,
            { file: Buffer.from("hello").toString("base64"), name: "test.txt" },
            mockToken
        );

        const [, , options] = (makeDoitRequest as vi.Mock).mock.calls[0];
        expect(options.body).toBeInstanceOf(FormData);
    });

    it("returns a validation error response for invalid args without calling the API", async () => {
        const response = await handleGeneratedOperationRequest(buildTool(), {}, mockToken);

        expect(makeDoitRequest).not.toHaveBeenCalled();
        expect(response.isError).toBe(true);
    });

    it.each(["..", ".", "", "x/../..", "..\\x", "%2e%2e", "%2E", "%252e%252e", "a%2f..%2fb", "a%5c..%5cb"])(
        "rejects path param %j instead of sending a request",
        async (value) => {
            const tool = buildTool({
                zodSchema: z.object({ targetCustomerId: z.string(), userId: z.string() }),
                metadata: {
                    method: "delete",
                    pathTemplate: "/rbac/v1/customers/{targetCustomerId}/users/{userId}/geographic-scope",
                    pathParams: ["targetCustomerId", "userId"],
                    queryParams: [],
                    headerParams: [],
                    bodyEncoding: "json",
                    multipartFileFields: [],
                },
            });

            const response = await handleGeneratedOperationRequest(
                tool,
                { targetCustomerId: "T", userId: value },
                mockToken
            );

            expect(makeDoitRequest).not.toHaveBeenCalled();
            expect(response.isError).toBe(true);
            expect(response.content[0].text).toContain("userId");
        }
    );

    it("keeps dot-containing path params that are not whole dot segments", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue("{}");

        await handleGeneratedOperationRequest(buildTool(), { id: "a..b" }, mockToken);
        await handleGeneratedOperationRequest(buildTool(), { id: "a/b" }, mockToken);

        const urls = (makeDoitRequest as vi.Mock).mock.calls.map(([url]) => url);
        expect(urls).toEqual([`${DOIT_API_BASE}/widgets/a..b`, `${DOIT_API_BASE}/widgets/a%2Fb`]);
    });

    it.each([
        ["read-only when the call skips approval", { dryRun: true }, true],
        ["a write when the call needs approval", { dryRun: false }, false],
        ["a write when the skip argument is missing", {}, false],
    ])("marks a POST as %s", async (_label, args, expectedReadOnly) => {
        (makeDoitRequest as vi.Mock).mockResolvedValue("{}");
        const { metadata } = buildTool();
        const tool = buildTool({
            zodSchema: z.object({ dryRun: z.boolean().optional() }),
            metadata: {
                ...metadata,
                method: "post",
                pathTemplate: "/widgets",
                pathParams: [],
                queryParams: ["dryRun"],
            },
            skipsApproval: ({ dryRun }) => dryRun === true,
        });

        await handleGeneratedOperationRequest(tool, args, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(
            expect.any(String),
            mockToken,
            expect.objectContaining({ readOnly: expectedReadOnly })
        );
    });

    it("surfaces a failure response when makeDoitRequest returns null", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue(null);

        const response = await handleGeneratedOperationRequest(buildTool(), { id: "abc" }, mockToken);

        expect(response.isError).toBe(true);
    });
});

describe("query defaults from overrides", () => {
    const mockToken = "token";
    const withDefault = () =>
        buildTool({
            zodSchema: z.object({ id: z.string(), maxResults: z.number().int().optional() }),
            metadata: {
                method: "get",
                pathTemplate: "/widgets/{id}",
                pathParams: ["id"],
                queryParams: ["maxResults"],
                headerParams: [],
                bodyEncoding: "json",
                multipartFileFields: [],
                queryDefaults: { maxResults: 20 },
            },
        });

    it("sends the override default when the caller omits the parameter", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue("{}");
        await handleGeneratedOperationRequest(withDefault(), { id: "abc" }, mockToken);
        expect(makeDoitRequest).toHaveBeenCalledWith(
            `${DOIT_API_BASE}/widgets/abc?maxResults=20`,
            mockToken,
            expect.any(Object)
        );
    });

    it("lets an explicit argument replace the override default", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue("{}");
        await handleGeneratedOperationRequest(withDefault(), { id: "abc", maxResults: 50 }, mockToken);
        expect(makeDoitRequest).toHaveBeenCalledWith(
            `${DOIT_API_BASE}/widgets/abc?maxResults=50`,
            mockToken,
            expect.any(Object)
        );
    });
});
