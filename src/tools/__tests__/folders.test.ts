import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeDoitRequest } from "../../utils/util.js";
import { FOLDERS_BASE_URL, getFolderTool, handleGetFolderRequest } from "../folders.js";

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

describe("get_folder", () => {
    const mockToken = "fake-token";

    const mockFolder = {
        id: "folder-1",
        name: "Analytics",
        description: "Cloud Analytics reports",
        parentFolderId: "root",
    };

    it("should call makeDoitRequest with folder ID in URL and return folder data", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(mockFolder);

        const response = await handleGetFolderRequest({ id: "folder-1" }, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(`${FOLDERS_BASE_URL}/folder-1`, mockToken, {
            method: "GET",
            customerContext: undefined,
        });

        const text = response.content[0].text;
        const parsed = JSON.parse(text);
        expect(parsed.id).toBe("folder-1");
        expect(parsed.name).toBe("Analytics");
    });

    it("should resolve folder by name when id is not provided", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>)
            .mockResolvedValueOnce({ pageToken: "", rowCount: 1, folders: [mockFolder] })
            .mockResolvedValueOnce(mockFolder);

        const response = await handleGetFolderRequest({ name: "Analytics" }, mockToken);

        expect(makeDoitRequest).toHaveBeenNthCalledWith(1, `${FOLDERS_BASE_URL}?maxResults=200`, mockToken, {
            method: "GET",
            customerContext: undefined,
        });
        expect(makeDoitRequest).toHaveBeenNthCalledWith(2, `${FOLDERS_BASE_URL}/folder-1`, mockToken, {
            method: "GET",
            customerContext: undefined,
        });

        const text = response.content[0].text;
        const parsed = JSON.parse(text);
        expect(parsed.id).toBe("folder-1");
    });

    it("should return error when name matches no folder", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue({ pageToken: "", rowCount: 0, folders: [] });

        const response = await handleGetFolderRequest({ name: "Nonexistent" }, mockToken);

        expect(response.isError).toBe(true);
        expect(response.content[0].text).toContain("No items found");
    });

    it("should pass customerContext to makeDoitRequest", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(mockFolder);

        await handleGetFolderRequest({ id: "folder-1", customerContext: "customer-123" }, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(`${FOLDERS_BASE_URL}/folder-1`, mockToken, {
            method: "GET",
            customerContext: "customer-123",
        });
    });

    it("should return error response when API returns null", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(null);

        const response = await handleGetFolderRequest({ id: "folder-1" }, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("folder") }],
            isError: true,
        });
    });

    it("should return error response when makeDoitRequest throws", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("Network error"));

        const response = await handleGetFolderRequest({ id: "folder-1" }, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("Network error") }],
            isError: true,
        });
    });

    it("should return error when neither id nor name is provided", async () => {
        const response = await handleGetFolderRequest({}, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("Either id or name must be provided") }],
            isError: true,
        });
    });

    it("should return error when id is only whitespace", async () => {
        const response = await handleGetFolderRequest({ id: "   " }, mockToken);

        expect(response.isError).toBe(true);
    });

    it("should have correct tool name and be read-only", () => {
        expect(getFolderTool.name).toBe("get_folder");
        expect(getFolderTool.annotations.readOnlyHint).toBe(true);
    });
});
