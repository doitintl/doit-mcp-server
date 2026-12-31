import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { DOIT_API_BASE, makeDoitRequest } from "../../../utils/util.js";
import { handleGeneratedOperationRequest } from "../callOperation.js";
import { toolOverrides } from "../overrides.js";
import { generatedToolsByName } from "../registry.js";

vi.mock("../../../utils/util.js", async (importOriginal) => ({
    ...(await importOriginal()),
    makeDoitRequest: vi.fn(),
}));

const DIAGRAMS = `${DOIT_API_BASE}/clouddiagrams/v1`;
const DATASETS = `${DOIT_API_BASE}/datahub/v1/datasets`;
const ACTIVE_THEME = `${DOIT_API_BASE}/analytics/v1/settings/active-theme`;
const CONNECTIONS = `${DOIT_API_BASE}/cloudflow/v1/connections`;

const PERIOD = { start: "2026-04-01T00:00:00Z", end: "2026-04-28T00:00:00Z" };
const CONNECTION = {
    name: "Synthetic",
    description: "Synthetic",
    gcpConfig: { projectId: "p1", level: "project", serviceAccountName: "sa" },
    awsConfig: { context: [{ accountId: "1", regions: ["us-east-1"] }], roleName: "role" },
    collaborators: [{ email: "a@example.com", role: "owner" }],
    enabled: false,
};
const DATASET_CHANGES = { description: "", displayName: "Shown", logoName: "aws", anomalyDetection: true };

type Case = [tool: string, args: Record<string, unknown>, method: string, url: string, body?: Record<string, unknown>];

// Every request field of each operation, and the request it becomes.
const CASES: Case[] = [
    ["get_active_theme", {}, "GET", ACTIVE_THEME],
    ["set_active_theme", { themeId: "default" }, "PUT", ACTIVE_THEME, { themeId: "default" }],
    ["get_anomaly", { id: "a/1" }, "GET", `${DOIT_API_BASE}/anomalies/v1/a%2F1`],
    ["create_cloudflow_connection", { "Idempotency-Key": "key-1", ...CONNECTION }, "POST", CONNECTIONS, CONNECTION],
    ["find_cloud_diagrams", { resources: ["r1"] }, "POST", `${DIAGRAMS}/scheme/find`, { resources: ["r1"] }],
    [
        "get_cloud_diagrams_stats",
        PERIOD,
        "GET",
        `${DIAGRAMS}/scheme/stats?start=2026-04-01T00%3A00%3A00Z&end=2026-04-28T00%3A00%3A00Z`,
    ],
    [
        "list_cloud_diagram_activity_groups",
        { ss_id: "s1", limit: 5, offset: 10, tags: ["prod", "eu"] },
        "GET",
        `${DIAGRAMS}/activity?ss_id=s1&limit=5&offset=10&tags=prod&tags=eu`,
    ],
    [
        "list_cloud_diagram_node_activities",
        { ss_id: "s1", nodeId: "n1", limit: 5, offset: 10 },
        "GET",
        `${DIAGRAMS}/activity/node-activities?ss_id=s1&nodeId=n1&limit=5&offset=10`,
    ],
    ["list_datahub_datasets", {}, "GET", DATASETS],
    ["get_datahub_dataset", { name: "My Dataset" }, "GET", `${DATASETS}/My%20Dataset`],
    [
        "update_datahub_dataset",
        { name: "My Dataset", bodyName: "My Dataset", ...DATASET_CHANGES },
        "PATCH",
        `${DATASETS}/My%20Dataset`,
        // bodyName is the optional body `name`, which the API checks against the path.
        { name: "My Dataset", ...DATASET_CHANGES },
    ],
];

function toolNamed(name: string) {
    const tool = generatedToolsByName.get(name);
    if (!tool) throw new Error(`${name} is not a generated tool`);
    return tool;
}

/** Arguments sent to the API: without customerContext, the page token, and rejected old names. */
function acceptedFields(name: string) {
    const tool = toolNamed(name);
    const added = ["customerContext", ...Object.keys(toolOverrides[name]?.renamedFields ?? {})];
    if (tool.metadata.resultPaged) added.push("pageToken");
    return Object.keys(tool.zodSchema.shape)
        .filter((field) => !added.includes(field))
        .sort();
}

const call = (name: string, args: Record<string, unknown>) =>
    handleGeneratedOperationRequest(toolNamed(name), args, "token");

describe("generated theme, anomaly, connection, diagram and dataset tools", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.mocked(makeDoitRequest).mockResolvedValue("{}");
    });

    afterEach(() => {
        vi.clearAllMocks();
        vi.restoreAllMocks();
    });

    it.each(CASES)("%s accepts and sends every request field", async (name, args, method, url, body) => {
        // A field the spec adds later must be added to the case above.
        expect(acceptedFields(name)).toEqual(Object.keys(args).sort());

        await call(name, { ...args, customerContext: "switched" });

        expect(makeDoitRequest).toHaveBeenCalledTimes(1);
        const [sentUrl, , options] = vi.mocked(makeDoitRequest).mock.calls[0];
        const separator = url.includes("?") ? "&" : "?";
        expect(sentUrl).toBe(`${url}${separator}customerContext=switched`);
        expect(options).toMatchObject({ method, customerContext: "switched" });
        expect(options?.body).toEqual(body);
    });

    it("sends the idempotency key as a header only", async () => {
        await call("create_cloudflow_connection", { "Idempotency-Key": "key-1", name: "A", gcpConfig: {} });
        const options = vi.mocked(makeDoitRequest).mock.calls[0][2];
        expect(options?.headers).toMatchObject({ "Idempotency-Key": "key-1" });
        expect(options?.body).toEqual({ name: "A", gcpConfig: {} });
    });

    it.each([
        ["idempotencyKey only", { idempotencyKey: "key-1" }],
        ["both names", { idempotencyKey: "key-1", "Idempotency-Key": "key-1" }],
    ])("create_cloudflow_connection rejects the old key name: %s", async (_label, keys) => {
        const args = { ...keys, name: "A", gcpConfig: {} };
        const result = await call("create_cloudflow_connection", args);
        expect(result).toHaveProperty("isError", true);
        expect(result.content[0].text).toContain("Renamed to Idempotency-Key.");
        expect(makeDoitRequest).not.toHaveBeenCalled();
        expect(z.object(toolNamed("create_cloudflow_connection").zodSchema.shape).safeParse(args).success).toBe(false);
    });

    it("update_datahub_dataset leaves omitted fields out of the request", async () => {
        await call("update_datahub_dataset", { name: "ds", description: "" });
        expect(vi.mocked(makeDoitRequest).mock.calls[0][2]?.body).toEqual({ description: "" });
    });

    it.each([
        ["set_active_theme", {}],
        ["find_cloud_diagrams", {}],
        ["get_cloud_diagrams_stats", { start: PERIOD.start }],
        ["list_cloud_diagram_activity_groups", { ss_id: "s1", limit: 0 }],
        ["list_cloud_diagram_node_activities", { ss_id: "s1" }],
        ["get_datahub_dataset", { name: ".." }],
        ["update_datahub_dataset", { name: "ds", logoName: "unknown" }],
        ["create_cloudflow_connection", { "Idempotency-Key": "", name: "A" }],
    ])("%s rejects %j without a request", async (name, args) => {
        expect(await call(name, args)).toHaveProperty("isError", true);
        expect(makeDoitRequest).not.toHaveBeenCalled();
    });
});
