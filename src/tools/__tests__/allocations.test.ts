import { beforeEach, describe, expect, it, vi } from "vitest";
import { createErrorResponse, createSuccessResponse, handleGeneralError, makeDoitRequest } from "../../utils/util.js";
import { ALLOCATIONS_URL, handleGetAllocationRequest } from "../allocations.js";

// Mock the utility functions
vi.mock("../../utils/util.js", () => ({
    createErrorResponse: vi.fn((msg) => ({
        content: [{ type: "text", text: msg }],
    })),
    createSuccessResponse: vi.fn((text) => ({
        content: [{ type: "text", text }],
    })),
    formatZodError: vi.fn((error) => `Formatted Zod Error: ${error.message}`),
    handleGeneralError: vi.fn((_error, context) => ({
        content: [{ type: "text", text: `General Error: ${context}` }],
    })),
    makeDoitRequest: vi.fn(),
    DOIT_API_BASE: "https://api.doit.com",
}));

describe("allocations", () => {
    const mockToken = "fake-token";

    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe("handleGetAllocationRequest", () => {
        it("should call makeDoitRequest with correct parameters and return success response", async () => {
            const mockArgs = { id: "allocation-123" };
            const mockApiResponse = {
                id: "allocation-123",
                name: "Test Allocation",
                description: "A test allocation",
                type: "standard",
                allocationType: "single",
                createTime: 1678886400000,
                updateTime: 1678972800000,
                anomalyDetection: true,
                rule: {
                    components: [
                        {
                            key: "project_id",
                            type: "fixed",
                            values: ["project-1", "project-2"],
                            inverse_selection: false,
                            include_null: false,
                            mode: "is",
                        },
                    ],
                    formula: "A AND B",
                },
            };
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockApiResponse);

            const _response = await handleGetAllocationRequest(mockArgs, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(`${ALLOCATIONS_URL}/allocation-123`, mockToken, {
                method: "GET",
            });
            expect(createSuccessResponse).toHaveBeenCalledWith(expect.stringContaining("allocation-123"));
        });

        it("should handle missing allocation ID", async () => {
            const mockArgs = {};

            const _response = await handleGetAllocationRequest(mockArgs, mockToken);

            expect(createErrorResponse).toHaveBeenCalledWith(expect.stringContaining("Formatted Zod Error"));
        });

        it("should handle API request failure", async () => {
            const mockArgs = { id: "allocation-123" };
            (makeDoitRequest as vi.Mock).mockResolvedValue(null);

            const _response = await handleGetAllocationRequest(mockArgs, mockToken);

            expect(createErrorResponse).toHaveBeenCalledWith("Failed to retrieve allocation data");
        });

        it("should handle makeDoitRequest throwing an error", async () => {
            const mockArgs = { id: "allocation-123" };
            (makeDoitRequest as vi.Mock).mockRejectedValue(new Error("Network error"));

            const _response = await handleGetAllocationRequest(mockArgs, mockToken);

            expect(handleGeneralError).toHaveBeenCalledWith(expect.any(Error), "making DoiT API request");
        });

        it("should handle Zod validation errors", async () => {
            const mockArgs = { id: 123 }; // Invalid type (should be string)

            const response = await handleGetAllocationRequest(mockArgs, mockToken);

            expect(response).toEqual({
                content: [
                    {
                        type: "text",
                        text: expect.stringContaining("Formatted Zod Error"),
                    },
                ],
            });
        });
    });
});
