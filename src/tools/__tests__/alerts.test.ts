import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createErrorResponse, createSuccessResponse, handleGeneralError, makeDoitRequest } from "../../utils/util.js";
import {
    ALERTS_BASE_URL,
    CreateAlertArgumentsSchema,
    createAlertTool,
    handleCreateAlertRequest,
    handleGetAlertRequest,
    handleListAlertsRequest,
    handleUpdateAlertRequest,
    UpdateAlertArgumentsSchema,
    updateAlertTool,
} from "../alerts.js";

vi.mock("../../utils/util.js", async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        createErrorResponse: vi.fn(actual.createErrorResponse),
        createSuccessResponse: vi.fn(actual.createSuccessResponse),
        handleGeneralError: vi.fn(actual.handleGeneralError),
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

const mockAlertBase = {
    id: "7jyrczd6CSh3M8TuQ6Qq",
    name: "Test Alert",
    createTime: 1678628817062,
    updateTime: 1678628938891,
    lastAlerted: null,
    recipients: ["user1@example.com"],
    config: {
        condition: "value",
        currency: "USD",
        metric: { type: "basic", value: "cost" },
        operator: "gt",
        evaluateForEach: "",
        scopes: [{ id: "project_id", type: "fixed", mode: "is", values: ["my-project"] }],
        timeInterval: "month",
        dataSource: "billing",
        value: 500,
    },
};

// Simulates a legacy API response that still includes the deprecated attributions field
const mockAlertLegacy = {
    ...mockAlertBase,
    config: { ...mockAlertBase.config, attributions: ["PvqyGcdFcTHh7aLUdGdf"] },
};

describe("handleGetAlertRequest", () => {
    const mockToken = "fake-token";
    const alertId = "7jyrczd6CSh3M8TuQ6Qq";

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("calls the API with the correct URL when given a valid ID", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue(mockAlertBase);

        await handleGetAlertRequest({ id: alertId }, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(`${ALERTS_BASE_URL}/${alertId}`, mockToken, {
            method: "GET",
            customerContext: undefined,
        });
        expect(createSuccessResponse).toHaveBeenCalledWith(expect.stringContaining(alertId));
    });

    it("returns alerts even when the legacy attributions field is present in the API response", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue(mockAlertLegacy);
        await handleGetAlertRequest({ id: alertId }, mockToken);

        expect(createSuccessResponse).toHaveBeenCalledWith(expect.stringContaining(mockAlertLegacy.id));
    });

    it("returns error when API returns null", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue(null);

        await handleGetAlertRequest({ id: alertId }, mockToken);

        expect(createErrorResponse).toHaveBeenCalledWith(expect.stringContaining("alert"));
    });

    it("delegates to handleGeneralError when makeDoitRequest throws", async () => {
        (makeDoitRequest as vi.Mock).mockRejectedValue(new Error("Network error"));

        await handleGetAlertRequest({ id: alertId }, mockToken);

        expect(handleGeneralError).toHaveBeenCalledWith(expect.any(Error), expect.stringContaining("alert"));
    });

    it("returns a Zod validation error when id is missing", async () => {
        await handleGetAlertRequest({}, mockToken);

        expect(createErrorResponse).toHaveBeenCalled();
        expect(makeDoitRequest).not.toHaveBeenCalled();
    });
});

describe("handleListAlertsRequest", () => {
    const mockToken = "fake-token";

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("returns alerts without attributions in the response", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue({ rowCount: 1, alerts: [mockAlertBase] });

        await handleListAlertsRequest({}, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(`${ALERTS_BASE_URL}?maxResults=40`, mockToken, {
            method: "GET",
            customerContext: undefined,
        });
        expect(createSuccessResponse).toHaveBeenCalledWith(expect.stringContaining(mockAlertBase.id));
    });

    it("returns alerts even when the legacy attributions field is present in the API response", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue({ rowCount: 1, alerts: [mockAlertLegacy] });

        await handleListAlertsRequest({}, mockToken);

        expect(createSuccessResponse).toHaveBeenCalledWith(expect.stringContaining(mockAlertLegacy.id));
    });

    it("appends all provided query params to the URL", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue({ rowCount: 1, alerts: [mockAlertBase] });

        await handleListAlertsRequest(
            { sortBy: "name", sortOrder: "asc", maxResults: "10", pageToken: "tok123", filter: "owner:[me]" },
            mockToken
        );

        expect(makeDoitRequest).toHaveBeenCalledWith(
            `${ALERTS_BASE_URL}?maxResults=10&sortBy=name&sortOrder=asc&pageToken=tok123&filter=owner%3A%5Bme%5D`,
            mockToken,
            { method: "GET", customerContext: undefined }
        );
    });

    it("returns error when API returns null", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue(null);

        await handleListAlertsRequest({}, mockToken);

        expect(createErrorResponse).toHaveBeenCalledWith(expect.stringContaining("alerts"));
    });

    it("returns empty alerts list when alerts array is empty", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue({ rowCount: 0, alerts: [] });

        await handleListAlertsRequest({}, mockToken);

        expect(createSuccessResponse).toHaveBeenCalledWith(expect.stringContaining("alerts"));
    });

    it("omits pageToken from the response when the API does not return one", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue({ rowCount: 1, alerts: [mockAlertBase] });

        await handleListAlertsRequest({}, mockToken);

        const call = (createSuccessResponse as vi.Mock).mock.calls[0][0];
        const parsed = JSON.parse(call);
        expect(parsed).not.toHaveProperty("pageToken");
    });

    it("includes pageToken in the response when the API returns one", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue({
            rowCount: 1,
            alerts: [mockAlertBase],
            pageToken: "next-page-token",
        });

        await handleListAlertsRequest({}, mockToken);

        const call = (createSuccessResponse as vi.Mock).mock.calls[0][0];
        const parsed = JSON.parse(call);
        expect(parsed.pageToken).toBe("next-page-token");
    });

    it("delegates to handleGeneralError when makeDoitRequest throws", async () => {
        (makeDoitRequest as vi.Mock).mockRejectedValue(new Error("Network error"));

        await handleListAlertsRequest({}, mockToken);

        expect(handleGeneralError).toHaveBeenCalledWith(expect.any(Error), expect.stringContaining("alert"));
    });
});

describe("create_alert", () => {
    const mockToken = "fake-token";

    const mockCreateAlertResponse = {
        id: "alert-new-1",
        name: "Test Alert",
        createTime: 1700000000000,
        updateTime: 1700000000000,
        lastAlerted: null,
        recipients: ["user@example.com"],
        config: {
            condition: "value",
            currency: "USD",
            metric: { type: "basic", value: "cost" },
            operator: "gt",
            evaluateForEach: "",
            scopes: [{ id: "project_name", type: "fixed", mode: "is", values: ["my-project"] }],
            timeInterval: "month",
            dataSource: "billing",
            value: 1000,
        },
    };

    const validCreateAlertArgs = {
        name: "Test Alert",
        recipients: ["user@example.com"],
        config: {
            condition: "value",
            currency: "USD" as const,
            metric: { type: "basic", value: "cost" },
            operator: "gt" as const,
            evaluateForEach: "",
            scopes: [{ id: "project_name", type: "fixed" as const, mode: "is" as const, values: ["my-project"] }],
            timeInterval: "month" as const,
            dataSource: "billing",
            value: 1000,
        },
    };

    const minimalCreateAlertArgs = {
        name: "Minimal Alert",
        config: {
            metric: { type: "basic", value: "cost" },
            timeInterval: "month" as const,
            value: 500,
            operator: "gt",
        },
    };

    describe("happy paths", () => {
        it("should create an alert with all fields", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockCreateAlertResponse);

            await handleCreateAlertRequest(validCreateAlertArgs, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(ALERTS_BASE_URL, mockToken, {
                method: "POST",
                body: validCreateAlertArgs,
                customerContext: undefined,
            });
            expect(createSuccessResponse).toHaveBeenCalledWith(expect.stringContaining("alert-new-1"));
        });

        it("should forward ignoreValuesRange and scope matching options", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockCreateAlertResponse);
            const args = {
                ...minimalCreateAlertArgs,
                config: {
                    ...minimalCreateAlertArgs.config,
                    condition: "percentage-change",
                    ignoreValuesRange: { lowerBound: 0, upperBound: 100 },
                    scopes: [
                        {
                            id: "project_name",
                            type: "fixed",
                            mode: "contains",
                            values: ["prod"],
                            caseInsensitive: true,
                            includeNull: true,
                        },
                    ],
                },
            };

            await handleCreateAlertRequest(args, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(ALERTS_BASE_URL, mockToken, {
                method: "POST",
                body: args,
                customerContext: undefined,
            });
        });

        it("should create an alert with only required fields", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockCreateAlertResponse);

            await handleCreateAlertRequest(minimalCreateAlertArgs, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(ALERTS_BASE_URL, mockToken, {
                method: "POST",
                body: minimalCreateAlertArgs,
                customerContext: undefined,
            });
            expect(createSuccessResponse).toHaveBeenCalled();
        });

        it("should send Slack channels for a Slack-only alert", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockCreateAlertResponse);
            const args = {
                ...minimalCreateAlertArgs,
                recipientsSlackChannels: [{ id: "C07N2KUPEUX", workspace: "acme" }],
            };

            await handleCreateAlertRequest(args, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(ALERTS_BASE_URL, mockToken, {
                method: "POST",
                body: args,
                customerContext: undefined,
            });
            expect(createErrorResponse).not.toHaveBeenCalled();
        });

        it("should send Slack channels alongside email recipients", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockCreateAlertResponse);
            const args = {
                ...validCreateAlertArgs,
                recipientsSlackChannels: [
                    { id: "C07N2KUPEUX", workspace: "acme" },
                    { id: "C0SHARED01", shared: true, customerId: "cust-1" },
                ],
            };

            await handleCreateAlertRequest(args, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(ALERTS_BASE_URL, mockToken, {
                method: "POST",
                body: args,
                customerContext: undefined,
            });
        });

        it("should drop discovery-only name and type from Slack channels", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockCreateAlertResponse);

            await handleCreateAlertRequest(
                {
                    ...minimalCreateAlertArgs,
                    recipientsSlackChannels: [
                        { id: "C07N2KUPEUX", workspace: "acme", name: "team-platform-alerts", type: "public" },
                    ],
                },
                mockToken
            );

            expect(makeDoitRequest).toHaveBeenCalledWith(ALERTS_BASE_URL, mockToken, {
                method: "POST",
                body: {
                    ...minimalCreateAlertArgs,
                    recipientsSlackChannels: [{ id: "C07N2KUPEUX", workspace: "acme" }],
                },
                customerContext: undefined,
            });
        });

        it("should accept a shared channel copied from discovery with an empty workspace", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockCreateAlertResponse);
            // Shape returned verbatim by list_alert_slack_channels for a shared channel.
            const discovered = {
                name: "shared-fixture",
                id: "C0SHARED01",
                shared: true,
                type: "public",
                customerId: "cust-1",
                workspace: "",
            };

            await handleCreateAlertRequest(
                { ...minimalCreateAlertArgs, recipientsSlackChannels: [discovered] },
                mockToken
            );

            expect(createErrorResponse).not.toHaveBeenCalled();
            expect(makeDoitRequest).toHaveBeenCalledWith(ALERTS_BASE_URL, mockToken, {
                method: "POST",
                body: {
                    ...minimalCreateAlertArgs,
                    recipientsSlackChannels: [{ id: "C0SHARED01", shared: true, customerId: "cust-1" }],
                },
                customerContext: undefined,
            });
        });
    });

    describe("customerContext and error handling", () => {
        it("should pass customerContext to makeDoitRequest", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockCreateAlertResponse);

            await handleCreateAlertRequest({ ...validCreateAlertArgs, customerContext: "customer-456" }, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(ALERTS_BASE_URL, mockToken, {
                method: "POST",
                body: validCreateAlertArgs,
                customerContext: "customer-456",
            });
        });

        it("should return error response when API returns null", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(null);

            await handleCreateAlertRequest(validCreateAlertArgs, mockToken);

            expect(createErrorResponse).toHaveBeenCalledWith(expect.stringContaining("Failed to create alert"));
        });

        it("should return error response when makeDoitRequest throws", async () => {
            (makeDoitRequest as vi.Mock).mockRejectedValue(new Error("Network error"));

            await handleCreateAlertRequest(validCreateAlertArgs, mockToken);

            expect(handleGeneralError).toHaveBeenCalledWith(expect.any(Error), expect.stringContaining("alert"));
        });
    });

    describe("validation errors", () => {
        it("should reject when name is missing", async () => {
            const { name: _, ...args } = validCreateAlertArgs;
            await handleCreateAlertRequest(args, mockToken);

            expect(createErrorResponse).toHaveBeenCalledWith(expect.stringContaining("name"));
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it("should reject empty string name", async () => {
            await handleCreateAlertRequest({ ...validCreateAlertArgs, name: "" }, mockToken);

            expect(createErrorResponse).toHaveBeenCalledWith(expect.stringContaining("name"));
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it("should reject when config is missing", async () => {
            const { config: _, ...args } = validCreateAlertArgs;
            await handleCreateAlertRequest(args, mockToken);

            expect(createErrorResponse).toHaveBeenCalledWith(expect.stringContaining("config"));
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it("should reject when config.metric is missing", async () => {
            const { metric: _, ...configWithoutMetric } = validCreateAlertArgs.config;
            await handleCreateAlertRequest({ ...validCreateAlertArgs, config: configWithoutMetric }, mockToken);

            expect(createErrorResponse).toHaveBeenCalledWith(expect.stringContaining("metric"));
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it("should reject when config.timeInterval is missing", async () => {
            const { timeInterval: _, ...configWithoutInterval } = validCreateAlertArgs.config;
            await handleCreateAlertRequest({ ...validCreateAlertArgs, config: configWithoutInterval }, mockToken);

            expect(createErrorResponse).toHaveBeenCalledWith(expect.stringContaining("timeInterval"));
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it("should reject when config.value is missing", async () => {
            const { value: _, ...configWithoutValue } = validCreateAlertArgs.config;
            await handleCreateAlertRequest({ ...validCreateAlertArgs, config: configWithoutValue }, mockToken);

            expect(createErrorResponse).toHaveBeenCalledWith(expect.stringContaining("value"));
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it("should reject invalid operator enum", async () => {
            await handleCreateAlertRequest(
                { ...validCreateAlertArgs, config: { ...validCreateAlertArgs.config, operator: "eq" } },
                mockToken
            );

            expect(createErrorResponse).toHaveBeenCalled();
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it("should reject invalid timeInterval enum", async () => {
            await handleCreateAlertRequest(
                { ...validCreateAlertArgs, config: { ...validCreateAlertArgs.config, timeInterval: "minute" } },
                mockToken
            );

            expect(createErrorResponse).toHaveBeenCalled();
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it("should reject invalid currency enum", async () => {
            await handleCreateAlertRequest(
                { ...validCreateAlertArgs, config: { ...validCreateAlertArgs.config, currency: "FAKE" } },
                mockToken
            );

            expect(createErrorResponse).toHaveBeenCalled();
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it("should reject invalid scope type enum", async () => {
            await handleCreateAlertRequest(
                {
                    ...validCreateAlertArgs,
                    config: {
                        ...validCreateAlertArgs.config,
                        scopes: [{ id: "test", type: "invalid_type", mode: "is" }],
                    },
                },
                mockToken
            );

            expect(createErrorResponse).toHaveBeenCalled();
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it("should reject invalid scope mode enum", async () => {
            await handleCreateAlertRequest(
                {
                    ...validCreateAlertArgs,
                    config: {
                        ...validCreateAlertArgs.config,
                        scopes: [{ id: "test", type: "fixed", mode: "invalid_mode" }],
                    },
                },
                mockToken
            );

            expect(createErrorResponse).toHaveBeenCalled();
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it("should reject invalid email in recipients", async () => {
            await handleCreateAlertRequest({ ...validCreateAlertArgs, recipients: ["not-an-email"] }, mockToken);

            expect(createErrorResponse).toHaveBeenCalledWith(expect.stringContaining("email"));
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it("should reject empty metric type", async () => {
            await handleCreateAlertRequest(
                {
                    ...validCreateAlertArgs,
                    config: { ...validCreateAlertArgs.config, metric: { type: "", value: "cost" } },
                },
                mockToken
            );

            expect(createErrorResponse).toHaveBeenCalled();
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it("should reject empty metric value", async () => {
            await handleCreateAlertRequest(
                {
                    ...validCreateAlertArgs,
                    config: { ...validCreateAlertArgs.config, metric: { type: "basic", value: "" } },
                },
                mockToken
            );

            expect(createErrorResponse).toHaveBeenCalled();
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });
    });
});

describe("update_alert", () => {
    const mockToken = "fake-token";
    const alertId = "alert-123";

    const validConfig = {
        metric: { type: "basic", value: "cost" },
        timeInterval: "month" as const,
        value: 2000,
    };

    const validUpdateArgs = {
        id: alertId,
        config: validConfig,
    };

    const fullUpdateArgs = {
        id: alertId,
        name: "Updated Alert",
        recipients: ["updated@example.com"],
        config: {
            condition: "value",
            currency: "USD" as const,
            metric: { type: "basic", value: "cost" },
            operator: "gt" as const,
            evaluateForEach: "",
            scopes: [{ id: "project_name", type: "fixed" as const, mode: "is" as const, values: ["my-project"] }],
            timeInterval: "month" as const,
            dataSource: "billing",
            value: 2000,
        },
    };

    const mockUpdateAlertResponse = {
        id: alertId,
        name: "Updated Alert",
        createTime: 1700000000000,
        updateTime: 1700200000000,
        lastAlerted: null,
        recipients: ["updated@example.com"],
        config: {
            condition: "value",
            currency: "USD",
            metric: { type: "basic", value: "cost" },
            operator: "gt",
            evaluateForEach: "",
            scopes: [],
            timeInterval: "month",
            dataSource: "billing",
            value: 2000,
        },
    };

    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe("happy paths", () => {
        it("should call makeDoitRequest with PATCH, correct URL, and body excludes id", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockUpdateAlertResponse);

            await handleUpdateAlertRequest(validUpdateArgs, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(`${ALERTS_BASE_URL}/${alertId}`, mockToken, {
                method: "PATCH",
                body: { config: validConfig },
                customerContext: undefined,
            });
            expect(createSuccessResponse).toHaveBeenCalledWith(expect.stringContaining(alertId));
        });

        it("should send all fields when all optional fields are provided", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockUpdateAlertResponse);

            await handleUpdateAlertRequest(fullUpdateArgs, mockToken);

            const { id, ...expectedBody } = fullUpdateArgs;
            expect(makeDoitRequest).toHaveBeenCalledWith(`${ALERTS_BASE_URL}/${alertId}`, mockToken, {
                method: "PATCH",
                body: expectedBody,
                customerContext: undefined,
            });
            expect(createSuccessResponse).toHaveBeenCalled();
        });
        it("should forward ignoreValuesRange and scope matching options", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockUpdateAlertResponse);
            const config = {
                ignoreValuesRange: { lowerBound: 10, upperBound: 50 },
                scopes: [
                    {
                        id: "service_description",
                        type: "fixed",
                        mode: "starts_with",
                        values: ["Cloud"],
                        caseInsensitive: true,
                        includeNull: false,
                    },
                ],
            };

            await handleUpdateAlertRequest({ id: alertId, config }, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(`${ALERTS_BASE_URL}/${alertId}`, mockToken, {
                method: "PATCH",
                body: { config },
                customerContext: undefined,
            });
        });

        it("should send null to clear ignoreValuesRange", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockUpdateAlertResponse);

            await handleUpdateAlertRequest({ id: alertId, config: { ignoreValuesRange: null } }, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(`${ALERTS_BASE_URL}/${alertId}`, mockToken, {
                method: "PATCH",
                body: { config: { ignoreValuesRange: null } },
                customerContext: undefined,
            });
        });
    });

    describe("customerContext and error handling", () => {
        it("should pass customerContext to makeDoitRequest", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockUpdateAlertResponse);

            await handleUpdateAlertRequest({ ...validUpdateArgs, customerContext: "cust-123" }, mockToken);

            expect(makeDoitRequest).toHaveBeenCalledWith(
                expect.any(String),
                mockToken,
                expect.objectContaining({ customerContext: "cust-123" })
            );
        });

        it("should return error response when API returns null", async () => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(null);

            await handleUpdateAlertRequest(validUpdateArgs, mockToken);

            expect(createErrorResponse).toHaveBeenCalledWith(expect.stringContaining("Failed to update alert"));
        });

        it("should return error response when makeDoitRequest throws", async () => {
            (makeDoitRequest as vi.Mock).mockRejectedValue(new Error("Network error"));

            await handleUpdateAlertRequest(validUpdateArgs, mockToken);

            expect(handleGeneralError).toHaveBeenCalledWith(expect.any(Error), expect.stringContaining("alert"));
        });
    });

    describe("validation errors", () => {
        it("should reject when id is missing", async () => {
            const { id: _, ...args } = validUpdateArgs;
            await handleUpdateAlertRequest(args, mockToken);

            expect(createErrorResponse).toHaveBeenCalled();
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it("should reject when id is empty string", async () => {
            await handleUpdateAlertRequest({ ...validUpdateArgs, id: "" }, mockToken);

            expect(createErrorResponse).toHaveBeenCalled();
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it.each([
            { name: "Renamed" },
            { recipients: ["recipient@example.com"] },
            { config: { value: 0 } },
            { config: { scopes: [] } },
            { config: { timeInterval: "day" } },
            { recipientsSlackChannels: [{ id: "C07N2KUPEUX", workspace: "acme" }] },
            { recipientsSlackChannels: [] },
            { recipients: [], recipientsSlackChannels: [{ id: "C0SHARED01", shared: true }] },
        ])("should send only supplied patch fields: %j", async (patch) => {
            (makeDoitRequest as vi.Mock).mockResolvedValue(mockUpdateAlertResponse);
            await handleUpdateAlertRequest({ id: alertId, ...patch }, mockToken);
            expect(makeDoitRequest).toHaveBeenCalledWith(`${ALERTS_BASE_URL}/${alertId}`, mockToken, {
                method: "PATCH",
                body: patch,
                customerContext: undefined,
            });
            expect(createErrorResponse).not.toHaveBeenCalled();
        });

        it("should reject when name is empty string", async () => {
            await handleUpdateAlertRequest({ ...validUpdateArgs, name: "" }, mockToken);

            expect(createErrorResponse).toHaveBeenCalled();
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it("should reject invalid email in recipients", async () => {
            await handleUpdateAlertRequest({ ...validUpdateArgs, recipients: ["not-an-email"] }, mockToken);

            expect(createErrorResponse).toHaveBeenCalledWith(expect.stringContaining("email"));
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it("should reject invalid timeInterval enum", async () => {
            await handleUpdateAlertRequest(
                { ...validUpdateArgs, config: { ...validConfig, timeInterval: "minute" } },
                mockToken
            );

            expect(createErrorResponse).toHaveBeenCalled();
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it("should reject invalid operator enum", async () => {
            await handleUpdateAlertRequest(
                { ...validUpdateArgs, config: { ...validConfig, operator: "eq" } },
                mockToken
            );

            expect(createErrorResponse).toHaveBeenCalled();
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it("should reject invalid currency enum", async () => {
            await handleUpdateAlertRequest(
                { ...validUpdateArgs, config: { ...validConfig, currency: "FAKE" } },
                mockToken
            );

            expect(createErrorResponse).toHaveBeenCalled();
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it("should reject invalid scope type enum", async () => {
            await handleUpdateAlertRequest(
                {
                    ...validUpdateArgs,
                    config: {
                        ...validConfig,
                        scopes: [{ id: "test", type: "invalid_type", mode: "is" }],
                    },
                },
                mockToken
            );

            expect(createErrorResponse).toHaveBeenCalled();
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it("should reject invalid scope mode enum", async () => {
            await handleUpdateAlertRequest(
                {
                    ...validUpdateArgs,
                    config: {
                        ...validConfig,
                        scopes: [{ id: "test", type: "fixed", mode: "invalid_mode" }],
                    },
                },
                mockToken
            );

            expect(createErrorResponse).toHaveBeenCalled();
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it("should reject empty metric type", async () => {
            await handleUpdateAlertRequest(
                { ...validUpdateArgs, config: { ...validConfig, metric: { type: "", value: "cost" } } },
                mockToken
            );

            expect(createErrorResponse).toHaveBeenCalled();
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        it("should reject empty metric value", async () => {
            await handleUpdateAlertRequest(
                { ...validUpdateArgs, config: { ...validConfig, metric: { type: "basic", value: "" } } },
                mockToken
            );

            expect(createErrorResponse).toHaveBeenCalled();
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });
    });
});

describe("alert API contracts", () => {
    const config = { metric: { type: "basic", value: "cost" }, timeInterval: "day", operator: "gt", value: 10 };
    it("rejects an empty alert patch", () => {
        expect(UpdateAlertArgumentsSchema.safeParse({ id: "test" }).success).toBe(false);
        expect(UpdateAlertArgumentsSchema.safeParse({ id: "test", config: {} }).success).toBe(false);
        expect(UpdateAlertArgumentsSchema.safeParse({ id: "test", recipients: [] }).success).toBe(true);
    });
    it("requires the create operator, accepts API defaults without inserting patch defaults", () => {
        const { operator: _, ...missingOperator } = config;
        expect(CreateAlertArgumentsSchema.safeParse({ name: "test", config: missingOperator }).success).toBe(false);
        const scopes = [{ id: "project_id", type: "fixed", values: ["test"] }];
        expect(CreateAlertArgumentsSchema.parse({ name: "test", config: { ...config, scopes } })).toEqual({
            name: "test",
            config: { ...config, scopes },
        });
        expect(UpdateAlertArgumentsSchema.parse({ id: "test", config: { scopes } })).toEqual({
            id: "test",
            config: { scopes },
        });
    });
    it.each([
        { timeInterval: "hour" },
        { condition: "forecasted" },
        { condition: "percentage" },
        { dataSource: "invalid" },
    ])("rejects unsupported config values on create and update: %j", (invalid) => {
        expect(CreateAlertArgumentsSchema.safeParse({ name: "test", config: { ...config, ...invalid } }).success).toBe(
            false
        );
        expect(UpdateAlertArgumentsSchema.safeParse({ id: "test", config: invalid }).success).toBe(false);
    });
    it.each(["value", "percentage-change", "forecast"])("accepts condition %s", (condition) => {
        expect(CreateAlertArgumentsSchema.safeParse({ name: "test", config: { ...config, condition } }).success).toBe(
            true
        );
    });
    it.each(["billing", "billing-datahub", "kubernetes-utilization", "tokenomics"])(
        "accepts dataSource %s",
        (dataSource) => {
            expect(UpdateAlertArgumentsSchema.safeParse({ id: "test", config: { dataSource } }).success).toBe(true);
        }
    );
    it("rejects create alert names longer than 64 characters", () => {
        expect(CreateAlertArgumentsSchema.safeParse({ name: "x".repeat(65), config }).success).toBe(false);
    });
    it.each([
        ["create_alert", createAlertTool],
        ["update_alert", updateAlertTool],
    ])("%s advertises recipientsSlackChannels in its input schema", (_name, tool) => {
        const property = (tool.inputSchema as any).properties.recipientsSlackChannels;
        expect(property).toMatchObject({ type: "array", maxItems: 50 });
        expect(property.items.required).toEqual(["id"]);
        expect(Object.keys(property.items.properties).sort()).toEqual(["customerId", "id", "shared", "workspace"]);
    });
    it.each([
        { id: "C1", workspace: "acme" },
        { id: "C1", workspace: "acme", shared: false },
        { id: "C1", shared: true },
        { id: "C1", shared: true, customerId: "cust-1" },
        { id: "C1", shared: true, workspace: "" },
    ])("accepts Slack channel shape %j on create and update", (channel) => {
        expect(
            CreateAlertArgumentsSchema.safeParse({ name: "test", config, recipientsSlackChannels: [channel] }).success
        ).toBe(true);
        expect(UpdateAlertArgumentsSchema.safeParse({ id: "test", recipientsSlackChannels: [channel] }).success).toBe(
            true
        );
    });
    it.each([
        { id: "", workspace: "acme" },
        { workspace: "acme" },
        { id: "C1" },
        { id: "C1", shared: false },
        { id: "C1", workspace: "" },
        { id: "C1", shared: false, workspace: "" },
        { id: "C1", shared: true, workspace: "acme" },
        { id: "C1", workspace: "acme", customerId: "" },
    ])("rejects Slack channel shape %j on create and update", (channel) => {
        expect(
            CreateAlertArgumentsSchema.safeParse({ name: "test", config, recipientsSlackChannels: [channel] }).success
        ).toBe(false);
        expect(UpdateAlertArgumentsSchema.safeParse({ id: "test", recipientsSlackChannels: [channel] }).success).toBe(
            false
        );
    });
    it("rejects more than 50 Slack channels and a null channel list", () => {
        const channels = Array.from({ length: 51 }, (_, i) => ({ id: `C${i}`, workspace: "acme" }));
        expect(
            CreateAlertArgumentsSchema.safeParse({ name: "test", config, recipientsSlackChannels: channels }).success
        ).toBe(false);
        expect(UpdateAlertArgumentsSchema.safeParse({ id: "test", recipientsSlackChannels: null }).success).toBe(false);
    });
    it("preserves saved Slack channels when an update omits them", async () => {
        let saved = {
            id: "fixture",
            name: "Before",
            recipients: [] as string[],
            recipientsSlackChannels: [{ id: "C07N2KUPEUX", workspace: "acme" }],
            config,
        };
        vi.mocked(makeDoitRequest).mockImplementation(async (_url, _token, options) => {
            if (options?.method === "PATCH") saved = { ...saved, ...(options.body as any) };
            return structuredClone(saved);
        });
        await handleUpdateAlertRequest({ id: "fixture", name: "After" }, "token");
        expect(vi.mocked(makeDoitRequest).mock.calls[0][2]?.body).toEqual({ name: "After" });
        const response = await handleGetAlertRequest({ id: "fixture" }, "token");
        expect(JSON.parse(response.content[0].text).recipientsSlackChannels).toEqual([
            { id: "C07N2KUPEUX", workspace: "acme" },
        ]);
    });
    it("preserves unrelated configuration and recipients across sequential partial updates and readback", async () => {
        let saved = {
            id: "fixture",
            name: "Before",
            recipients: ["owner@example.com"],
            config: {
                ...config,
                currency: "EUR",
                condition: "value",
                scopes: [{ id: "project_id", type: "fixed", values: ["test"] }],
            },
        };
        vi.mocked(makeDoitRequest).mockImplementation(async (_url, _token, options) => {
            if (options?.method === "PATCH") {
                const patch = options.body as any;
                saved = { ...saved, ...patch, config: { ...saved.config, ...patch.config } };
            }
            return structuredClone(saved);
        });
        await handleUpdateAlertRequest({ id: "fixture", name: "After", customerContext: "switched" }, "token");
        await handleUpdateAlertRequest({ id: "fixture", config: { value: 0 }, customerContext: "switched" }, "token");
        const response = await handleGetAlertRequest({ id: "fixture", customerContext: "switched" }, "token");
        expect(JSON.parse(response.content[0].text)).toMatchObject({
            name: "After",
            recipients: ["owner@example.com"],
            config: {
                ...config,
                value: 0,
                currency: "EUR",
                condition: "value",
                scopes: [{ id: "project_id", type: "fixed", values: ["test"] }],
            },
        });
        expect(
            vi.mocked(makeDoitRequest).mock.calls.every(([, , options]) => options?.customerContext === "switched")
        ).toBe(true);
    });
});
