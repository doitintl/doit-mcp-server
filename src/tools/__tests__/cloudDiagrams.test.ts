import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeDoitRequest } from "../../utils/util.js";
import {
    CLOUD_DIAGRAMS_SCHEME_GET_URL,
    CLOUD_DIAGRAMS_SEARCH_URL,
    CLOUD_DIAGRAMS_STATUSSHEET_URL,
    handleGetCloudDiagramComponentsRequest,
    handleGetCloudDiagramCostSnapshotRequest,
    handleGetCloudDiagramResourceRelationshipsRequest,
    handleSearchCloudDiagramsRequest,
} from "../cloudDiagrams.js";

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

describe("search_cloud_diagrams", () => {
    const mockToken = "fake-token";

    const mockSearch = {
        scheme: [{ _id: "sheet-1", type: "statussheet", scheme: "Production", ss_id: "sheet-1" }],
        component: [{ _id: "node-1", type: "node", name: "web-server", node_type: "host" }],
        prop: [],
    };

    it("should call makeDoitRequest with only query in body and return results", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(mockSearch);

        const response = await handleSearchCloudDiagramsRequest({ query: "production" }, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(CLOUD_DIAGRAMS_SEARCH_URL, mockToken, {
            method: "POST",
            readOnly: true,
            body: { query: "production" },
            customerContext: undefined,
        });

        const parsed = JSON.parse(response.content[0].text);
        expect(parsed.scheme).toHaveLength(1);
        expect(parsed.component[0].name).toBe("web-server");
    });

    it("should include optional ss_id, from and size in the body", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(mockSearch);

        await handleSearchCloudDiagramsRequest(
            { query: "ec2", ss_id: "sheet-1", from: 0, size: 5, customerContext: "customer-123" },
            mockToken
        );

        expect(makeDoitRequest).toHaveBeenCalledWith(CLOUD_DIAGRAMS_SEARCH_URL, mockToken, {
            method: "POST",
            readOnly: true,
            body: { query: "ec2", ss_id: "sheet-1", from: 0, size: 5 },
            customerContext: "customer-123",
        });
    });

    it("should return error response when API returns null", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(null);

        const response = await handleSearchCloudDiagramsRequest({ query: "production" }, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("search cloud diagrams") }],
            isError: true,
        });
    });

    it("should return error when query is empty", async () => {
        const response = await handleSearchCloudDiagramsRequest({ query: "" }, mockToken);

        expect(response.isError).toBe(true);
        expect(response.content[0].text).toContain("search query string is required");
    });
});

describe("get_cloud_diagram_cost_snapshot", () => {
    const mockToken = "fake-token";

    const mockSnapshot = {
        diagramId: "sheet-1",
        currency: "USD",
        timeRange: { startDate: "2026-04-01", endDate: "2026-04-30", interval: "day" },
        total: 1234.56,
        trendingPct: 12.5,
        topResources: [{ id: "node-1", name: "web-server", type: "AWS::EC2::Instance", amount: 500 }],
        byService: [{ service: "EC2", amount: 800 }],
        trend: [{ bucketStart: "2026-04-01", amount: 40 }],
    };

    it("should call makeDoitRequest with layer ID in path and date query params", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(mockSnapshot);

        const response = await handleGetCloudDiagramCostSnapshotRequest(
            { layerId: "sheet-1", startDate: "2026-04-01", endDate: "2026-04-30" },
            mockToken
        );

        expect(makeDoitRequest).toHaveBeenCalledWith(
            `${CLOUD_DIAGRAMS_STATUSSHEET_URL}/sheet-1/costs?startDate=2026-04-01&endDate=2026-04-30`,
            mockToken,
            { method: "GET", customerContext: undefined }
        );

        const parsed = JSON.parse(response.content[0].text);
        expect(parsed.diagramId).toBe("sheet-1");
        expect(parsed.total).toBe(1234.56);
        expect(parsed.trendingPct).toBe(12.5);
        expect(parsed.byService[0].service).toBe("EC2");
    });

    it("should include the optional interval and pass customerContext", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(mockSnapshot);

        await handleGetCloudDiagramCostSnapshotRequest(
            {
                layerId: "sheet-1",
                startDate: "2026-04-01",
                endDate: "2026-04-30",
                interval: "month",
                customerContext: "customer-123",
            },
            mockToken
        );

        expect(makeDoitRequest).toHaveBeenCalledWith(
            `${CLOUD_DIAGRAMS_STATUSSHEET_URL}/sheet-1/costs?startDate=2026-04-01&endDate=2026-04-30&interval=month`,
            mockToken,
            { method: "GET", customerContext: "customer-123" }
        );
    });

    it("should return error response when API returns null", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(null);

        const response = await handleGetCloudDiagramCostSnapshotRequest(
            { layerId: "sheet-1", startDate: "2026-04-01", endDate: "2026-04-30" },
            mockToken
        );

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("cloud diagram cost snapshot") }],
            isError: true,
        });
    });

    it("should return error for an invalid date", async () => {
        const response = await handleGetCloudDiagramCostSnapshotRequest(
            { layerId: "sheet-1", startDate: "2026-04-01T00:00:00Z", endDate: "nope" },
            mockToken
        );

        expect(response.isError).toBe(true);
        expect(response.content[0].text).toContain("YYYY-MM-DD");
    });
});

describe("get_cloud_diagram_resource_relationships", () => {
    const mockToken = "fake-token";

    const mockRelationships = {
        anchor: { id: "node-1", type: "node", name: "web-server", serviceType: "AWS::EC2::Instance" },
        direction: "both",
        depth: "direct",
        kind: "edges",
        relations: [
            {
                id: "node-2",
                type: "node",
                name: "db",
                serviceType: "AWS::RDS::DBInstance",
                relation: "downstream",
                hops: 1,
            },
        ],
        truncated: false,
    };

    it("should call makeDoitRequest with layer and resource IDs in path", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(mockRelationships);

        const response = await handleGetCloudDiagramResourceRelationshipsRequest(
            { layerId: "sheet-1", resourceId: "node-1" },
            mockToken
        );

        expect(makeDoitRequest).toHaveBeenCalledWith(
            `${CLOUD_DIAGRAMS_STATUSSHEET_URL}/sheet-1/resources/node-1/relationships`,
            mockToken,
            { method: "GET", customerContext: undefined }
        );

        const parsed = JSON.parse(response.content[0].text);
        expect(parsed.anchor.id).toBe("node-1");
        expect(parsed.relations[0].relation).toBe("downstream");
        expect(parsed.relations[0].hops).toBe(1);
    });

    it("should include optional direction, depth and kind query params", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(mockRelationships);

        await handleGetCloudDiagramResourceRelationshipsRequest(
            {
                layerId: "sheet-1",
                resourceId: "node-1",
                direction: "downstream",
                depth: "transitive",
                kind: "both",
                customerContext: "customer-123",
            },
            mockToken
        );

        expect(makeDoitRequest).toHaveBeenCalledWith(
            `${CLOUD_DIAGRAMS_STATUSSHEET_URL}/sheet-1/resources/node-1/relationships?direction=downstream&depth=transitive&kind=both`,
            mockToken,
            { method: "GET", customerContext: "customer-123" }
        );
    });

    it("should return error response when API returns null", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(null);

        const response = await handleGetCloudDiagramResourceRelationshipsRequest(
            { layerId: "sheet-1", resourceId: "node-1" },
            mockToken
        );

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("cloud diagram resource relationships") }],
            isError: true,
        });
    });

    it("should return error when resourceId is missing", async () => {
        const response = await handleGetCloudDiagramResourceRelationshipsRequest({ layerId: "sheet-1" }, mockToken);

        expect(response.isError).toBe(true);
    });
});

describe("get_cloud_diagram_components", () => {
    const mockToken = "fake-token";

    const mockSchemes = {
        scheme: {
            "scheme-1": {
                _id: "scheme-1",
                name: "Production VPC",
                type: "infrastructure",
                statussheet: [{ _id: "sheet-1", ssid: "sheet-1" }, { _id: "sheet-2" }],
            },
        },
    };

    it("should POST to scheme/get URL and return schemes", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(mockSchemes);

        const response = await handleGetCloudDiagramComponentsRequest({}, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(`${CLOUD_DIAGRAMS_SCHEME_GET_URL}?components=false`, mockToken, {
            method: "POST",
            readOnly: true,
            body: {},
            customerContext: undefined,
        });
        const parsed = JSON.parse(response.content[0].text);
        expect(Object.keys(parsed.scheme)).toHaveLength(1);
        expect(parsed.scheme["scheme-1"]._id).toBe("scheme-1");
        expect(parsed.scheme["scheme-1"].statussheet[0]._id).toBe("sheet-1");
    });

    it("should pass scheme_ids and layer_ids in the request body", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(mockSchemes);

        await handleGetCloudDiagramComponentsRequest({ scheme_ids: ["scheme-1"], layer_ids: ["sheet-1"] }, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(`${CLOUD_DIAGRAMS_SCHEME_GET_URL}?components=false`, mockToken, {
            method: "POST",
            readOnly: true,
            body: { scheme: ["scheme-1"], statussheet: ["sheet-1"] },
            customerContext: undefined,
        });
    });

    it("should append components and skip_empty as query params when set", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(mockSchemes);

        await handleGetCloudDiagramComponentsRequest({ include_components: true, skip_empty: true }, mockToken);

        const calledUrl = (makeDoitRequest as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0] as string;
        expect(calledUrl).toContain("components=true");
        expect(calledUrl).toContain("skip_empty=true");
    });

    it("should pass customerContext", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(mockSchemes);

        await handleGetCloudDiagramComponentsRequest({ customerContext: "cust-42" }, mockToken);

        expect(makeDoitRequest).toHaveBeenCalledWith(expect.any(String), mockToken, {
            method: "POST",
            readOnly: true,
            body: {},
            customerContext: "cust-42",
        });
    });

    it("should return error response when API returns null", async () => {
        (makeDoitRequest as ReturnType<typeof vi.fn>).mockResolvedValue(null);

        const response = await handleGetCloudDiagramComponentsRequest({}, mockToken);

        expect(response).toEqual({
            content: [{ type: "text", text: expect.stringContaining("diagram components") }],
            isError: true,
        });
    });
});

describe("diagram component selection semantics", () => {
    const discovery = {
        scheme: {
            a: { _id: "a", statussheet: [{ _id: "layer-a" }, { _id: "layer-a" }, { _id: "alias", ssid: "layer-b" }] },
        },
    };
    it.each([{}, { scheme_ids: ["a"] }, { scheme_ids: [], layer_ids: [] }])(
        "resolves selected diagram layers when include_components=true: %j",
        async (selectors) => {
            const layers = {
                statussheet: { "layer-a": { statussheet: { _id: "layer-a" }, node: { n: { _id: "n" } } } },
            };
            vi.mocked(makeDoitRequest).mockResolvedValueOnce(discovery);
            if ("scheme_ids" in selectors && selectors.scheme_ids?.length) {
                vi.mocked(makeDoitRequest).mockResolvedValueOnce(discovery);
            }
            vi.mocked(makeDoitRequest).mockResolvedValueOnce(layers);
            const response = await handleGetCloudDiagramComponentsRequest(
                { ...selectors, include_components: true, customerContext: "selected-customer" },
                "token"
            );
            expect(makeDoitRequest).toHaveBeenCalledTimes(
                "scheme_ids" in selectors && selectors.scheme_ids?.length ? 3 : 2
            );
            expect(makeDoitRequest).toHaveBeenLastCalledWith(
                `${CLOUD_DIAGRAMS_SCHEME_GET_URL}?components=true`,
                "token",
                {
                    method: "POST",
                    readOnly: true,
                    body: { statussheet: ["layer-a", "layer-b"] },
                    customerContext: "selected-customer",
                }
            );
            expect(JSON.parse(response.content[0].text)).toEqual({ ...discovery, ...layers });
        }
    );
    it.each([undefined, false, true])(
        "honors include_components=%j for explicit layers",
        async (include_components) => {
            vi.mocked(makeDoitRequest).mockResolvedValue(discovery);
            await handleGetCloudDiagramComponentsRequest({ layer_ids: ["layer-a"], include_components }, "token");
            expect(makeDoitRequest).toHaveBeenCalledTimes(2);
            expect(makeDoitRequest).toHaveBeenCalledWith(
                `${CLOUD_DIAGRAMS_SCHEME_GET_URL}?components=${include_components ?? false}`,
                "token",
                { method: "POST", readOnly: true, body: { statussheet: ["layer-a"] }, customerContext: undefined }
            );
        }
    );
    it("does not expand explicitly selected layers to all layers of their diagrams", async () => {
        vi.mocked(makeDoitRequest).mockResolvedValue(discovery);
        await handleGetCloudDiagramComponentsRequest(
            { scheme_ids: ["a"], layer_ids: ["layer-b"], include_components: true },
            "token"
        );
        expect(makeDoitRequest).toHaveBeenCalledTimes(2);
        expect(makeDoitRequest).toHaveBeenCalledWith(
            expect.any(String),
            "token",
            expect.objectContaining({
                body: { scheme: ["a"], statussheet: ["layer-b"] },
            })
        );
    });
    it("skips the second read when discovery contains no layers", async () => {
        vi.mocked(makeDoitRequest).mockResolvedValue({});
        const response = await handleGetCloudDiagramComponentsRequest({ include_components: true }, "token");
        expect(makeDoitRequest).toHaveBeenCalledTimes(1);
        expect(response.isError).not.toBe(true);
    });
    it("reports a failed layer fetch instead of returning metadata as component success", async () => {
        vi.mocked(makeDoitRequest).mockResolvedValueOnce(discovery).mockResolvedValueOnce(null);
        const response = await handleGetCloudDiagramComponentsRequest({ include_components: true }, "token");
        expect(response.isError).toBe(true);
    });

    it.each([
        { scheme_ids: ["foreign-diagram"] },
        { layer_ids: ["foreign-layer"], include_components: true },
        { scheme_ids: ["a", "foreign-diagram"], layer_ids: ["layer-a"] },
        { scheme_ids: ["a"], layer_ids: ["layer-a", "foreign-layer"], include_components: true },
        { scheme_ids: ["toString"] },
    ])("rejects inaccessible selectors before any populated DTO read: %j", async (selectors) => {
        vi.mocked(makeDoitRequest).mockResolvedValue(discovery);
        const response = await handleGetCloudDiagramComponentsRequest(
            { ...selectors, customerContext: "selected-customer" },
            "service-account-token"
        );
        expect(response.isError).toBe(true);
        expect(response.content[0].text).toContain("not accessible");
        expect(makeDoitRequest).toHaveBeenCalledTimes(1);
        expect(makeDoitRequest).toHaveBeenCalledWith(
            expect.stringContaining("components=false&type=application%2Cinfrastructure%2Cnetwork%2Ctemplate"),
            "service-account-token",
            { method: "POST", readOnly: true, body: {}, customerContext: "selected-customer" }
        );
    });

    it.each([null, {}])("fails closed when access discovery returns %j", async (accessible) => {
        vi.mocked(makeDoitRequest).mockResolvedValue(accessible);
        const response = await handleGetCloudDiagramComponentsRequest({ layer_ids: ["layer-a"] }, "token");
        expect(response.isError).toBe(true);
        expect(makeDoitRequest).toHaveBeenCalledTimes(1);
    });

    it("rejects layers added to selected metadata outside the access discovery", async () => {
        vi.mocked(makeDoitRequest)
            .mockResolvedValueOnce(discovery)
            .mockResolvedValueOnce({ scheme: { a: { _id: "a", statussheet: [{ _id: "foreign-layer" }] } } });
        const response = await handleGetCloudDiagramComponentsRequest(
            { scheme_ids: ["a"], include_components: true },
            "token"
        );
        expect(response.isError).toBe(true);
        expect(makeDoitRequest).toHaveBeenCalledTimes(2);
        expect(vi.mocked(makeDoitRequest).mock.calls.every(([url]) => url.includes("components=false"))).toBe(true);
    });

    it.each([{}, { scheme_ids: ["a"] }])("bounds automatic layer expansion: %j", async (selectors) => {
        const manyLayers = {
            scheme: { a: { _id: "a", statussheet: Array.from({ length: 6 }, (_, i) => ({ _id: `layer-${i}` })) } },
        };
        vi.mocked(makeDoitRequest).mockResolvedValue(manyLayers);
        const response = await handleGetCloudDiagramComponentsRequest(
            { ...selectors, include_components: true },
            "token"
        );
        expect(response.isError).toBe(true);
        expect(response.content[0].text).toContain("at most 5 layer_ids");
        expect(vi.mocked(makeDoitRequest).mock.calls.every(([url]) => url.includes("components=false"))).toBe(true);
    });

    it("rejects more than five explicit component layers before any API read", async () => {
        const response = await handleGetCloudDiagramComponentsRequest(
            { layer_ids: Array.from({ length: 6 }, (_, i) => `layer-${i}`), include_components: true },
            "token"
        );
        expect(response.isError).toBe(true);
        expect(makeDoitRequest).not.toHaveBeenCalled();
    });

    it("loads exactly five distinct layers and deduplicates selectors", async () => {
        const ids = Array.from({ length: 5 }, (_, i) => `layer-${i}`);
        vi.mocked(makeDoitRequest).mockResolvedValue({
            scheme: { a: { _id: "a", statussheet: ids.map((_id) => ({ _id })) } },
        });
        const response = await handleGetCloudDiagramComponentsRequest(
            { layer_ids: [...ids, ids[0]], include_components: true },
            "token"
        );
        expect(response.isError).not.toBe(true);
        expect(makeDoitRequest).toHaveBeenLastCalledWith(expect.stringContaining("components=true"), "token", {
            method: "POST",
            readOnly: true,
            body: { statussheet: ids },
            customerContext: undefined,
        });
    });
});
