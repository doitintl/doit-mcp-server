import {
    CLIENT_CAPABILITIES_META_KEY,
    CLIENT_INFO_META_KEY,
    PROTOCOL_VERSION_META_KEY,
    ProtocolError,
    ProtocolErrorCode,
    Server,
} from "@modelcontextprotocol/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { CLOUDFLOW_AUTHORING_GUIDE } from "../docs/cloudflowGuidance.js";
import { SERVER_INSTRUCTIONS } from "../docs/serverInstructions.js";
import { SKILL_GUIDE_POINTERS } from "../docs/skillGuidePointers.js";
import { prompts } from "../prompts/index.js";
import { SKILL_RESOURCES } from "../skills/index.js";
import { CLOUD_CONNECT_TOOLS } from "../tools/cloudConnect.js";
import {
    handleSaveComposerRecipeRequest,
    handleValidateComposerRecipeRequest,
    saveComposerRecipeTool,
    validateComposerRecipeTool,
} from "../tools/composer.js";
import { SERVER_VERSION } from "../utils/consts.js";
import { withResultPageTokenInputSchema } from "../utils/resultPaging.js";
import { BEHAVIORAL_TEXT, schemaDescriptions } from "./behavioralText.js";

// Only the Server class is mocked, for two reasons:
//
// 1. ProtocolError/ProtocolErrorCode must stay real. v1 imported them from a separate
//    `types.js` this mock never touched; in v2 they share a module with Server, so a
//    bare auto-mock would stub out the error class the handlers throw and every
//    `toThrow` assertion would see an empty error.
// 2. Server keeps a constructible default implementation, so `createServer()` works even
//    where no test has set one yet. A bare vi.fn() would make `new Server(...)` return
//    undefined. Per-test behaviour is still set via mockImplementation.
vi.mock("@modelcontextprotocol/server", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@modelcontextprotocol/server")>()),
    // A class, not an arrow: src/server.ts calls `new Server(...)`, and since Vitest 4 a
    // mock invoked with `new` needs a constructible implementation.
    Server: vi.fn(
        class {
            setRequestHandler = vi.fn();
            connect = vi.fn();
            notification = vi.fn();
            getClientVersion = vi.fn();
            getNegotiatedProtocolVersion = vi.fn();
        }
    ),
}));
vi.mock(import("../tools/composer.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleSaveComposerRecipeRequest: vi.fn(),
    handleValidateComposerRecipeRequest: vi.fn(),
}));
vi.mock(import("../tools/overview.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleCloudOverviewRequest: vi.fn(),
}));
vi.mock(import("../tools/cloudIncidents.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleCloudIncidentsRequest: vi.fn(),
    handleCloudIncidentRequest: vi.fn(),
}));
vi.mock(import("../tools/anomalies.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleAnomaliesRequest: vi.fn(),
    handleAnomalyRequest: vi.fn(),
}));
vi.mock(import("../tools/ava.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleAskAvaSyncRequest: vi.fn(),
}));
vi.mock(import("../tools/reports.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleReportsRequest: vi.fn(),
    handleRunQueryRequest: vi.fn(),
    handleGetReportResultsRequest: vi.fn(),
    handleGetReportConfigRequest: vi.fn(),
    handleCreateReportRequest: vi.fn(),
    handleUpdateReportRequest: vi.fn(),
}));
vi.mock(import("../tools/validateUser.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleValidateUserRequest: vi.fn(),
}));
vi.mock(import("../tools/dimensions.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleDimensionsRequest: vi.fn(),
}));
vi.mock(import("../tools/dimension.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleDimensionRequest: vi.fn(),
}));
vi.mock(import("../tools/tickets.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleCreateTicketCommentRequest: vi.fn(),
    handleCreateTicketRequest: vi.fn(),
    handleGetTicketRequest: vi.fn(),
    handleListTicketCommentsRequest: vi.fn(),
    handleListTicketsRequest: vi.fn(),
}));
vi.mock(import("../tools/invoices.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleListInvoicesRequest: vi.fn(),
    handleGetInvoiceRequest: vi.fn(),
}));
vi.mock(import("../tools/allocations.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleListAllocationsRequest: vi.fn(),
    handleGetAllocationRequest: vi.fn(),
    handleCreateAllocationRequest: vi.fn(),
    handleUpdateAllocationRequest: vi.fn(),
}));
vi.mock(import("../tools/assets.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleGetAssetRequest: vi.fn(),
    handleListAssetsRequest: vi.fn(),
}));
vi.mock(import("../tools/alerts.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleListAlertsRequest: vi.fn(),
    handleGetAlertRequest: vi.fn(),
    handleCreateAlertRequest: vi.fn(),
    handleUpdateAlertRequest: vi.fn(),
}));
vi.mock(import("../tools/cloudflow.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleTriggerCloudFlowRequest: vi.fn(),
    handleRefineCloudflowRequest: vi.fn(),
}));
vi.mock(import("../tools/organizations.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleListOrganizationsRequest: vi.fn(),
}));
vi.mock(import("../tools/users.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleListUsersRequest: vi.fn(),
    handleUpdateUserRequest: vi.fn(),
    handleInviteUserRequest: vi.fn(),
}));
vi.mock(import("../tools/roles.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleListRolesRequest: vi.fn(),
}));
vi.mock(import("../tools/labels.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleListLabelsRequest: vi.fn(),
    handleGetLabelRequest: vi.fn(),
    handleCreateLabelRequest: vi.fn(),
    handleUpdateLabelRequest: vi.fn(),
    handleGetLabelAssignmentsRequest: vi.fn(),
    handleAssignObjectsToLabelRequest: vi.fn(),
}));
vi.mock(import("../tools/datahubDatasets.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleListDatahubDatasetsRequest: vi.fn(),
    handleGetDatahubDatasetRequest: vi.fn(),
    handleCreateDatahubDatasetRequest: vi.fn(),
    handleUpdateDatahubDatasetRequest: vi.fn(),
}));
vi.mock(import("../tools/datahubEvents.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleSendDatahubEventsRequest: vi.fn(),
}));
vi.mock(import("../tools/cloudDiagrams.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleFindCloudDiagramsRequest: vi.fn(),
}));
vi.mock(import("../tools/budgets.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleListBudgetsRequest: vi.fn(),
    handleGetBudgetRequest: vi.fn(),
    handleCreateBudgetRequest: vi.fn(),
    handleUpdateBudgetRequest: vi.fn(),
}));
vi.mock(import("../tools/annotations.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleListAnnotationsRequest: vi.fn(),
    handleGetAnnotationRequest: vi.fn(),
    handleCreateAnnotationRequest: vi.fn(),
    handleUpdateAnnotationRequest: vi.fn(),
}));
vi.mock(import("../tools/commitmentManager.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    handleListCommitmentsRequest: vi.fn(),
    handleGetCommitmentRequest: vi.fn(),
}));
vi.mock(import("../utils/util.js"), async (importOriginal) => ({
    ...(await importOriginal()),
    createErrorResponse: vi.fn((msg) => ({ content: [{ type: "text", text: msg }] })),
    createSuccessResponse: vi.fn((text) => ({ content: [{ type: "text", text }] })),
    formatZodError: vi.fn((error) => `Formatted Zod Error: ${error.message}`),
    handleGeneralError: vi.fn((_error, context) => ({
        content: [{ type: "text", text: `General Error: ${context}` }],
    })),
    DOIT_API_BASE: "https://api.doit.com",
    makeDoitRequest: vi.fn(),
}));

const setRequestHandlerMock = vi.fn();
(Server as any).mockImplementation(
    class {
        setRequestHandler = setRequestHandlerMock;
        connect = vi.fn();
        notification = vi.fn();
        // Client identity now comes from the SDK's own initialize path via these
        // accessors, replacing the closure the deleted custom handler populated.
        getClientVersion = vi.fn(() => ({ name: "test-client", version: "1.2.3" }));
        getNegotiatedProtocolVersion = vi.fn(() => "2025-06-18");
    }
);

import {
    createServer,
    handleAnomaliesRequest,
    handleAnomalyRequest,
    handleAskAvaSyncRequest,
    handleAssignObjectsToLabelRequest,
    handleCloudIncidentRequest,
    handleCloudIncidentsRequest,
    handleCreateAllocationRequest,
    handleCreateDatahubDatasetRequest,
    handleCreateLabelRequest,
    handleCreateTicketCommentRequest,
    handleCreateTicketRequest,
    handleDimensionRequest,
    handleDimensionsRequest,
    handleGeneralError,
    handleGetAlertRequest,
    handleGetAllocationRequest,
    handleGetAssetRequest,
    handleGetCommitmentRequest,
    handleGetDatahubDatasetRequest,
    handleGetInvoiceRequest,
    handleGetLabelAssignmentsRequest,
    handleGetReportResultsRequest,
    handleGetTicketRequest,
    handleListAlertsRequest,
    handleListAllocationsRequest,
    handleListAssetsRequest,
    handleListCommitmentsRequest,
    handleListDatahubDatasetsRequest,
    handleListInvoicesRequest,
    handleListTicketCommentsRequest,
    handleListTicketsRequest,
    handleReportsRequest,
    handleRunQueryRequest,
    handleSendDatahubEventsRequest,
    handleTriggerCloudFlowRequest,
    handleUpdateAllocationRequest,
    handleUpdateDatahubDatasetRequest,
    handleUpdateLabelRequest,
    handleUpdateReportRequest,
    handleValidateUserRequest,
} from "../server.js";
import { listAccountTeamTool } from "../tools/accountTeam.js";
import { createAlertTool, getAlertTool, listAlertsTool, updateAlertTool } from "../tools/alerts.js";
import {
    createAllocationTool,
    getAllocationTool,
    listAllocationsTool,
    updateAllocationTool,
} from "../tools/allocations.js";
import {
    createAnnotationTool,
    getAnnotationTool,
    listAnnotationsTool,
    updateAnnotationTool,
} from "../tools/annotations.js";
import { anomaliesTool, anomalyTool } from "../tools/anomalies.js";
import { getAssetTool, listAssetsTool } from "../tools/assets.js";
import { askAvaSyncTool } from "../tools/ava.js";
import { getAwsAccountTool, getCloudConnectSupportedFeaturesTool } from "../tools/awsAccounts.js";
import { createBudgetTool, getBudgetTool, listBudgetsTool, updateBudgetTool } from "../tools/budgets.js";
import { changeCustomerTool } from "../tools/changeCustomer.js";
import {
    findCloudDiagramsTool,
    getCloudDiagramComponentsTool,
    getCloudDiagramCostSnapshotTool,
    getCloudDiagramResourceRelationshipsTool,
    getCloudDiagramsStatsTool,
    listCloudDiagramActivityGroupsTool,
    listCloudDiagramNodeActivitiesTool,
    searchCloudDiagramsTool,
} from "../tools/cloudDiagrams.js";
import {
    buildCloudflowTool,
    createCloudFlowConnectionTool,
    getCloudFlowConnectionTool,
    getCloudFlowTemplateTool,
    handleRefineCloudflowRequest,
    listCloudFlowConnectionsTool,
    listCloudFlowsTool,
    listCloudFlowTemplatesTool,
    refineCloudflowTool,
    triggerCloudFlowTool,
    updateCloudFlowConnectionTool,
} from "../tools/cloudflow.js";
import { cloudIncidentsTool, cloudIncidentTool } from "../tools/cloudIncidents.js";
import { getCommitmentTool, listCommitmentsTool } from "../tools/commitmentManager.js";
import { confirmActionTool } from "../tools/confirmAction.js";
import {
    createDatahubDatasetTool,
    getDatahubDatasetTool,
    listDatahubDatasetsTool,
    updateDatahubDatasetTool,
} from "../tools/datahubDatasets.js";
import { sendDatahubEventsTool } from "../tools/datahubEvents.js";
import { dimensionTool } from "../tools/dimension.js";
import { dimensionsTool } from "../tools/dimensions.js";
import { createFolderTool, getFolderTool, listFoldersTool, updateFolderTool } from "../tools/folders.js";
import { generatedTools } from "../tools/generated/registry.js";
import {
    getInsightResourcesTool,
    getInsightTool,
    listOptimizationRecommendationsTool,
    postInsightResultTool,
    updateInsightStatusTool,
} from "../tools/insights.js";
import { getInvoiceTool, listInvoicesTool } from "../tools/invoices.js";
import {
    assignObjectsToLabelTool,
    createLabelTool,
    getLabelAssignmentsTool,
    getLabelTool,
    listLabelsTool,
    updateLabelTool,
} from "../tools/labels.js";
import { listOrganizationsTool } from "../tools/organizations.js";
import { cloudOverviewTool } from "../tools/overview.js";
import { getResourcePermissionsTool, updateResourcePermissionsTool } from "../tools/permissions.js";
import { listPlatformsTool } from "../tools/platforms.js";
import { listProductsTool } from "../tools/products.js";
import { compareSpendTool, costBreakdownTool, costTrendTool } from "../tools/queryHelpers.js";
import {
    createReportTool,
    getReportConfigTool,
    getReportResultsTool,
    reportsTool,
    runQueryTool,
    updateReportTool,
} from "../tools/reports.js";
import { listRolesTool } from "../tools/roles.js";
import { searchCustomersTool } from "../tools/searchCustomers.js";
import {
    getActiveThemeTool,
    getThemeTool,
    listThemesTool,
    setActiveThemeTool,
    updateThemeTool,
} from "../tools/themes.js";
import {
    createTicketCommentTool,
    createTicketTool,
    getTicketTool,
    listTicketCommentsTool,
    listTicketsTool,
} from "../tools/tickets.js";
import { inviteUserTool, listUsersTool, updateUserTool } from "../tools/users.js";
import { validateUserTool } from "../tools/validateUser.js";
import { zodToMcpInputSchema } from "../utils/schemaHelpers.js";
import * as utilModule from "../utils/util.js";

const generatedToolDefinitions = generatedTools.map((tool) => ({
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: zodToMcpInputSchema(tool.zodSchema),
    annotations: tool.annotations,
    securitySchemes: tool.securitySchemes,
}));

const createErrorResponseSpy = vi.spyOn(utilModule, "createErrorResponse");
const formatZodErrorSpy = vi.spyOn(utilModule, "formatZodError");

const originalProcessEnv = process.env;
let _server: any;

// Unsigned JWT shaped like a DoiT API key; isDoitEmployee only decodes the payload.
const fakeApiKey = (payload: Record<string, unknown>) =>
    `e30.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.sig`;

beforeEach(() => {
    vi.resetAllMocks();
    process.env = { ...originalProcessEnv, DOIT_API_KEY: "fake-token" };
    (Server as any).mockImplementation(
        class {
            setRequestHandler = setRequestHandlerMock;
            connect = vi.fn();
            notification = vi.fn();
            // Client identity now comes from the SDK's own initialize path via these
            // accessors, replacing the closure the deleted custom handler populated.
            getClientVersion = vi.fn(() => ({ name: "test-client", version: "1.2.3" }));
            getNegotiatedProtocolVersion = vi.fn(() => "2025-06-18");
        }
    );
    _server = createServer();
    formatZodErrorSpy.mockClear();
    createErrorResponseSpy.mockClear();
});

afterEach(() => {
    process.env = originalProcessEnv;
});

describe("createServer", () => {
    it("creates a Server instance with correct name and version", () => {
        expect(Server).toHaveBeenCalledWith(
            { name: "doit-mcp-server", version: SERVER_VERSION },
            {
                capabilities: {
                    tools: {},
                    prompts: {},
                    resources: {},
                    extensions: { "io.modelcontextprotocol/skills": {} },
                },
                instructions: SERVER_INSTRUCTIONS,
            }
        );
    });

    it("keeps CloudFlow workflow and runtime rules out of global instructions", () => {
        const [, options] = (Server as any).mock.calls[0];

        expect(options.instructions).toContain(SERVER_INSTRUCTIONS);
        expect(options.instructions).not.toMatch(/CloudFlow|codeNode|test-run|\$nodes/);
    });

    it("registers handlers for all required schemas", () => {
        expect(setRequestHandlerMock).toHaveBeenCalledWith("tools/list", expect.any(Function));
        expect(setRequestHandlerMock).toHaveBeenCalledWith("prompts/list", expect.any(Function));
        expect(setRequestHandlerMock).toHaveBeenCalledWith("prompts/get", expect.any(Function));
        expect(setRequestHandlerMock).toHaveBeenCalledWith("resources/list", expect.any(Function));
        expect(setRequestHandlerMock).toHaveBeenCalledWith("resources/read", expect.any(Function));
        expect(setRequestHandlerMock).toHaveBeenCalledWith("tools/call", expect.any(Function));
    });
});

describe("tools/list handler", () => {
    // `envelope` is present only on 2026-07-28 requests; 2025-era clients cannot load skills.
    const legacyCtx = { mcpReq: { id: 1 } };
    const skillsCtx = {
        mcpReq: {
            id: 1,
            envelope: {
                [PROTOCOL_VERSION_META_KEY]: "2026-07-28",
                [CLIENT_CAPABILITIES_META_KEY]: { extensions: { "io.modelcontextprotocol/skills": {} } },
            },
        },
    };

    it("hides employee-only tools from a customer key", async () => {
        process.env.DOIT_API_KEY = fakeApiKey({ sub: "user@example.com" });
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "tools/list")?.[1];

        const { tools } = await handler({}, legacyCtx);

        expect(tools.map((tool: { name: string }) => tool.name)).not.toContain("search_customers");
        expect(tools.map((tool: { name: string }) => tool.name)).toContain("list_assets");
    });

    it.each([
        ["a @doit.com email", { sub: "Doer@DoiT.com", CustomerID: "customer-123" }],
        ["the legacy DoitEmployee claim", { sub: "doer@example.com", DoitEmployee: true }],
    ])("shows employee-only tools to an employee key with %s", async (_label, payload) => {
        process.env.DOIT_API_KEY = fakeApiKey(payload);
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "tools/list")?.[1];

        const { tools } = await handler({}, legacyCtx);

        expect(tools.map((tool: { name: string }) => tool.name)).toContain("search_customers");
    });

    it.each([
        ["a lookalike email domain", fakeApiKey({ sub: "user@notdoit.com" })],
        ["a key that is not a JWT", "fake-token"],
    ])("hides employee-only tools from %s", async (_label, key) => {
        process.env.DOIT_API_KEY = key;
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "tools/list")?.[1];

        const { tools } = await handler({}, legacyCtx);

        expect(tools.map((tool: { name: string }) => tool.name)).not.toContain("search_customers");
    });

    it("does not call the validate endpoint", async () => {
        process.env.DOIT_API_KEY = fakeApiKey({ sub: "employee@doit.com" });
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "tools/list")?.[1];

        await handler({}, legacyCtx);

        expect(handleValidateUserRequest).not.toHaveBeenCalled();
    });

    it("returns all registered tools in order", async () => {
        process.env.DOIT_API_KEY = fakeApiKey({ sub: "employee@doit.com" });
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "tools/list")?.[1];

        const response = await handler({}, skillsCtx);

        expect(response).toEqual({
            tools: [
                ...CLOUD_CONNECT_TOOLS,
                validateComposerRecipeTool,
                saveComposerRecipeTool,
                cloudOverviewTool,
                cloudIncidentsTool,
                cloudIncidentTool,
                anomaliesTool,
                anomalyTool,
                reportsTool,
                runQueryTool,
                costBreakdownTool,
                costTrendTool,
                compareSpendTool,
                listOptimizationRecommendationsTool,
                getInsightResourcesTool,
                getInsightTool,
                postInsightResultTool,
                updateInsightStatusTool,
                getReportResultsTool,
                getReportConfigTool,
                createReportTool,
                updateReportTool,
                validateUserTool,
                dimensionsTool,
                dimensionTool,
                listTicketsTool,
                getTicketTool,
                listTicketCommentsTool,
                createTicketCommentTool,
                createTicketTool,
                listInvoicesTool,
                getInvoiceTool,
                listAllocationsTool,
                getAllocationTool,
                createAllocationTool,
                updateAllocationTool,
                listAssetsTool,
                getAssetTool,
                searchCustomersTool,
                listAlertsTool,
                getAlertTool,
                createAlertTool,
                updateAlertTool,

                triggerCloudFlowTool,
                listCloudFlowsTool,
                listCloudFlowConnectionsTool,
                getCloudFlowConnectionTool,
                createCloudFlowConnectionTool,
                updateCloudFlowConnectionTool,
                listCloudFlowTemplatesTool,
                getCloudFlowTemplateTool,
                refineCloudflowTool,
                buildCloudflowTool,
                listOrganizationsTool,
                listPlatformsTool,
                listUsersTool,
                updateUserTool,
                inviteUserTool,
                listRolesTool,
                listProductsTool,
                listLabelsTool,
                getLabelTool,
                createLabelTool,
                updateLabelTool,
                getLabelAssignmentsTool,
                assignObjectsToLabelTool,
                listFoldersTool,
                getFolderTool,
                createFolderTool,
                updateFolderTool,
                listThemesTool,
                getThemeTool,
                getActiveThemeTool,
                setActiveThemeTool,
                updateThemeTool,
                getAwsAccountTool,
                getCloudConnectSupportedFeaturesTool,
                listDatahubDatasetsTool,
                getDatahubDatasetTool,
                createDatahubDatasetTool,
                updateDatahubDatasetTool,
                sendDatahubEventsTool,
                findCloudDiagramsTool,
                getCloudDiagramsStatsTool,
                searchCloudDiagramsTool,
                getCloudDiagramCostSnapshotTool,
                getCloudDiagramResourceRelationshipsTool,
                listCloudDiagramActivityGroupsTool,
                listCloudDiagramNodeActivitiesTool,
                getCloudDiagramComponentsTool,
                listBudgetsTool,
                getBudgetTool,
                createBudgetTool,
                updateBudgetTool,
                listAnnotationsTool,
                getAnnotationTool,
                createAnnotationTool,
                updateAnnotationTool,
                listCommitmentsTool,
                getCommitmentTool,
                listAccountTeamTool,
                getResourcePermissionsTool,
                updateResourcePermissionsTool,
                askAvaSyncTool,
                confirmActionTool,
                ...generatedToolDefinitions,
            ].map(withResultPageTokenInputSchema),
        });
    });

    it("names the skill guide in tool descriptions for a client without native Skills support", async () => {
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "tools/list")?.[1];
        const { tools } = await handler({}, legacyCtx);
        const listed = new Map(tools.map((tool: { name: string; description: string }) => [tool.name, tool]));

        for (const [name, pointer] of Object.entries(SKILL_GUIDE_POINTERS)) {
            expect(listed.get(name)?.description.endsWith(` ${pointer}`), name).toBe(true);
        }
        expect(listed.get("list_cloudflows")?.description).not.toContain("doit://docs/cloudflow-authoring");
    });

    it("leaves tool descriptions unchanged for a client with native Skills support", async () => {
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "tools/list")?.[1];
        const { tools } = await handler({}, skillsCtx);

        for (const tool of tools) {
            for (const pointer of new Set(Object.values(SKILL_GUIDE_POINTERS)))
                expect(tool.description, tool.name).not.toContain(pointer);
        }
    });

    it("includes a generated tool for a non-blacklisted OpenAPI operation", async () => {
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "tools/list")?.[1];

        const response = await handler({}, legacyCtx);

        expect(generatedToolDefinitions.length).toBeGreaterThan(0);
        expect(response.tools).toEqual(expect.arrayContaining([expect.objectContaining({ name: "delete_alert" })]));
    });

    // The connector directory requires an applicable true hint for both reads and writes.
    it("every listed tool has a title and appropriate read/write hints", async () => {
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "tools/list")?.[1];
        const { tools } = await handler({}, legacyCtx);
        // change_customer is registered only by the remote Worker (for DoiT employees), so check
        // it alongside the stdio list.
        for (const tool of [...tools, changeCustomerTool]) {
            expect(tool.title?.trim(), tool.name).toBeTruthy();
            expect(typeof tool.annotations?.readOnlyHint, tool.name).toBe("boolean");
            expect(typeof tool.annotations?.destructiveHint, tool.name).toBe("boolean");
            expect(tool.annotations?.readOnlyHint && tool.annotations?.destructiveHint, tool.name).toBeFalsy();
        }
    });

    /** Mutating tools that previously lacked MCP hints: destructive annotations carry the confirmation signal. */
    it("list_tools: user, invite, and DataHub mutating tools expose destructive hints", async () => {
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "tools/list")?.[1];
        const { tools } = await handler({}, legacyCtx);
        const names = [
            "update_user",
            "invite_user",
            "create_datahub_dataset",
            "update_datahub_dataset",
            "send_datahub_events",
        ] as const;
        for (const name of names) {
            const tool = tools.find((t: { name: string }) => t.name === name);
            expect(tool, name).toBeDefined();
            expect(tool.annotations).toEqual({
                readOnlyHint: false,
                destructiveHint: true,
                openWorldHint: true,
            });
        }
    });

    // Directory review (e.g. the Claude Connectors Directory) rejects tool text that tells the
    // model how to behave: always calling other tools, asking the user, or what it may claim.
    // Descriptions say what a tool does and when it applies; confirmation rides on annotations.
    it("no tool description or server instruction prescribes model behavior", async () => {
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "tools/list")?.[1];
        const { tools } = await handler({}, legacyCtx);
        // Generated from upstream OpenAPI descriptions that say "Agents should present consentUrl …
        // and poll" and "call again after a few seconds". The fix belongs in the spec; remove each
        // entry once the snapshot is refreshed from a spec without that wording.
        const upstreamSpecExceptions = new Set(["create_signup_request", "get_datahub_invoice_import"]);

        for (const tool of [...tools, changeCustomerTool]) {
            if (upstreamSpecExceptions.has(tool.name)) continue;
            expect(tool.description, tool.name).not.toMatch(BEHAVIORAL_TEXT);
            for (const [path, text] of schemaDescriptions(tool.inputSchema, tool.name)) {
                expect(text, path).not.toMatch(BEHAVIORAL_TEXT);
            }
        }
        expect(SERVER_INSTRUCTIONS).not.toMatch(BEHAVIORAL_TEXT);
    });

    // A description that points at a tool which doesn't exist sends the model to a dead end.
    it("every tool name a description mentions is a real tool", async () => {
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "tools/list")?.[1];
        const { tools } = await handler({}, legacyCtx);
        const listed = [...tools, changeCustomerTool];
        const names = new Set(listed.map((tool: { name: string }) => tool.name));
        // Tool-shaped words that are not tools: a column name in the DataHub export description, and
        // API error codes that the custom metric and DataHub invoice import descriptions document.
        const notToolNames = new Set([
            "export_time",
            "delete_blocked_by_dependencies",
            "import_in_progress",
            "import_partially_written",
        ]);
        const toolLike =
            /\b(?:list|get|create|update|delete|run|search|find|send|trigger|refine|build|export|import|test_run|set|assign|invite|validate|ask|confirm|change|post)_[a-z0-9_]+\b/g;
        for (const tool of listed) {
            const texts = [
                tool.description,
                ...schemaDescriptions(tool.inputSchema, tool.name).map(([, text]) => text),
            ];
            for (const mention of texts.join("\n").match(toolLike) ?? []) {
                if (notToolNames.has(mention)) continue;
                expect(names.has(mention), `${tool.name} mentions ${mention}`).toBe(true);
            }
        }
    });

    it("run_query names the DoiT Cloud Analytics API it calls", async () => {
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "tools/list")?.[1];
        const { tools } = await handler({}, legacyCtx);
        const runQuery = tools.find((t: { name: string }) => t.name === "run_query");
        expect(runQuery.description).toContain("DoiT Cloud Analytics API");
        expect(runQuery.description).toContain("https://developer.doit.com/reference/query");
    });
});

describe("prompts/list handler", () => {
    it("returns a non-empty list of prompts with name and description fields", async () => {
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "prompts/list")?.[1];

        const response = await handler();

        expect(response.prompts.length).toBeGreaterThan(0);
        expect(response.prompts[0]).toHaveProperty("name");
        expect(response.prompts[0]).toHaveProperty("description");
        expect(response.prompts[0]).not.toHaveProperty("text");
    });

    it("exposes only snake_case names", async () => {
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "prompts/list")?.[1];

        const response = await handler();
        const names: string[] = response.prompts.map((p: { name: string }) => p.name);
        const snakeCasePattern = /^[a-z][a-z0-9_]*$/;

        for (const name of names) {
            expect(name).toMatch(snakeCasePattern);
        }
    });

    it("includes every prompt defined in the prompts module", async () => {
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "prompts/list")?.[1];

        const response = await handler();
        const names: string[] = response.prompts.map((p: { name: string }) => p.name);

        for (const prompt of prompts) {
            expect(names).toContain(prompt.name);
        }
    });
});

describe("prompts/get handler", () => {
    const TEST_PROMPT_NAMES = ["__test_multi__", "__test_args__", "__test_no_args__"];

    afterEach(() => {
        for (const name of TEST_PROMPT_NAMES) {
            const idx = prompts.findIndex((p) => p.name === name);
            if (idx !== -1) prompts.splice(idx, 1);
        }
    });

    it("returns description and a single message for a snake_case prompt name", async () => {
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "prompts/get")?.[1];

        const response = await handler({ params: { name: "filter_fields_reference" } });

        expect(response).toHaveProperty("description");
        expect(response).toHaveProperty("messages");
        expect(response.messages).toHaveLength(1);
        expect(response.messages[0].role).toBe("user");
        expect(response.messages[0].content.type).toBe("text");
        expect(response.messages[0].content.text).toBeTruthy();
    });

    it("returns all messages for a multi-message prompt", async () => {
        const multiMessagePrompt = {
            name: "__test_multi__",
            description: "Multi-message test prompt",
            messages: [
                { role: "user" as const, text: "Hello" },
                { role: "assistant" as const, text: "How can I help?" },
                { role: "user" as const, text: "Tell me about costs." },
            ],
        };
        prompts.push(multiMessagePrompt); // this will be cleaned up by the afterEach hook

        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "prompts/get")?.[1];
        const response = await handler({ params: { name: "__test_multi__" } });

        expect(response.messages).toHaveLength(3);
        expect(response.messages[0]).toEqual({ role: "user", content: { type: "text", text: "Hello" } });
        expect(response.messages[1]).toEqual({ role: "assistant", content: { type: "text", text: "How can I help?" } });
        expect(response.messages[2]).toEqual({ role: "user", content: { type: "text", text: "Tell me about costs." } });
    });

    it("throws McpError with InvalidParams for an unknown prompt name", async () => {
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "prompts/get")?.[1];

        await expect(handler({ params: { name: "nonexistent-prompt" } })).rejects.toThrow(ProtocolError);
        await expect(handler({ params: { name: "nonexistent-prompt" } })).rejects.toMatchObject({
            code: ProtocolErrorCode.InvalidParams,
            message: expect.stringContaining("nonexistent-prompt"),
        });
    });

    it("returns messages with only the provided arguments appended, ignoring missing ones", async () => {
        prompts.push({
            name: "__test_args__",
            description: "Test prompt with required args",
            text: "Please handle the following request.",
            arguments: [
                { name: "arg1", description: "First arg", required: true },
                { name: "arg2", description: "Second arg", required: true },
            ],
        });

        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "prompts/get")?.[1];
        const response = await handler({
            params: { name: "__test_args__", arguments: { arg1: "value" } },
        });

        expect(response.messages).toHaveLength(1);
        expect(response.messages[0].content.text).toBe("Please handle the following request.\n\narg1: value");
    });

    it("appends required arguments as key-value pairs after the last message", async () => {
        prompts.push({
            name: "__test_args__",
            description: "Test prompt with required args",
            text: "Please handle the following request.",
            arguments: [
                { name: "name", description: "User name", required: true },
                { name: "id", description: "User ID", required: true },
            ],
        });

        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "prompts/get")?.[1];
        const response = await handler({
            params: { name: "__test_args__", arguments: { name: "Alice", id: "42" } },
        });

        expect(response.messages).toHaveLength(1);
        expect(response.messages[0].content.text).toBe("Please handle the following request.\n\nname: Alice\nid: 42");
    });

    it("appends arguments only to the last message in a multi-message prompt", async () => {
        prompts.push({
            name: "__test_args__",
            description: "Multi-message prompt with args",
            messages: [
                { role: "user" as const, text: "What should I do?" },
                { role: "assistant" as const, text: "I will trigger the flow." },
            ],
            arguments: [{ name: "flowID", description: "Flow ID", required: true }],
        });

        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "prompts/get")?.[1];
        const response = await handler({
            params: { name: "__test_args__", arguments: { flowID: "flow-7" } },
        });

        expect(response.messages).toHaveLength(2);
        expect(response.messages[0].content.text).toBe("What should I do?");
        expect(response.messages[1].content.text).toBe("I will trigger the flow.\n\nflowID: flow-7");
    });

    it("returns prompt for expert_inquiries with expected message and arguments", async () => {
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "prompts/get")?.[1];
        const response = await handler({ params: { name: "expert_inquiries" } });

        expect(response).toHaveProperty("description");
        expect(response.description).toContain("expert inquiries");
        expect(response.messages).toHaveLength(1);
        expect(response.messages[0].role).toBe("user");
        expect(response.messages[0].content.type).toBe("text");
        expect(response.messages[0].content.text).toContain("expert inquiries");
        expect(response.messages[0].content.text).toContain("support API");
    });

    it("returns prompt for expert_inquiries with arguments appended to message", async () => {
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "prompts/get")?.[1];
        const response = await handler({
            params: {
                name: "expert_inquiries",
                arguments: { platform: "aws" },
            },
        });

        expect(response.messages).toHaveLength(1);
        expect(response.messages[0].content.text).toContain("platform: aws");
    });

    it("returns prompt for search_expert_inquiries with expected structure and content", async () => {
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "prompts/get")?.[1];
        const response = await handler({ params: { name: "search_expert_inquiries" } });

        expect(response.description).toContain("expert inquiries");
        expect(response.messages).toHaveLength(1);
        expect(response.messages[0].role).toBe("user");
        const text: string = response.messages[0].content.text;
        expect(text).toContain("list_tickets");
        expect(text).toContain("with a pageSize=20");
        expect(text).toContain("pageToken and the same pageSize=20 on every subsequent call");
        expect(text).toContain("Do not retrieve more than 5 pages");
    });

    it("appends arguments to search_expert_inquiries message", async () => {
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "prompts/get")?.[1];
        const response = await handler({
            params: { name: "search_expert_inquiries", arguments: { keyword: "billing", platform: "gcp" } },
        });

        const text: string = response.messages[0].content.text;
        expect(text).toContain("keyword: billing");
        expect(text).toContain("platform: gcp");
    });

    it("does not alter message text when no arguments are provided", async () => {
        prompts.push({
            name: "__test_no_args__",
            description: "Prompt without arguments",
            text: "Static prompt text with no placeholders",
        });

        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "prompts/get")?.[1];
        const response = await handler({ params: { name: "__test_no_args__" } });

        expect(response.messages[0].content.text).toBe("Static prompt text with no placeholders");
    });
});

describe("resources/list handler", () => {
    it("lists the CloudFlow authoring guide", async () => {
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "resources/list")?.[1];

        const response = await handler();

        expect(response).toEqual({
            resources: [
                ...SKILL_RESOURCES,
                {
                    uri: "doit://docs/cloudflow-authoring",
                    name: "CloudFlow authoring guide",
                    description: "Runtime contracts for authoring, repairing and verifying CloudFlow flows.",
                    mimeType: "text/markdown",
                },
            ],
        });
    });
});

describe("resources/read handler", () => {
    const getHandler = () => setRequestHandlerMock.mock.calls.find((call) => call[0] === "resources/read")?.[1];

    it("returns the guide for its own URI", async () => {
        const response = await getHandler()({ params: { uri: "doit://docs/cloudflow-authoring" } });

        expect(response).toEqual({
            contents: [
                {
                    uri: "doit://docs/cloudflow-authoring",
                    mimeType: "text/markdown",
                    text: CLOUDFLOW_AUTHORING_GUIDE,
                },
            ],
        });
    });

    it("throws InvalidParams for an unknown URI", async () => {
        await expect(getHandler()({ params: { uri: "doit://docs/nope" } })).rejects.toThrow(ProtocolError);
        await expect(getHandler()({ params: { uri: "doit://docs/nope" } })).rejects.toThrow(
            /Unknown resource: doit:\/\/docs\/nope/
        );
    });
});

describe("tools/call handler", () => {
    const mockRequest = (name: string, args: any) => ({ params: { name, arguments: args } });

    // The SDK passes a per-request context as the handler's second argument. `envelope` is
    // only present on 2026-07-28 requests; it is absent (undefined) on 2025-era requests.
    const mockCtx = (envelope?: Record<string, unknown>) => ({
        mcpReq: { id: 1, envelope, notify: vi.fn(async () => {}) },
    });

    const getCallToolHandler = () => {
        const handler = setRequestHandlerMock.mock.calls.find((call) => call[0] === "tools/call")?.[1];
        return (request: any, ctx: any = mockCtx()) => handler(request, ctx);
    };

    describe("tracking context", () => {
        const captureTrackingContext = async (ctx: any) => {
            let captured: utilModule.TrackingContext | undefined;
            (handleCloudIncidentsRequest as any).mockImplementation(async () => {
                captured = utilModule.getTrackingContext();
                return { content: [] };
            });
            await getCallToolHandler()(mockRequest("get_cloud_incidents", {}), ctx);
            return captured;
        };

        it("reads client identity and protocol version from the 2026-07-28 request envelope", async () => {
            const ctx = mockCtx({
                [PROTOCOL_VERSION_META_KEY]: "2026-07-28",
                [CLIENT_INFO_META_KEY]: { name: "modern-client", version: "9.9.9" },
            });

            expect(await captureTrackingContext(ctx)).toMatchObject({
                mcpClient: "modern-client",
                mcpClientVersion: "9.9.9",
                mcpProtocolVersion: "2026-07-28",
                mcpTool: "get_cloud_incidents",
            });
            expect(_server.getClientVersion).not.toHaveBeenCalled();
            expect(_server.getNegotiatedProtocolVersion).not.toHaveBeenCalled();
        });

        it("falls back to the initialize-time accessors on 2025-era requests (no envelope)", async () => {
            expect(await captureTrackingContext(mockCtx())).toMatchObject({
                mcpClient: "test-client",
                mcpClientVersion: "1.2.3",
                mcpProtocolVersion: "2025-06-18",
            });
        });

        it("keeps the envelope's protocol version when the optional client info is absent", async () => {
            const ctx = mockCtx({ [PROTOCOL_VERSION_META_KEY]: "2026-07-28" });

            expect(await captureTrackingContext(ctx)).toMatchObject({
                mcpClient: "test-client",
                mcpProtocolVersion: "2026-07-28",
            });
        });
    });

    describe("progress notifications", () => {
        it("sends progress through the per-request ctx.mcpReq.notify", async () => {
            (handleRefineCloudflowRequest as any).mockImplementation(
                async (_args: unknown, _token: string, onProgress?: (message: string) => Promise<void>) => {
                    await onProgress?.("step 1");
                    return { content: [] };
                }
            );
            const ctx = mockCtx();

            await getCallToolHandler()(
                { params: { name: "refine_cloudflow", arguments: {}, _meta: { progressToken: "tok-1" } } },
                ctx
            );

            expect(ctx.mcpReq.notify).toHaveBeenCalledWith({
                method: "notifications/progress",
                params: { progressToken: "tok-1", progress: 0, message: "step 1" },
            });
            expect(_server.notification).not.toHaveBeenCalled();
        });

        it("treats a progressToken of 0 as a real token", async () => {
            (handleRefineCloudflowRequest as any).mockImplementation(
                async (_args: unknown, _token: string, onProgress?: (message: string) => Promise<void>) => {
                    await onProgress?.("step 1");
                    return { content: [] };
                }
            );
            const ctx = mockCtx();

            await getCallToolHandler()(
                { params: { name: "refine_cloudflow", arguments: {}, _meta: { progressToken: 0 } } },
                ctx
            );

            expect(ctx.mcpReq.notify).toHaveBeenCalledWith({
                method: "notifications/progress",
                params: { progressToken: 0, progress: 0, message: "step 1" },
            });
        });

        it("passes no progress callback when the request has no progressToken", async () => {
            await getCallToolHandler()(mockRequest("refine_cloudflow", {}));

            expect(handleRefineCloudflowRequest).toHaveBeenCalledWith({}, "fake-token", undefined);
        });
    });

    it("rejects a direct employee-only call from a customer key with a clear error", async () => {
        process.env.DOIT_API_KEY = fakeApiKey({ sub: "user@example.com" });

        const response = await getCallToolHandler()(mockRequest("search_customers", {}));

        expect(response).toEqual({
            content: [{ type: "text", text: "search_customers is available only to DoiT employees" }],
        });
    });

    it("returns Unauthorized when DOIT_API_KEY is missing", async () => {
        process.env.DOIT_API_KEY = undefined;
        const response = await getCallToolHandler()(mockRequest("list_cloud_incidents", {}));

        expect(createErrorResponseSpy).toHaveBeenCalled();
        expect(response).toEqual({ content: [{ type: "text", text: "Unauthorized" }] });
    });

    it("returns Unknown tool error for unrecognised tool names", async () => {
        const response = await getCallToolHandler()(mockRequest("unknown_tool", {}));

        expect(createErrorResponseSpy).toHaveBeenCalled();
        expect(response).toEqual({ content: [{ type: "text", text: "Unknown tool: unknown_tool" }] });
    });

    it("handles ZodError and returns a formatted error response", async () => {
        (handleCloudIncidentsRequest as any).mockImplementation(() => {
            throw new z.ZodError([{ path: ["invalid"], message: "Invalid field", code: "custom" }]);
        });

        const response = await getCallToolHandler()(mockRequest("get_cloud_incidents", { invalid: "args" }));

        expect(formatZodErrorSpy).toHaveBeenCalled();
        expect(createErrorResponseSpy).toHaveBeenCalled();
        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("Formatted Zod Error") }],
        });
    });

    it("handles general errors and returns a generic error response", async () => {
        (handleCloudIncidentsRequest as any).mockImplementation(() => {
            throw new Error("API request failed");
        });

        const response = await getCallToolHandler()(mockRequest("get_cloud_incidents", {}));

        expect(handleGeneralError).toHaveBeenCalledWith(expect.any(Error), "handling tool request");
        expect(response).toEqual({ content: [{ type: "text", text: "General Error: handling tool request" }] });
    });

    const toolRoutingCases: Array<[string, string, any, any]> = [
        ["get_cloud_incidents", "get_cloud_incidents", { filter: "status:open" }, handleCloudIncidentsRequest],
        ["get_cloud_incident", "get_cloud_incident", { id: "incident-123" }, handleCloudIncidentRequest],
        ["get_anomalies", "get_anomalies", { filter: "severity:high" }, handleAnomaliesRequest],
        ["get_anomaly", "get_anomaly", { id: "anomaly-456" }, handleAnomalyRequest],
        ["list_reports", "list_reports", { type: "cost" }, handleReportsRequest],
        ["run_query", "run_query", { config: {} }, handleRunQueryRequest],
        ["get_report_results", "get_report_results", { reportId: "report-789" }, handleGetReportResultsRequest],
        ["update_report", "update_report", { id: "report-1", name: "Updated" }, handleUpdateReportRequest],
        [
            "validate_composer_recipe",
            "validate_composer_recipe",
            { recipe: { query: {} } },
            handleValidateComposerRecipeRequest,
        ],
        [
            "save_composer_recipe",
            "save_composer_recipe",
            {
                recipe: {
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
                },
            },
            handleSaveComposerRecipeRequest,
        ],
        ["validate_user", "validate_user", { email: "test@example.com" }, handleValidateUserRequest],
        ["list_dimensions", "list_dimensions", { filter: "type:fixed" }, handleDimensionsRequest],
        ["get_dimension", "get_dimension", { id: "dimension-abc" }, handleDimensionRequest],
        ["list_tickets", "list_tickets", { pageSize: 5 }, handleListTicketsRequest],
        ["get_ticket", "get_ticket", { id: "12345" }, handleGetTicketRequest],
        ["list_ticket_comments", "list_ticket_comments", { ticketId: "12345" }, handleListTicketCommentsRequest],
        [
            "create_ticket_comment",
            "create_ticket_comment",
            { ticketId: "12345", body: "test" },
            handleCreateTicketCommentRequest,
        ],
        [
            "create_ticket",
            "create_ticket",
            {
                ticket: {
                    body: "Billing issue",
                    created: "2026-04-22T00:00:00Z",
                    platform: "amazon_web_services",
                    product: "billing",
                    severity: "high",
                    subject: "Billing question",
                },
            },
            handleCreateTicketRequest,
        ],
        ["list_invoices", "list_invoices", { pageToken: "next-page-token" }, handleListInvoicesRequest],
        ["get_invoice", "get_invoice", { id: "invoice-123" }, handleGetInvoiceRequest],
        ["list_allocations", "list_allocations", { pageToken: "next-page-token" }, handleListAllocationsRequest],
        ["get_allocation", "get_allocation", { id: "allocation-123" }, handleGetAllocationRequest],
        [
            "create_allocation",
            "create_allocation",
            { name: "Test", rule: { components: [{ key: "env", type: "label", values: ["prod"] }] } },
            handleCreateAllocationRequest,
        ],
        [
            "update_allocation",
            "update_allocation",
            {
                id: "allocation-123",
                name: "Updated",
                rule: { components: [{ key: "env", type: "label", values: ["staging"] }] },
            },
            handleUpdateAllocationRequest,
        ],
        ["list_assets", "list_assets", { pageToken: "next-page" }, handleListAssetsRequest],
        ["get_asset", "get_asset", { id: "asset-123" }, handleGetAssetRequest],
        ["list_alerts", "list_alerts", { sortBy: "name", sortOrder: "asc" }, handleListAlertsRequest],
        ["get_alert", "get_alert", { id: "alert-123" }, handleGetAlertRequest],
        ["create_label", "create_label", { name: "Test", color: "blue" }, handleCreateLabelRequest],
        ["update_label", "update_label", { id: "label-1", name: "Updated" }, handleUpdateLabelRequest],
        ["get_label_assignments", "get_label_assignments", { id: "label-1" }, handleGetLabelAssignmentsRequest],
        [
            "assign_objects_to_label",
            "assign_objects_to_label",
            { id: "label-1", add: [{ objectId: "report-1", objectType: "report" }] },
            handleAssignObjectsToLabelRequest,
        ],
        ["list_datahub_datasets", "list_datahub_datasets", {}, handleListDatahubDatasetsRequest],
        ["get_datahub_dataset", "get_datahub_dataset", { name: "My Custom Dataset" }, handleGetDatahubDatasetRequest],
        [
            "create_datahub_dataset",
            "create_datahub_dataset",
            { name: "New Dataset", description: "A dataset" },
            handleCreateDatahubDatasetRequest,
        ],
        [
            "update_datahub_dataset",
            "update_datahub_dataset",
            { name: "My Dataset", description: "Updated" },
            handleUpdateDatahubDatasetRequest,
        ],
        [
            "send_datahub_events",
            "send_datahub_events",
            { events: [{ provider: "Datadog", time: "2024-03-10T23:00:00Z" }] },
            handleSendDatahubEventsRequest,
        ],
        [
            "trigger_cloud_flow (with body)",
            "trigger_cloud_flow",
            { flowID: "flow-456", requestBodyJson: { key: "value" } },
            handleTriggerCloudFlowRequest,
        ],
        [
            "trigger_cloud_flow (without body)",
            "trigger_cloud_flow",
            { flowID: "flow-789" },
            handleTriggerCloudFlowRequest,
        ],
        ["list_commitments", "list_commitments", {}, handleListCommitmentsRequest],
        ["get_commitment", "get_commitment", { id: "commitment-1" }, handleGetCommitmentRequest],
        ["ask_ava_sync", "ask_ava_sync", { question: "What is my spend?" }, handleAskAvaSyncRequest],
    ];

    // Hand-written tools gated by the server-side approval flow (confirm_action two-phase
    // commit) — see WRITE_GATED_SUMMARIES in toolsHandler.ts. Generated DELETE tools are
    // gated too; that path is covered in toolsHandler.test.ts rather than routed here.
    const WRITE_GATED_TOOL_NAMES = new Set<string>(["save_composer_recipe"]);

    it.each(toolRoutingCases)("routes %s to the correct handler", async (_label, toolName, args, handler) => {
        const first = await getCallToolHandler()(mockRequest(toolName, args));
        if (WRITE_GATED_TOOL_NAMES.has(toolName)) {
            const envelope = JSON.parse(first.content[0].text);
            expect(envelope.status).toBe("approval_required");
            const confirmation = mockRequest("confirm_action", {
                approvalToken: envelope.approvalToken,
            });
            await getCallToolHandler()(confirmation);
        }
        expect(handler).toHaveBeenCalledWith(args, "fake-token");
    });
});
