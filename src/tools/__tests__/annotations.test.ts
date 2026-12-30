import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeDoitRequest } from "../../utils/util.js";
import { ANNOTATIONS_BASE_URL, handleGetAnnotationRequest } from "../annotations.js";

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

describe("get_annotation", () => {
    const mockToken = "fake-token";

    it("should call makeDoitRequest with annotation ID in URL and return annotation data", async () => {
        const mockAnnotation = {
            id: "annotation-1",
            content: "Budget threshold reached",
            timestamp: "2026-01-15T00:00:00.000Z",
            reports: ["report-1"],
            labels: [{ id: "label-1", name: "Engineering" }],
            createTime: "2026-01-01T00:00:00.000Z",
            updateTime: "2026-01-02T00:00:00.000Z",
        };
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(mockAnnotation);

        const response = await handleGetAnnotationRequest({ id: "annotation-1" }, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(`${ANNOTATIONS_BASE_URL}/annotation-1`, mockToken, {
            method: "GET",
            customerContext: undefined,
        });

        const text = response.content[0].text;
        const parsed = JSON.parse(text);
        expect(parsed.id).toBe("annotation-1");
        expect(parsed.content).toBe("Budget threshold reached");
        expect(parsed.timestamp).toBe("2026-01-15T00:00:00.000Z");
    });

    it("should pass customerContext to makeDoitRequest", async () => {
        const mockAnnotation = { id: "annotation-1", content: "Test", timestamp: "2026-01-15T00:00:00.000Z" };
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(mockAnnotation);

        await handleGetAnnotationRequest({ id: "annotation-1", customerContext: "customer-123" }, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(`${ANNOTATIONS_BASE_URL}/annotation-1`, mockToken, {
            method: "GET",
            customerContext: "customer-123",
        });
    });

    it("should return error response when API returns null", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(null);

        const response = await handleGetAnnotationRequest({ id: "annotation-1" }, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("annotation") }],
            isError: true,
        });
    });

    it("should return error response when makeDoitRequest throws", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("Network error"));

        const response = await handleGetAnnotationRequest({ id: "annotation-1" }, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("Network error") }],
            isError: true,
        });
    });

    it("should return error when id is missing", async () => {
        const response = await handleGetAnnotationRequest({}, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("Either id or content must be provided") }],
            isError: true,
        });
    });

    it("should return error when id is an empty string", async () => {
        const response = await handleGetAnnotationRequest({ id: "" }, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("Invalid arguments") }],
            isError: true,
        });
    });

    it("should return error when id is only whitespace", async () => {
        const response = await handleGetAnnotationRequest({ id: "   " }, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("Invalid arguments") }],
            isError: true,
        });
    });
});
