import { needsResultPageToken, withResultPageTokenInputSchema } from "../utils/resultPaging.js";
import { createAlertTool, getAlertTool, updateAlertTool } from "./alerts.js";
import { getAllocationTool } from "./allocations.js";
import { getAnnotationTool } from "./annotations.js";
import { anomaliesTool } from "./anomalies.js";
import { getAssetTool, listAssetsTool } from "./assets.js";
import { askAvaSyncTool } from "./ava.js";
import { createBudgetTool, getBudgetTool, updateBudgetTool } from "./budgets.js";
import { CLOUD_CONNECT_TOOLS } from "./cloudConnect.js";
import {
    getCloudDiagramComponentsTool,
    getCloudDiagramCostSnapshotTool,
    getCloudDiagramResourceRelationshipsTool,
    searchCloudDiagramsTool,
} from "./cloudDiagrams.js";
import {
    buildCloudflowTool,
    refineCloudflowTool,
    triggerCloudFlowTool,
    updateCloudFlowConnectionTool,
} from "./cloudflow.js";
import { cloudIncidentsTool, cloudIncidentTool } from "./cloudIncidents.js";
import { confirmActionTool } from "./confirmAction.js";
import { sendDatahubEventsTool } from "./datahubEvents.js";
import { dimensionTool } from "./dimension.js";
import { getFolderTool } from "./folders.js";
import {
    getInsightResourcesTool,
    getInsightTool,
    listOptimizationRecommendationsTool,
    postInsightResultTool,
    updateInsightStatusTool,
} from "./insights.js";
import { getInvoiceTool } from "./invoices.js";
import { getLabelTool } from "./labels.js";
import { cloudOverviewTool } from "./overview.js";
import { getResourcePermissionsTool, updateResourcePermissionsTool } from "./permissions.js";
import { compareSpendTool, costBreakdownTool, costTrendTool } from "./queryHelpers.js";
import { createReportTool, getReportResultsTool, runQueryTool, updateReportTool } from "./reports.js";
import { searchCustomersTool } from "./searchCustomers.js";
import { getThemeTool, listThemesTool, updateThemeTool } from "./themes.js";
import { createTicketTool, getTicketTool, listTicketsTool } from "./tickets.js";
import { validateUserTool } from "./validateUser.js";

type HandWrittenTool = {
    name: string;
    coversEndpoint: string | readonly string[] | null;
    annotations?: { readOnlyHint?: boolean };
    inputSchema?: Record<string, unknown>;
    /** Opts a read-only list tool whose endpoint has no paging into server-side result paging. */
    resultPaged?: boolean;
};

/**
 * Every hand-written tool exposed via stdio's ListTools response (see src/server.ts).
 * A tool that duplicates an OpenAPI operation declares its `coversEndpoint` so the
 * generator (src/tools/generated/generateTools.ts) can skip that operation automatically —
 * see COVERED_ENDPOINTS below. No separate list to keep in sync. Tools with no OpenAPI
 * equivalent must still declare `coversEndpoint: null` so this is never accidentally omitted.
 */
export const RAW_HAND_WRITTEN_TOOLS: HandWrittenTool[] = [
    ...CLOUD_CONNECT_TOOLS,
    cloudOverviewTool,
    cloudIncidentsTool,
    cloudIncidentTool,
    anomaliesTool,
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
    createReportTool,
    updateReportTool,
    validateUserTool,
    dimensionTool,
    listTicketsTool,
    getTicketTool,
    createTicketTool,
    getInvoiceTool,
    getAllocationTool,
    listAssetsTool,
    getAssetTool,
    searchCustomersTool,
    getAlertTool,
    createAlertTool,
    updateAlertTool,
    triggerCloudFlowTool,
    updateCloudFlowConnectionTool,
    refineCloudflowTool,
    buildCloudflowTool,
    getLabelTool,
    getFolderTool,
    listThemesTool,
    getThemeTool,
    updateThemeTool,
    sendDatahubEventsTool,
    searchCloudDiagramsTool,
    getCloudDiagramCostSnapshotTool,
    getCloudDiagramResourceRelationshipsTool,
    getCloudDiagramComponentsTool,
    getBudgetTool,
    createBudgetTool,
    updateBudgetTool,
    getAnnotationTool,
    getResourcePermissionsTool,
    updateResourcePermissionsTool,
    askAvaSyncTool,
    confirmActionTool,
];

/** Tools opted into result paging; consumers registering zod schemas apply `withResultPageToken` to these. */
export const RESULT_PAGED_TOOLS: ReadonlySet<string> = new Set(
    RAW_HAND_WRITTEN_TOOLS.filter(needsResultPageToken).map((tool) => tool.name)
);

export const HAND_WRITTEN_TOOLS: HandWrittenTool[] = RAW_HAND_WRITTEN_TOOLS.map(withResultPageTokenInputSchema);

export const COVERED_ENDPOINTS: Set<string> = new Set(
    HAND_WRITTEN_TOOLS.flatMap((tool) => {
        if (!tool.coversEndpoint) return [];
        const entries = Array.isArray(tool.coversEndpoint) ? tool.coversEndpoint : [tool.coversEndpoint];
        return entries.map((entry) => entry.toLowerCase());
    })
);
