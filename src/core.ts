import type { OpenAPIV3 } from "openapi-types";
import { mergeOpenApiSpecs } from "./tools/generated/mergeSpecs.js";
import generatedToolsOpenApiSpecV1 from "./tools/generated/openapi.json" with { type: "json" };
import generatedToolsOpenApiSpecV2 from "./tools/generated/openapi-v2.json" with { type: "json" };

const generatedToolsOpenApiSpec = mergeOpenApiSpecs(
    generatedToolsOpenApiSpecV1 as unknown as OpenAPIV3.Document,
    generatedToolsOpenApiSpecV2 as unknown as OpenAPIV3.Document
);

export * from "./docs/cloudConnectSkill.js";
export {
    CLOUDFLOW_AUTHORING_GUIDE,
    CLOUDFLOW_BUILDER_HINT,
    CLOUDFLOW_CODENODE_HINT,
    CLOUDFLOW_INSTRUCTIONS,
} from "./docs/cloudflowGuidance.js";
export * from "./docs/datahubOnboardingSkill.js";
export { SERVER_INSTRUCTIONS } from "./docs/serverInstructions.js";
export { CLOUDFLOW_GUIDE_URI, SKILL_GUIDE_POINTERS, withSkillGuidePointers } from "./docs/skillGuidePointers.js";
export * from "./prompts/index.js";
export * from "./skills/index.js";
export { ListAccountTeamArgumentsSchema, listAccountTeamTool } from "./tools/accountTeam.js";
export {
    CreateAlertArgumentsSchema,
    createAlertTool,
    GetAlertArgumentsSchema,
    getAlertTool,
    ListAlertsArgumentsSchema,
    listAlertsTool,
    UpdateAlertArgumentsSchema,
    updateAlertTool,
} from "./tools/alerts.js";
export {
    CreateAllocationArgumentsSchema,
    createAllocationTool,
    GetAllocationArgumentsSchema,
    getAllocationTool,
    ListAllocationsArgumentsSchema,
    listAllocationsTool,
    UpdateAllocationArgumentsSchema,
    updateAllocationTool,
} from "./tools/allocations.js";
export {
    CreateAnnotationArgumentsSchema,
    createAnnotationTool,
    GetAnnotationArgumentsSchema,
    getAnnotationTool,
    ListAnnotationsArgumentsSchema,
    listAnnotationsTool,
    UpdateAnnotationArgumentsSchema,
    updateAnnotationTool,
} from "./tools/annotations.js";
export {
    AnomaliesArgumentsSchema,
    AnomalyArgumentsSchema,
    anomaliesTool,
    anomalyTool,
} from "./tools/anomalies.js";
export {
    GetAssetArgumentsSchema,
    getAssetTool,
    ListAssetsArgumentsSchema,
    listAssetsTool,
} from "./tools/assets.js";
export { AskAvaSyncArgumentsSchema, askAvaSyncTool } from "./tools/ava.js";
export {
    GetAwsAccountArgumentsSchema,
    GetCloudConnectSupportedFeaturesArgumentsSchema,
    getAwsAccountTool,
    getCloudConnectSupportedFeaturesTool,
} from "./tools/awsAccounts.js";
export {
    CreateBudgetArgumentsSchema,
    createBudgetTool,
    GetBudgetArgumentsSchema,
    getBudgetTool,
    ListBudgetsArgumentsSchema,
    listBudgetsTool,
    UpdateBudgetArgumentsSchema,
    updateBudgetTool,
} from "./tools/budgets.js";
export {
    ChangeCustomerArgumentsSchema,
    changeCustomerTool,
    handleChangeCustomerRequest,
} from "./tools/changeCustomer.js";
export * from "./tools/cloudConnect.js";
export {
    FindCloudDiagramsArgumentsSchema,
    findCloudDiagramsTool,
    GetCloudDiagramComponentsArgumentsSchema,
    GetCloudDiagramCostSnapshotArgumentsSchema,
    GetCloudDiagramResourceRelationshipsArgumentsSchema,
    GetCloudDiagramsStatsArgumentsSchema,
    getCloudDiagramComponentsTool,
    getCloudDiagramCostSnapshotTool,
    getCloudDiagramResourceRelationshipsTool,
    getCloudDiagramsStatsTool,
    ListCloudDiagramActivityGroupsArgumentsSchema,
    ListCloudDiagramNodeActivitiesArgumentsSchema,
    listCloudDiagramActivityGroupsTool,
    listCloudDiagramNodeActivitiesTool,
    SearchCloudDiagramsArgumentsSchema,
    searchCloudDiagramsTool,
} from "./tools/cloudDiagrams.js";
export {
    BuildCloudflowArgumentsSchema,
    buildCloudflowTool,
    CreateCloudFlowConnectionArgumentsSchema,
    createCloudFlowConnectionTool,
    GetCloudFlowConnectionArgumentsSchema,
    GetCloudFlowTemplateArgumentsSchema,
    getCloudFlowConnectionTool,
    getCloudFlowTemplateTool,
    ListCloudFlowConnectionsArgumentsSchema,
    ListCloudFlowsArgumentsSchema,
    ListCloudFlowTemplatesArgumentsSchema,
    listCloudFlowConnectionsTool,
    listCloudFlowsTool,
    listCloudFlowTemplatesTool,
    RefineCloudflowArgumentsSchema,
    refineCloudflowTool,
    TriggerCloudFlowArgumentsSchema,
    triggerCloudFlowTool,
    UpdateCloudFlowConnectionArgumentsSchema,
    updateCloudFlowConnectionTool,
} from "./tools/cloudflow.js";
export {
    CloudIncidentArgumentsSchema,
    CloudIncidentsArgumentsSchema,
    cloudIncidentsTool,
    cloudIncidentTool,
} from "./tools/cloudIncidents.js";
export {
    GetCommitmentArgumentsSchema,
    getCommitmentTool,
    ListCommitmentsArgumentsSchema,
    listCommitmentsTool,
} from "./tools/commitmentManager.js";
export {
    ComposerRecipeSchema,
    SaveComposerRecipeArgumentsSchema,
    saveComposerRecipeTool,
    ValidateComposerRecipeArgumentsSchema,
    validateComposerRecipeTool,
} from "./tools/composer.js";
export { ConfirmActionArgumentsSchema, confirmActionTool } from "./tools/confirmAction.js";
export {
    CreateDatahubDatasetArgumentsSchema,
    createDatahubDatasetTool,
    GetDatahubDatasetArgumentsSchema,
    getDatahubDatasetTool,
    ListDatahubDatasetsArgumentsSchema,
    listDatahubDatasetsTool,
    UpdateDatahubDatasetArgumentsSchema,
    updateDatahubDatasetTool,
} from "./tools/datahubDatasets.js";
export { SendDatahubEventsArgumentsSchema, sendDatahubEventsTool } from "./tools/datahubEvents.js";
export { DimensionArgumentsSchema, dimensionTool } from "./tools/dimension.js";
export { DimensionsArgumentsSchema, dimensionsTool } from "./tools/dimensions.js";
export {
    CreateFolderArgumentsSchema,
    createFolderTool,
    GetFolderArgumentsSchema,
    getFolderTool,
    ListFoldersArgumentsSchema,
    listFoldersTool,
    UpdateFolderArgumentsSchema,
    updateFolderTool,
} from "./tools/folders.js";
export { generateTools } from "./tools/generated/generateTools.js";
export type { GeneratedTool } from "./tools/generated/types.js";
export { COVERED_ENDPOINTS, HAND_WRITTEN_TOOLS, RESULT_PAGED_TOOLS } from "./tools/handWrittenTools.js";
export {
    GetInsightArgumentsSchema,
    GetInsightResourcesArgumentsSchema,
    getInsightResourcesTool,
    getInsightTool,
    ListInsightsArgumentsSchema,
    listOptimizationRecommendationsTool,
    PostInsightResultArgumentsSchema,
    postInsightResultTool,
    UpdateInsightStatusArgumentsSchema,
    updateInsightStatusTool,
} from "./tools/insights.js";
export {
    GetInvoiceArgumentsSchema,
    getInvoiceTool,
    ListInvoicesArgumentsSchema,
    listInvoicesTool,
} from "./tools/invoices.js";
export {
    AssignObjectsToLabelArgumentsSchema,
    assignObjectsToLabelTool,
    CreateLabelArgumentsSchema,
    createLabelTool,
    GetLabelArgumentsSchema,
    GetLabelAssignmentsArgumentsSchema,
    getLabelAssignmentsTool,
    getLabelTool,
    ListLabelsArgumentsSchema,
    listLabelsTool,
    UpdateLabelArgumentsSchema,
    updateLabelTool,
} from "./tools/labels.js";
export { ListOrganizationsArgumentsSchema, listOrganizationsTool } from "./tools/organizations.js";
export { CloudOverviewArgumentsSchema, cloudOverviewTool } from "./tools/overview.js";
export {
    GetResourcePermissionsArgumentsSchema,
    getResourcePermissionsTool,
    UpdateResourcePermissionsArgumentsSchema,
    updateResourcePermissionsTool,
} from "./tools/permissions.js";
export { ListPlatformsArgumentsSchema, listPlatformsTool } from "./tools/platforms.js";
export { ListProductsArgumentsSchema, listProductsTool } from "./tools/products.js";
export {
    CompareSpendArgumentsSchema,
    CostBreakdownArgumentsSchema,
    CostTrendArgumentsSchema,
    compareSpendTool,
    costBreakdownTool,
    costTrendTool,
} from "./tools/queryHelpers.js";
export {
    CreateReportArgumentsSchema,
    createReportTool,
    GetReportConfigArgumentsSchema,
    GetReportResultsArgumentsSchema,
    getReportConfigTool,
    getReportResultsTool,
    ReportsArgumentsSchema,
    RunQueryArgumentsSchema,
    reportsTool,
    runQueryTool,
    UpdateReportArgumentsSchema,
    updateReportTool,
} from "./tools/reports.js";
export { ListRolesArgumentsSchema, listRolesTool } from "./tools/roles.js";
export { SearchCustomersArgumentsSchema, searchCustomersTool } from "./tools/searchCustomers.js";
export {
    GetActiveThemeArgumentsSchema,
    GetThemeArgumentsSchema,
    getActiveThemeTool,
    getThemeTool,
    ListThemesArgumentsSchema,
    listThemesTool,
    SetActiveThemeArgumentsSchema,
    setActiveThemeTool,
    UpdateThemeArgumentsSchema,
    updateThemeTool,
} from "./tools/themes.js";
export {
    CreateTicketArgumentsSchema,
    CreateTicketCommentArgumentsSchema,
    createTicketCommentTool,
    createTicketTool,
    GetTicketArgumentsSchema,
    getTicketTool,
    ListTicketCommentsArgumentsSchema,
    ListTicketsArgumentsSchema,
    listTicketCommentsTool,
    listTicketsTool,
} from "./tools/tickets.js";
export {
    InviteUserArgumentsSchema,
    inviteUserTool,
    ListUsersArgumentsSchema,
    listUsersTool,
    UpdateUserArgumentsSchema,
    updateUserTool,
} from "./tools/users.js";
export {
    handleValidateUserRequest,
    parseValidatedUserResponse,
    ValidateUserArgumentsSchema,
    validateUserTool,
} from "./tools/validateUser.js";
export * from "./utils/approval.js";
export { SERVER_NAME, SERVER_NAME_WEB, SERVER_VERSION, USER_AGENT } from "./utils/consts.js";
export {
    CONTINUATION_TOKEN_PREFIX,
    type ContinuationDraft,
    type ContinuationPayload,
    type ContinuationPosition,
    hashScope,
    isContinuationToken,
    signContinuation,
    verifyContinuation,
} from "./utils/continuation.js";
export { DEMO_TOKEN } from "./utils/demoData.js";
export {
    finalizeToolResponse,
    MAX_TOOL_RESULT_CHARS,
    measureToolResponse,
    type ResponseLimitContext,
    type ToolResponseMetrics,
} from "./utils/responseLimit.js";
export {
    assertResultPagingScope,
    CONTINUATION_SCOPE_MESSAGE,
    DEFAULT_CONTINUATION_TTL_SECONDS,
    EXPIRED_CONTINUATION_MESSAGE,
    FOREIGN_PAGE_TOKEN_MESSAGE,
    INVALID_CONTINUATION_MESSAGE,
    MISSING_SCOPE_MESSAGE,
    needsResultPageToken,
    RESULT_PAGE_BUDGET_CHARS,
    RESULT_PAGE_TOKEN_DESCRIPTION,
    RESULT_PAGE_TOKEN_SCHEMA,
    type ResultPagingOptions,
    withResultPageToken,
    withResultPageTokenInputSchema,
} from "./utils/resultPaging.js";
export { executeToolHandler, type ToolHandlerOptions } from "./utils/toolsHandler.js";
export {
    type ConsoleRequestEnv,
    configureDoiTApiBase,
    runWithConsoleEnv,
    runWithTracking,
    type TrackingContext,
} from "./utils/util.js";
export { generatedToolsOpenApiSpec };
