import { beforeEach, describe, expect, it, vi } from "vitest";
import {
    createErrorResponse,
    createSuccessResponse,
    formatZodError,
    handleGeneralError,
    makeDoitRequest,
} from "../../utils/util.js";
import {
    formatQueryResult,
    formatReport,
    formatReportResults,
    handleCreateReportRequest,
    handleGetReportResultsRequest,
    handleReportsRequest,
    handleRunQueryRequest,
    handleUpdateReportRequest,
} from "../reports.js";

// Mock the utility functions
vi.mock("../../utils/util.js", () => ({
    createErrorResponse: vi.fn((msg) => ({
        content: [{ type: "text", text: msg }],
    })),
    createSuccessResponse: vi.fn((text) => ({
        content: [{ type: "text", text }],
    })),
    formatEnumValues: (values: readonly string[]) => values.join(", "),
    formatZodError: vi.fn((error) => `Formatted Zod Error: ${error.message}`),
    handleGeneralError: vi.fn((_error, context) => ({
        content: [{ type: "text", text: `General Error: ${context}` }],
    })),
    makeDoitRequest: vi.fn(),
    DOIT_API_BASE: "https://api.doit.com",
}));

// Config fields the API accepts that the report tools must forward unchanged.
const LIMIT_AND_FORECAST_CONFIG = {
    metrics: [{ type: "basic", value: "cost" }],
    aggregation: "count",
    count: { id: "project_id", type: "fixed" },
    filters: [
        {
            id: "service_description",
            type: "fixed",
            mode: "contains",
            values: ["compute"],
            caseInsensitive: true,
            includeNull: true,
        },
    ],
    metricFilter: { metric: { type: "basic", value: "cost" }, operator: "gt", values: [50], operand: "series_total" },
    limitByChange: {
        metric: { type: "basic", value: "cost" },
        changeType: "percentage",
        operator: "gte",
        values: [20],
        includeIncompleteData: false,
    },
    limitAggregation: "top",
    forecastSettings: {
        mode: "grouping",
        historicalTimeIntervals: 30,
        futureTimeIntervals: 7,
        futureCustomDateRange: { from: "2026-07-10T00:00:00Z", to: "2026-07-17T00:00:00Z" },
    },
};

describe("reports", () => {
    describe("formatReport", () => {
        it("should format a report object correctly", () => {
            const mockReport = {
                id: "report-123",
                reportName: "Cost Overview",
                owner: "test@example.com",
                type: "billing",
                createTime: 1678886400000, // March 15, 2023 12:00:00 PM UTC
                updateTime: 1678972800000, // March 16, 2023 12:00:00 PM UTC
                urlUI: "http://example.com/report/123",
            };

            const expected = `ID: report-123
Name: Cost Overview
Owner: test@example.com
Type: billing
Created: ${new Date(mockReport.createTime).toLocaleString()}
Updated: ${new Date(mockReport.updateTime).toLocaleString()}
URL: http://example.com/report/123
-----------`;

            expect(formatReport(mockReport)).toBe(expected);
        });
    });

    describe("formatQueryResult", () => {
        it("should format a query result object correctly", () => {
            const mockQueryResult = {
                schema: [
                    { name: "service", type: "string" },
                    { name: "cost", type: "number" },
                ],
                rows: [
                    ["Compute Engine", 100],
                    ["Cloud Storage", 50],
                ],
                cacheHit: true,
            };

            const _expected = `Query Results:
Schema: service (string), cost (number)
Cache Hit: true
Rows (2 total):
Compute Engine,100
Cloud Storage,50`;

            // Mock console.log to capture output
            const consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});

            const formattedResult = formatQueryResult(mockQueryResult);

            // The function also returns a string with schema and cache hit info
            expect(formattedResult).toContain("Query Results:");
            expect(formattedResult).toContain("Schema: service (string), cost (number)");
            // Tool output carries data only, never instructions on how the model should respond.
            expect(formattedResult).not.toMatch(/IMPORTANT|Artifacts/);
            expect(formattedResult).toContain("Cache Hit: true");
            expect(formattedResult).toContain("Rows (2 total):");

            consoleLogSpy.mockRestore(); // Restore console.log
        });

        it("should handle empty rows", () => {
            const mockQueryResult = {
                schema: [
                    { name: "service", type: "string" },
                    { name: "cost", type: "number" },
                ],
                rows: [],
                cacheHit: false,
            };

            const _expected = `Query Results:
Schema: service (string), cost (number)
Cache Hit: false
Rows (0 total):
`;
            // Mock console.log to capture output
            const consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});

            const formattedResult = formatQueryResult(mockQueryResult);

            expect(consoleLogSpy).not.toHaveBeenCalled(); // No rows to log

            expect(formattedResult).toEqual(expect.stringContaining("Query Results:"));

            consoleLogSpy.mockRestore(); // Restore console.log
        });
    });

    describe("formatReportResults", () => {
        it("should format report results correctly", () => {
            const mockReportResults = {
                id: "report-123",
                reportName: "Cost Overview",
                owner: "test@example.com",
                type: "billing",
                createTime: 1678886400000,
                updateTime: 1678972800000,
                urlUI: "http://example.com/report/123",
                result: {
                    schema: [
                        { name: "service", type: "string" },
                        { name: "cost", type: "number" },
                    ],
                    rows: [
                        ["Compute Engine", 100],
                        ["Cloud Storage", 50],
                    ],
                    cacheHit: true,
                },
            };

            const _expected = `Report Details:
ID: report-123
Name: Cost Overview
Owner: test@example.com
Type: billing
Created: ${new Date(mockReportResults.createTime).toLocaleString()}
Updated: ${new Date(mockReportResults.updateTime).toLocaleString()}
URL: ${mockReportResults.urlUI}

Query Results:
Schema: service (string), cost (number)
Cache Hit: true
Rows (2 total):
Compute Engine,100
Cloud Storage,50`;

            // Mock console.log to capture output
            const consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});

            const formattedResult = formatReportResults(mockReportResults);

            // The function also returns a string with report details and query result info
            expect(formattedResult).toContain("Report Details:");
            expect(formattedResult).toContain("ID: report-123");
            expect(formattedResult).toContain("Name: Cost Overview");
            expect(formattedResult).toContain("Schema: service (string), cost (number)");
            // Tool output carries data only, never instructions on how the model should respond.
            expect(formattedResult).not.toMatch(/IMPORTANT|Artifacts/);

            consoleLogSpy.mockRestore(); // Restore console.log
        });
    });

    describe("handleReportsRequest", () => {
        const mockToken = "fake-token";

        beforeEach(() => {
            vi.clearAllMocks();
        });

        it("should call makeDoitRequest with correct parameters and return success response", async () => {
            const mockArgs = { filter: "type:billing", pageToken: "next-page" };
            const mockApiResponse = {
                pageToken: "another-page",
                rowCount: 1,
                reports: [
                    {
                        id: "report-1",
                        reportName: "Report 1",
                        owner: "owner1",
                        type: "billing",
                        createTime: 1,
                        updateTime: 2,
                        urlUI: "url1",
                    },
                ],
            };
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockApiResponse);

            const response = await handleReportsRequest(mockArgs, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(
                "https://api.doit.com/analytics/v1/reports?filter=type%3Abilling&pageToken=next-page",
                mockToken,
                { method: "GET" }
            );
            expect(createSuccessResponse).toHaveBeenCalledWith(expect.stringContaining("rowCount"));
            expect(response).toEqual({
                content: [{ type: "text", text: expect.stringContaining("rowCount") }],
            });
        });

        it("passes a partial name to the API as nameContains", async () => {
            const mockArgs = { name: "monthly cost" };
            (makeDoitRequest as vi.Mock).mockResolvedValue({
                rowCount: 1,
                reports: [{ id: "report-1", reportName: "Monthly Cost Overview" }],
            });

            await handleReportsRequest(mockArgs, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(
                "https://api.doit.com/analytics/v1/reports?nameContains=monthly+cost",
                mockToken,
                { method: "GET" }
            );
        });

        it("should handle no reports found", async () => {
            const mockArgs = { filter: "type:cost" };
            const mockApiResponse = {
                pageToken: "",
                rowCount: 0,
                reports: [],
            };
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockApiResponse);

            const response = await handleReportsRequest(mockArgs, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(
                "https://api.doit.com/analytics/v1/reports?filter=type%3Acost",
                mockToken,
                { method: "GET" }
            );
            expect(createErrorResponse).toHaveBeenCalledWith("No reports found");
            expect(response).toEqual({
                content: [{ type: "text", text: "No reports found" }],
            });
        });

        it("should handle API request failure", async () => {
            const mockArgs = {};
            (makeDoitRequest as vi.Mock).mockResolvedValue(null);

            const response = await handleReportsRequest(mockArgs, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith("https://api.doit.com/analytics/v1/reports", mockToken, {
                method: "GET",
            });
            expect(createErrorResponse).toHaveBeenCalledWith(
                "Failed to retrieve reports data, please check the filter parameter, try without filter if you don't know the exact value of the key"
            );
            expect(response).toEqual({
                content: [
                    {
                        type: "text",
                        text: "Failed to retrieve reports data, please check the filter parameter, try without filter if you don't know the exact value of the key",
                    },
                ],
            });
        });

        it("should handle ZodError for invalid arguments", async () => {
            const mockArgs = { filter: 123 }; // Invalid filter type
            const response = await handleReportsRequest(mockArgs, mockToken);

            expect(formatZodError).toHaveBeenCalled();
            expect(createErrorResponse).toHaveBeenCalled();
            expect(response).toEqual({
                content: [
                    {
                        type: "text",
                        text: expect.stringContaining("Formatted Zod Error:"),
                    },
                ],
            });
        });

        it("should handle general errors", async () => {
            const mockArgs = {};
            (makeDoitRequest as vi.Mock).mockRejectedValue(new Error("Network error"));

            const response = await handleReportsRequest(mockArgs, mockToken);

            expect(handleGeneralError).toHaveBeenCalledWith(
                expect.any(Error),
                expect.stringContaining("making DoiT API request"),
                expect.stringContaining("filter parameter")
            );
            expect(response).toEqual({
                content: [
                    {
                        type: "text",
                        text: "General Error: making DoiT API request",
                    },
                ],
            });
        });
    });

    describe("handleRunQueryRequest", () => {
        const mockToken = "fake-token";

        beforeEach(() => {
            vi.clearAllMocks();
        });

        it("should call makeDoitRequest with correct parameters and return success response", async () => {
            const mockArgs = { config: { metric: { type: "basic", value: "cost" } } };
            const mockApiResponse = {
                result: {
                    schema: [{ name: "cost", type: "number" }],
                    rows: [[100]],
                    cacheHit: true,
                },
            };
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockApiResponse);

            const response = await handleRunQueryRequest(mockArgs, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(
                "https://api.doit.com/analytics/v1/reports/query",
                mockToken,
                expect.objectContaining({ method: "POST" })
            );
            expect(createSuccessResponse).toHaveBeenCalledWith(expect.stringContaining("rows"));
            expect(response).toEqual({
                content: [{ type: "text", text: expect.stringContaining("rows") }],
            });
        });

        it("should handle API request failure", async () => {
            const mockArgs = { config: { metric: { type: "basic", value: "cost" } } };
            (makeDoitRequest as vi.Mock).mockResolvedValue(null);

            const response = await handleRunQueryRequest(mockArgs, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(
                "https://api.doit.com/analytics/v1/reports/query",
                mockToken,
                expect.objectContaining({ method: "POST" })
            );
            expect(createErrorResponse).toHaveBeenCalledWith(expect.stringContaining("Failed to run query"));
            expect(response).toEqual({
                content: [
                    {
                        type: "text",
                        text: expect.stringContaining("Failed to run query"),
                    },
                ],
            });
        });

        it("should handle ZodError for invalid arguments", async () => {
            const mockArgs = { config: "invalid-config" }; // Invalid config type
            const response = await handleRunQueryRequest(mockArgs, mockToken);

            expect(formatZodError).toHaveBeenCalled();
            expect(createErrorResponse).toHaveBeenCalled();
            expect(response).toEqual({
                content: [
                    {
                        type: "text",
                        text: expect.stringContaining("Formatted Zod Error:"),
                    },
                ],
            });
        });

        it("should handle general errors", async () => {
            const mockArgs = { config: { metric: { type: "basic", value: "cost" } } };
            (makeDoitRequest as vi.Mock).mockRejectedValue(new Error("Network error"));

            const response = await handleRunQueryRequest(mockArgs, mockToken);

            expect(handleGeneralError).toHaveBeenCalledWith(
                expect.any(Error),
                expect.stringContaining("making DoiT API query request"),
                expect.stringContaining("list_dimensions")
            );
            expect(response).toEqual({
                content: [
                    {
                        type: "text",
                        text: "General Error: making DoiT API query request",
                    },
                ],
            });
        });
        it("should forward count, limit, forecast and filter matching fields in the query config", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue({ result: { schema: [], rows: [] } });

            await handleRunQueryRequest({ config: LIMIT_AND_FORECAST_CONFIG }, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(
                "https://api.doit.com/analytics/v1/reports/query",
                mockToken,
                expect.objectContaining({ body: { config: LIMIT_AND_FORECAST_CONFIG } })
            );
        });

        it("should reject a limitByChange operator the API does not accept", async () => {
            await handleRunQueryRequest(
                {
                    config: {
                        limitByChange: { ...LIMIT_AND_FORECAST_CONFIG.limitByChange, operator: "e" },
                    },
                },
                mockToken
            );

            expect(makeDoitRequest).not.toHaveBeenCalled();
            expect(formatZodError).toHaveBeenCalled();
        });
    });

    describe("handleGetReportResultsRequest", () => {
        const mockToken = "fake-token";

        beforeEach(() => {
            vi.clearAllMocks();
        });

        it("should call makeDoitRequest with correct parameters and return success response", async () => {
            const mockArgs = { id: "report-123" };
            const mockApiResponse = {
                id: "report-123",
                reportName: "Cost Overview",
                owner: "test@example.com",
                type: "billing",
                createTime: 1,
                updateTime: 2,
                urlUI: "url",
                result: {
                    schema: [{ name: "cost", type: "number" }],
                    rows: [[100]],
                    cacheHit: true,
                },
            };
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockApiResponse);

            const response = await handleGetReportResultsRequest(mockArgs, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(
                "https://api.doit.com/analytics/v1/reports/report-123",
                mockToken,
                { method: "GET", timeoutMs: 120_000 }
            );
            expect(createSuccessResponse).toHaveBeenCalledWith(expect.stringContaining("reportName"));
            expect(response).toEqual({
                content: [{ type: "text", text: expect.stringContaining("reportName") }],
            });
        });

        it("should handle API request failure", async () => {
            const mockArgs = { id: "report-123" };
            (makeDoitRequest as vi.Mock).mockResolvedValue(null);

            const response = await handleGetReportResultsRequest(mockArgs, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(
                "https://api.doit.com/analytics/v1/reports/report-123",
                mockToken,
                { method: "GET", timeoutMs: 120_000 }
            );
            expect(response).toEqual({
                content: [
                    {
                        type: "text",
                        text: expect.stringContaining("Failed to retrieve report results"),
                    },
                ],
            });
        });

        it("should handle ZodError for invalid arguments", async () => {
            const mockArgs = { id: 123 }; // Invalid id type
            const response = await handleGetReportResultsRequest(mockArgs, mockToken);

            expect(formatZodError).toHaveBeenCalled();
            expect(createErrorResponse).toHaveBeenCalled();
            expect(response).toEqual({
                content: [
                    {
                        type: "text",
                        text: expect.stringContaining("Formatted Zod Error:"),
                    },
                ],
            });
        });

        it("should handle general errors", async () => {
            const mockArgs = { id: "report-123" };
            (makeDoitRequest as vi.Mock).mockRejectedValue(new Error("Network error"));

            const response = await handleGetReportResultsRequest(mockArgs, mockToken);

            expect(handleGeneralError).toHaveBeenCalledWith(
                expect.any(Error),
                expect.stringContaining("making DoiT API request for report results")
            );
            expect(response).toEqual({
                content: [
                    {
                        type: "text",
                        text: "General Error: making DoiT API request for report results",
                    },
                ],
            });
        });
    });

    describe("handleCreateReportRequest", () => {
        const mockToken = "fake-token";
        const validArgs = {
            name: "My Test Report",
            config: {
                dataSource: "billing",
                metric: { type: "basic", value: "cost" },
                timeRange: { mode: "last", amount: 1, unit: "month", includeCurrent: true },
            },
        };
        const mockCreatedReport = {
            id: "report-new-1",
            name: "My Test Report",
            description: "A test report",
            type: "custom",
            config: { dataSource: "billing" },
            labels: [],
        };

        beforeEach(() => {
            vi.clearAllMocks();
        });

        it("should call makeDoitRequest with correct URL and body and return success response", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockCreatedReport);

            await handleCreateReportRequest(validArgs, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(
                "https://api.doit.com/analytics/v1/reports",
                mockToken,
                expect.objectContaining({ method: "POST", body: validArgs })
            );
            expect(createSuccessResponse).toHaveBeenCalledWith(expect.stringContaining("report-new-1"));
        });

        it("should pass customerContext to makeDoitRequest", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockCreatedReport);

            await handleCreateReportRequest({ ...validArgs, customerContext: "customer-123" }, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(
                "https://api.doit.com/analytics/v1/reports",
                mockToken,
                expect.objectContaining({ method: "POST", customerContext: "customer-123" })
            );
        });

        it("should return error response when API returns null", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(null);

            await handleCreateReportRequest(validArgs, mockToken);

            expect(createErrorResponse).toHaveBeenCalledWith(expect.stringContaining("Failed to create report"));
        });

        it("should return error response when makeDoitRequest throws", async () => {
            (makeDoitRequest as vi.Mock).mockRejectedValue(new Error("Network error"));

            await handleCreateReportRequest(validArgs, mockToken);

            expect(handleGeneralError).toHaveBeenCalledWith(
                expect.any(Error),
                expect.stringContaining("handling create report request")
            );
        });

        it("should return error response when name is missing", async () => {
            const { name: _, ...argsWithoutName } = validArgs;

            await handleCreateReportRequest(argsWithoutName, mockToken);

            expect(formatZodError).toHaveBeenCalled();
            expect(createErrorResponse).toHaveBeenCalled();
        });

        it("should return error response when name is empty string", async () => {
            await handleCreateReportRequest({ ...validArgs, name: "" }, mockToken);

            expect(formatZodError).toHaveBeenCalled();
            expect(createErrorResponse).toHaveBeenCalled();
        });

        it("should return error response when config is missing", async () => {
            const { config: _, ...argsWithoutConfig } = validArgs;

            await handleCreateReportRequest(argsWithoutConfig, mockToken);

            expect(formatZodError).toHaveBeenCalled();
            expect(createErrorResponse).toHaveBeenCalled();
        });

        it("should include optional description in the request body when provided", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockCreatedReport);
            const argsWithDescription = { ...validArgs, description: "A test report description" };

            await handleCreateReportRequest(argsWithDescription, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(
                "https://api.doit.com/analytics/v1/reports",
                mockToken,
                expect.objectContaining({ body: expect.objectContaining({ description: "A test report description" }) })
            );
        });

        it("should include optional labels in the request body when provided", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockCreatedReport);
            const argsWithLabels = { ...validArgs, labels: ["label-1", "label-2"] };

            await handleCreateReportRequest(argsWithLabels, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(
                "https://api.doit.com/analytics/v1/reports",
                mockToken,
                expect.objectContaining({ body: expect.objectContaining({ labels: ["label-1", "label-2"] }) })
            );
        });

        it("should include folderId in the request body when provided", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockCreatedReport);

            await handleCreateReportRequest({ ...validArgs, folderId: "folder-1" }, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(
                "https://api.doit.com/analytics/v1/reports",
                mockToken,
                expect.objectContaining({ body: expect.objectContaining({ folderId: "folder-1" }) })
            );
        });

        it("should reject an empty folderId", async () => {
            await handleCreateReportRequest({ ...validArgs, folderId: "" }, mockToken);

            expect(makeDoitRequest).not.toHaveBeenCalled();
            expect(formatZodError).toHaveBeenCalled();
        });

        it("should forward config.displaySettings chart options in the request body", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockCreatedReport);
            const displaySettings = {
                showDataLabels: true,
                logarithmicScale: true,
                showTotalsPanel: true,
                numberScale: "thousands",
                decimalPrecision: 0,
            };

            await handleCreateReportRequest(
                { ...validArgs, config: { ...validArgs.config, layout: "column_chart", displaySettings } },
                mockToken
            );

            expect(makeDoitRequest).toHaveBeenCalledWith(
                "https://api.doit.com/analytics/v1/reports",
                mockToken,
                expect.objectContaining({
                    body: expect.objectContaining({ config: expect.objectContaining({ displaySettings }) }),
                })
            );
        });

        it("should forward count, limit, forecast and filter matching fields when creating", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockCreatedReport);
            const { metric: _, ...baseConfig } = validArgs.config;
            const config = { ...baseConfig, ...LIMIT_AND_FORECAST_CONFIG };

            await handleCreateReportRequest({ ...validArgs, config }, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(
                "https://api.doit.com/analytics/v1/reports",
                mockToken,
                expect.objectContaining({ body: expect.objectContaining({ config }) })
            );
        });

        it("should reject invalid config.displaySettings values", async () => {
            await handleCreateReportRequest(
                {
                    ...validArgs,
                    config: { ...validArgs.config, displaySettings: { showDataLabels: "yes", decimalPrecision: 9 } },
                },
                mockToken
            );

            expect(makeDoitRequest).not.toHaveBeenCalled();
            expect(formatZodError).toHaveBeenCalled();
        });
    });

    describe("handleUpdateReportRequest", () => {
        const mockToken = "fake-token";
        const validArgs = {
            id: "report-1",
            name: "Updated Report",
        };
        const mockUpdatedReport = {
            id: "report-1",
            name: "Updated Report",
            description: "An update via API",
            type: "custom",
            config: { dataSource: "billing" },
            labels: [],
        };

        beforeEach(() => {
            vi.clearAllMocks();
        });

        it("should call makeDoitRequest with correct PATCH URL and body and return success response", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockUpdatedReport);

            await handleUpdateReportRequest(validArgs, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(
                "https://api.doit.com/analytics/v1/reports/report-1",
                mockToken,
                expect.objectContaining({ method: "PATCH", body: { name: "Updated Report" } })
            );
            expect(createSuccessResponse).toHaveBeenCalledWith(expect.stringContaining("report-1"));
        });

        it("should pass customerContext to makeDoitRequest", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockUpdatedReport);

            await handleUpdateReportRequest({ ...validArgs, customerContext: "customer-123" }, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(
                "https://api.doit.com/analytics/v1/reports/report-1",
                mockToken,
                expect.objectContaining({ method: "PATCH", customerContext: "customer-123" })
            );
        });

        it("should return error response when API returns null", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(null);

            await handleUpdateReportRequest(validArgs, mockToken);

            expect(createErrorResponse).toHaveBeenCalledWith(expect.stringContaining("Failed to update report"));
        });

        it("should return error response when makeDoitRequest throws", async () => {
            (makeDoitRequest as vi.Mock).mockRejectedValue(new Error("Network error"));

            await handleUpdateReportRequest(validArgs, mockToken);

            expect(handleGeneralError).toHaveBeenCalledWith(
                expect.any(Error),
                expect.stringContaining("handling update report request")
            );
        });

        it("should return error response when id is missing", async () => {
            const { id: _, ...argsWithoutId } = validArgs;

            await handleUpdateReportRequest(argsWithoutId, mockToken);

            expect(formatZodError).toHaveBeenCalled();
            expect(createErrorResponse).toHaveBeenCalled();
        });

        it("should send only provided fields in the body (partial update)", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockUpdatedReport);
            const partialArgs = { id: "report-1", name: "Only Name" };

            await handleUpdateReportRequest(partialArgs, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(
                "https://api.doit.com/analytics/v1/reports/report-1",
                mockToken,
                expect.objectContaining({
                    method: "PATCH",
                    body: { name: "Only Name" },
                })
            );
        });

        it("should send folderId to move the report", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockUpdatedReport);

            await handleUpdateReportRequest({ id: "report-1", folderId: "root" }, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(
                "https://api.doit.com/analytics/v1/reports/report-1",
                mockToken,
                expect.objectContaining({ method: "PATCH", body: { folderId: "root" } })
            );
        });

        it("should forward count, limit, forecast and filter matching fields on update", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockUpdatedReport);

            await handleUpdateReportRequest({ id: "report-1", config: LIMIT_AND_FORECAST_CONFIG }, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(
                "https://api.doit.com/analytics/v1/reports/report-1",
                mockToken,
                expect.objectContaining({ method: "PATCH", body: { config: LIMIT_AND_FORECAST_CONFIG } })
            );
        });

        it("should send null to remove count, limitByChange and forecastSettings on update", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockUpdatedReport);
            const config = { aggregation: "total", count: null, limitByChange: null, forecastSettings: null };

            await handleUpdateReportRequest({ id: "report-1", config }, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(
                "https://api.doit.com/analytics/v1/reports/report-1",
                mockToken,
                expect.objectContaining({ method: "PATCH", body: { config } })
            );
        });

        it("should send only the supplied displaySettings fields on update", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockUpdatedReport);
            const config = { dataSource: "billing", displaySettings: { showDataLabels: false } };

            await handleUpdateReportRequest({ id: "report-1", config }, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(
                "https://api.doit.com/analytics/v1/reports/report-1",
                mockToken,
                expect.objectContaining({ method: "PATCH", body: { config } })
            );
        });
    });
});
