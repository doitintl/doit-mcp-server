import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TicketPlatform } from "../../common/types.js";
import { makeDoitRequest } from "../../utils/util.js";
import {
    handleCreateTicketCommentRequest,
    handleCreateTicketRequest,
    handleGetTicketRequest,
    handleListTicketCommentsRequest,
    handleListTicketsRequest,
    omitUnsetTicketFields,
    TICKETS_BASE_URL,
} from "../tickets.js";

vi.mock("../../utils/util.js", async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, makeDoitRequest: vi.fn() };
});

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
    vi.resetAllMocks();
    vi.restoreAllMocks();
});

describe("handleListTicketsRequest", () => {
    const mockToken = "fake-token";

    it.each([1, 100])("sends pageSize %i as maxResults", async (pageSize) => {
        vi.mocked(makeDoitRequest).mockResolvedValue({ tickets: [], rowCount: 0 });
        await handleListTicketsRequest({ pageSize }, mockToken);
        expect(makeDoitRequest).toHaveBeenCalledWith(
            `${TICKETS_BASE_URL}?maxResults=${pageSize}`,
            mockToken,
            expect.any(Object)
        );
    });

    it("sends filter and the creation time window as API query parameters", async () => {
        vi.mocked(makeDoitRequest).mockResolvedValue({ tickets: [], rowCount: 0 });
        await handleListTicketsRequest(
            {
                filter: "status:open|severity:urgent",
                minCreationTime: "1704067200000",
                maxCreationTime: "1706745600000",
            },
            mockToken
        );
        const params = new URLSearchParams({
            maxResults: "20",
            filter: "status:open|severity:urgent",
            minCreationTime: "1704067200000",
            maxCreationTime: "1706745600000",
        });
        expect(makeDoitRequest).toHaveBeenCalledWith(`${TICKETS_BASE_URL}?${params}`, mockToken, expect.any(Object));
    });

    it.each(["2024-01-01", "-1", "1.5"])("rejects creation time %s that is not epoch milliseconds", async (value) => {
        const response = await handleListTicketsRequest({ minCreationTime: value }, mockToken);
        expect(response.isError).toBe(true);
        expect(makeDoitRequest).not.toHaveBeenCalled();
    });

    it.each([0, -1, 101, 1.5, "10", null])("rejects invalid pageSize %s before any API call", async (pageSize) => {
        const response = await handleListTicketsRequest({ pageSize }, mockToken);
        expect(response.isError).toBe(true);
        expect(makeDoitRequest).not.toHaveBeenCalled();
    });

    it.each(["MATCH", "absent"])(
        "filters subject %s on one page and preserves the API cursor and rowCount",
        async (subject) => {
            vi.mocked(makeDoitRequest).mockResolvedValue({
                tickets: [
                    { id: 1, subject: "a Match" },
                    { id: 2, subject: "other" },
                ],
                pageToken: "next-page",
                rowCount: 2,
            });
            const response = await handleListTicketsRequest(
                { subject, pageSize: 2, pageToken: "current-page" },
                mockToken
            );
            const data = JSON.parse(response.content[0].text);
            expect(data.tickets.map((ticket: { id: number }) => ticket.id)).toEqual(subject === "MATCH" ? [1] : []);
            expect(data.pageToken).toBe("next-page");
            expect(data.rowCount).toBe(2);
            expect(makeDoitRequest).toHaveBeenCalledExactlyOnceWith(
                `${TICKETS_BASE_URL}?pageToken=current-page&maxResults=2`,
                mockToken,
                expect.any(Object)
            );
        }
    );

    it("should call makeDoitRequest with correct parameters and return success response", async () => {
        const mockApiResponse = {
            pageToken: "another-page",
            rowCount: 1,
            tickets: [
                {
                    id: 1,
                    subject: "Test Ticket",
                    status: "open",
                    severity: "normal",
                    platform: "google_cloud_platform",
                    product: "BigQuery",
                    requester: "test@example.com",
                    createTime: 1678886400000,
                    updateTime: 1678972800000,
                    is_public: false,
                    urlUI: "https://console.doit.com/tickets/1",
                },
            ],
        };
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(mockApiResponse);

        const response = await handleListTicketsRequest({ pageToken: "next-page", pageSize: 10 }, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(
            `${TICKETS_BASE_URL}?pageToken=next-page&maxResults=10`,
            mockToken,
            {
                method: "GET",
                customerContext: undefined,
            }
        );

        const text = response.content[0].text;
        const parsed = JSON.parse(text);
        expect(parsed.tickets).toHaveLength(1);
        expect(parsed.tickets[0].subject).toBe("Test Ticket");
    });

    it("should handle request without optional parameters", async () => {
        const mockApiResponse = { rowCount: 0, tickets: [] };
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(mockApiResponse);

        const response = await handleListTicketsRequest({}, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(`${TICKETS_BASE_URL}?maxResults=20`, mockToken, {
            method: "GET",
            customerContext: undefined,
        });

        const text = response.content[0].text;
        const parsed = JSON.parse(text);
        expect(parsed.tickets).toHaveLength(0);
    });

    it("should return error response when API returns null", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(null);

        const response = await handleListTicketsRequest({}, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("Failed to fetch tickets") }],
            isError: true,
        });
    });

    it("should return error response when makeDoitRequest throws", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("Network error"));

        const response = await handleListTicketsRequest({}, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("Network error") }],
            isError: true,
        });
    });
});

describe("handleCreateTicketRequest", () => {
    const ticket = {
        body: "Synthetic body",
        platform: "google_cloud_platform",
        product: "BigQuery",
        severity: "normal",
        subject: "Synthetic subject",
    };

    it.each([undefined, "legacy-timestamp"])(
        "accepts created=%s but leaves creation time to the server",
        async (created) => {
            vi.mocked(makeDoitRequest).mockResolvedValue({ id: 123 });
            const response = await handleCreateTicketRequest(
                {
                    ticket: { ...ticket, ...(created === undefined ? {} : { created }) },
                    customerContext: "customer-123",
                },
                "fake-token"
            );
            expect(response.isError).not.toBe(true);
            expect(makeDoitRequest).toHaveBeenCalledExactlyOnceWith(TICKETS_BASE_URL, "fake-token", {
                method: "POST",
                body: { ticket },
                customerContext: "customer-123",
                timeoutMs: 60_000,
            });
        }
    );

    it.each(Object.values(TicketPlatform))(
        "preserves support platform ID %s and product display name",
        async (platform) => {
            vi.mocked(makeDoitRequest).mockResolvedValue({ id: 123 });
            const response = await handleCreateTicketRequest({ ticket: { ...ticket, platform } }, "fake-token");
            expect(response.isError).not.toBe(true);
            expect(makeDoitRequest).toHaveBeenCalledWith(
                TICKETS_BASE_URL,
                "fake-token",
                expect.objectContaining({ body: { ticket: { ...ticket, platform } } })
            );
        }
    );

    it.each([{ platform: "google-cloud" }, { severity: "critical" }, { created: 123 }])(
        "rejects invalid ticket values before an API call: %j",
        async (fields) => {
            const response = await handleCreateTicketRequest({ ticket: { ...ticket, ...fields } }, "fake-token");
            expect(response.isError).toBe(true);
            expect(makeDoitRequest).not.toHaveBeenCalled();
        }
    );
});

describe("handleGetTicketRequest", () => {
    const mockToken = "fake-token";

    it("should call makeDoitRequest with correct URL including ticket ID", async () => {
        const mockTicket = {
            id: 12345,
            subject: "VM not starting",
            description: "The VM fails to boot after the last update.",
            requester: "alice@example.com",
            severity: "high",
            platform: "google_cloud_platform",
            product: "Compute Engine",
            status: "open",
            createTime: 1700000000000,
            updateTime: 1700100000000,
            urlUI: "https://console.doit.com/tickets/12345",
            is_public: false,
        };
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(mockTicket);

        const response = await handleGetTicketRequest({ id: "12345" }, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(`${TICKETS_BASE_URL}/12345`, mockToken, {
            method: "GET",
            customerContext: undefined,
        });

        const parsed = JSON.parse(response.content[0].text);
        expect(parsed.id).toBe(12345);
        expect(parsed.subject).toBe("VM not starting");
    });

    it("should pass customerContext to makeDoitRequest", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 12345 });

        await handleGetTicketRequest({ id: "12345", customerContext: "customer-abc" }, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(expect.any(String), mockToken, {
            method: "GET",
            customerContext: "customer-abc",
        });
    });

    it("should return error response when API returns null", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(null);

        const response = await handleGetTicketRequest({ id: "12345" }, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("ticket") }],
            isError: true,
        });
    });

    it("should return error response when makeDoitRequest throws", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("Network error"));

        const response = await handleGetTicketRequest({ id: "12345" }, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("Network error") }],
            isError: true,
        });
    });

    it("should return error when id is missing", async () => {
        const response = await handleGetTicketRequest({}, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("received undefined") }],
            isError: true,
        });
    });

    it("should return error when id is empty string", async () => {
        const response = await handleGetTicketRequest({ id: "" }, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("required") }],
            isError: true,
        });
    });

    it("should return error when id is whitespace only", async () => {
        const response = await handleGetTicketRequest({ id: "   " }, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("required") }],
            isError: true,
        });
    });

    it("should return error when id is non-numeric and not call makeDoitRequest", async () => {
        const response = await handleGetTicketRequest({ id: "ticket-abc" }, mockToken);

        expect(makeDoitRequest).not.toHaveBeenCalled();
        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("numeric") }],
            isError: true,
        });
    });
});

describe("handleListTicketCommentsRequest", () => {
    const mockToken = "fake-token";

    it("should call makeDoitRequest with correct URL and return data", async () => {
        const mockResponse = {
            comments: [
                { id: 1, body: "Please check the logs.", author: "support@doit.com", created: 1700000000000 },
                { id: 2, body: "Resolved after restart.", author: "alice@example.com", created: 1700100000000 },
            ],
        };
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

        const response = await handleListTicketCommentsRequest({ ticketId: "12345" }, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(`${TICKETS_BASE_URL}/12345/comments`, mockToken, {
            method: "GET",
            customerContext: undefined,
        });

        const parsed = JSON.parse(response.content[0].text);
        expect(parsed.comments).toHaveLength(2);
        expect(parsed.comments[0].author).toBe("support@doit.com");
    });

    it("should pass customerContext to makeDoitRequest", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue({ comments: [] });

        await handleListTicketCommentsRequest({ ticketId: "12345", customerContext: "customer-abc" }, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(expect.any(String), mockToken, {
            method: "GET",
            customerContext: "customer-abc",
        });
    });

    it("should return error response when API returns null", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(null);

        const response = await handleListTicketCommentsRequest({ ticketId: "12345" }, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("ticket comments") }],
            isError: true,
        });
    });

    it("should return error response when makeDoitRequest throws", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("Network error"));

        const response = await handleListTicketCommentsRequest({ ticketId: "12345" }, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("Network error") }],
            isError: true,
        });
    });

    it("should return error when ticketId is missing", async () => {
        const response = await handleListTicketCommentsRequest({}, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("received undefined") }],
            isError: true,
        });
    });

    it("should return error when ticketId is empty string", async () => {
        const response = await handleListTicketCommentsRequest({ ticketId: "" }, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("required") }],
            isError: true,
        });
    });

    it("should return error when ticketId is whitespace only", async () => {
        const response = await handleListTicketCommentsRequest({ ticketId: "   " }, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("required") }],
            isError: true,
        });
    });

    it("should return error when ticketId is non-numeric and not call makeDoitRequest", async () => {
        const response = await handleListTicketCommentsRequest({ ticketId: "ticket-abc" }, mockToken);

        expect(makeDoitRequest).not.toHaveBeenCalled();
        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("numeric") }],
            isError: true,
        });
    });
});

describe("handleCreateTicketCommentRequest", () => {
    const mockToken = "fake-token";
    const validArgs = { ticketId: "12345", body: "Please provide the error logs." };

    it("should call makeDoitRequest with POST, correct URL, and body", async () => {
        const mockResponse = {
            id: 1001,
            body: "Please provide the error logs.",
            author: "alice@example.com",
            created: 1700000000000,
            attachments: [],
        };
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

        const response = await handleCreateTicketCommentRequest(validArgs, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(`${TICKETS_BASE_URL}/12345/comments`, mockToken, {
            method: "POST",
            body: { body: "Please provide the error logs." },
            customerContext: undefined,
        });

        const parsed = JSON.parse(response.content[0].text);
        expect(parsed.id).toBe(1001);
        expect(parsed.body).toBe("Please provide the error logs.");
    });

    it("should include private field in body when provided", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 1002, body: "Internal note." });

        await handleCreateTicketCommentRequest({ ...validArgs, private: true }, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(
            expect.any(String),
            mockToken,
            expect.objectContaining({
                method: "POST",
                body: { body: "Please provide the error logs.", private: true },
            })
        );
    });

    it("should pass customerContext to makeDoitRequest", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 1001 });

        await handleCreateTicketCommentRequest({ ...validArgs, customerContext: "customer-abc" }, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(
            expect.any(String),
            mockToken,
            expect.objectContaining({
                customerContext: "customer-abc",
            })
        );
    });

    it("should return error response when API returns null", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(null);

        const response = await handleCreateTicketCommentRequest(validArgs, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("ticket comment") }],
            isError: true,
        });
    });

    it("should return error response when makeDoitRequest throws", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("Network error"));

        const response = await handleCreateTicketCommentRequest(validArgs, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("Network error") }],
            isError: true,
        });
    });

    it("should return error when ticketId is missing", async () => {
        const { ticketId: _, ...argsWithoutId } = validArgs;
        const response = await handleCreateTicketCommentRequest(argsWithoutId, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("received undefined") }],
            isError: true,
        });
    });

    it("should return error when body is empty string", async () => {
        const response = await handleCreateTicketCommentRequest({ ticketId: "12345", body: "" }, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("empty") }],
            isError: true,
        });
    });

    it("should return error when body is whitespace only", async () => {
        const response = await handleCreateTicketCommentRequest({ ticketId: "12345", body: "   " }, mockToken);

        expect(makeDoitRequest).not.toHaveBeenCalled();
        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("empty") }],
            isError: true,
        });
    });

    it("should return error when ticketId is non-numeric", async () => {
        const response = await handleCreateTicketCommentRequest({ ticketId: "ticket-abc", body: "test" }, mockToken);

        expect(makeDoitRequest).not.toHaveBeenCalled();
        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("numeric") }],
            isError: true,
        });
    });
});

describe("ticket custom fields", () => {
    it("keeps only custom fields that carry a value", () => {
        const ticket = {
            id: 1,
            fields: [
                { id: 10, value: null },
                { id: 11, value: "set" },
                { id: 12, value: 0 },
                { id: 13, value: false },
                { id: 14 },
            ],
        };
        expect(omitUnsetTicketFields(ticket).fields).toEqual([
            { id: 11, value: "set" },
            { id: 12, value: 0 },
            { id: 13, value: false },
        ]);
        // The input is not mutated.
        expect(ticket.fields).toHaveLength(5);
    });

    it("returns tickets without a fields array unchanged", () => {
        const ticket = { id: 2, subject: "no fields" };
        expect(omitUnsetTicketFields(ticket)).toBe(ticket);
        const odd = { id: 3, fields: "not-an-array" };
        expect(omitUnsetTicketFields(odd)).toBe(odd);
    });

    it("drops unset custom fields from every listed ticket while keeping pagination values", async () => {
        vi.mocked(makeDoitRequest).mockResolvedValue({
            rowCount: 2,
            pageToken: "next",
            tickets: [
                {
                    id: 1,
                    subject: "a",
                    fields: [
                        { id: 10, value: null },
                        { id: 11, value: "x" },
                    ],
                },
                { id: 2, subject: "b" },
            ],
        });
        const response = await handleListTicketsRequest({}, "fake-token");
        const data = JSON.parse(response.content[0].text);
        expect(data).toEqual({
            rowCount: 2,
            pageToken: "next",
            tickets: [
                { id: 1, subject: "a", fields: [{ id: 11, value: "x" }] },
                { id: 2, subject: "b" },
            ],
        });
    });
});
