import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DOIT_API_BASE, makeDoitRequest } from "../../../utils/util.js";
import { handleGeneratedOperationRequest } from "../callOperation.js";
import { generatedToolsByName } from "../registry.js";

vi.mock("../../../utils/util.js", async (importOriginal) => ({
    ...(await importOriginal()),
    makeDoitRequest: vi.fn(),
}));

const BASE = `${DOIT_API_BASE}/analytics/v1`;
const OBJECTS = [{ objectId: "report-1", objectType: "report" }];
const TIMESTAMP = "2026-01-15T00:00:00Z";

// Every request field of each operation: [tool, arguments, method, URL, body].
const CASES: [string, Record<string, unknown>, string, string, unknown][] = [
    [
        "list_labels",
        { maxResults: 10, pageToken: "p", filter: "type:custom", nameContains: "x", sortBy: "name", sortOrder: "asc" },
        "GET",
        `${BASE}/labels?maxResults=10&pageToken=p&filter=type%3Acustom&nameContains=x&sortBy=name&sortOrder=asc`,
        undefined,
    ],
    ["create_label", { name: "n", color: "blue" }, "POST", `${BASE}/labels`, { name: "n", color: "blue" }],
    [
        "update_label",
        { id: "l 1", name: null, color: "teal" },
        "PATCH",
        `${BASE}/labels/l%201`,
        { name: null, color: "teal" },
    ],
    ["get_label_assignments", { id: "l1" }, "GET", `${BASE}/labels/l1/assignments`, undefined],
    [
        "assign_objects_to_label",
        { id: "l1", add: OBJECTS, remove: OBJECTS },
        "POST",
        `${BASE}/labels/l1/assignments`,
        { add: OBJECTS, remove: OBJECTS },
    ],
    ["list_folders", { maxResults: 10, pageToken: "p" }, "GET", `${BASE}/folders?maxResults=10&pageToken=p`, undefined],
    [
        "create_folder",
        { name: "n", description: "d", parentFolderId: "root" },
        "POST",
        `${BASE}/folders`,
        { name: "n", description: "d", parentFolderId: "root" },
    ],
    [
        "update_folder",
        { id: "f1", name: "n", description: null, parentFolderId: "f2" },
        "PATCH",
        `${BASE}/folders/f1`,
        { name: "n", description: null, parentFolderId: "f2" },
    ],
    [
        "list_annotations",
        { maxResults: 10, pageToken: "p", filter: "content:x", sortBy: "timestamp", sortOrder: "desc" },
        "GET",
        `${BASE}/annotations?maxResults=10&pageToken=p&filter=content%3Ax&sortBy=timestamp&sortOrder=desc`,
        undefined,
    ],
    [
        "create_annotation",
        { content: "c", timestamp: TIMESTAMP, reports: ["r1"], labels: ["l1"] },
        "POST",
        `${BASE}/annotations`,
        { content: "c", timestamp: TIMESTAMP, reports: ["r1"], labels: ["l1"] },
    ],
    [
        "update_annotation",
        { id: "a1", content: "c", timestamp: null, reports: [], labels: null },
        "PATCH",
        `${BASE}/annotations/a1`,
        { content: "c", timestamp: null, reports: [], labels: null },
    ],
];

function toolNamed(name: string) {
    const tool = generatedToolsByName.get(name);
    if (!tool) throw new Error(`${name} is not a generated tool`);
    return tool;
}

describe("generated label, folder and annotation tools", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        (makeDoitRequest as vi.Mock).mockResolvedValue("{}");
    });

    afterEach(() => {
        vi.clearAllMocks();
        vi.restoreAllMocks();
    });

    it.each(CASES)("%s accepts and sends every request field", async (name, args, method, url, body) => {
        const tool = toolNamed(name);
        // A field the spec adds later must be added to the case above.
        const accepted = Object.keys(tool.zodSchema.shape).filter(
            (field) => field !== "customerContext" && !(tool.metadata.resultPaged && field === "pageToken")
        );
        expect(accepted.sort()).toEqual(Object.keys(args).sort());

        await handleGeneratedOperationRequest(tool, args, "token");

        expect(makeDoitRequest).toHaveBeenCalledTimes(1);
        expect(makeDoitRequest).toHaveBeenCalledWith(url, "token", expect.objectContaining({ method, body }));
    });

    it.each(["list_labels", "list_folders", "list_annotations"])("%s leaves the page size to the API", async (name) => {
        await handleGeneratedOperationRequest(toolNamed(name), {}, "token");
        expect((makeDoitRequest as vi.Mock).mock.calls[0][0]).not.toContain("maxResults");
    });

    it.each([undefined, ""])("requires annotation content on every update (%j)", async (content) => {
        const result = await handleGeneratedOperationRequest(
            toolNamed("update_annotation"),
            { id: "a1", content, labels: [] },
            "token"
        );
        expect(result.content[0].text).toContain("content");
        expect(makeDoitRequest).not.toHaveBeenCalled();
    });

    it("reports success when assigning objects returns an empty body", async () => {
        (makeDoitRequest as vi.Mock).mockResolvedValue("");
        const result = await handleGeneratedOperationRequest(
            toolNamed("assign_objects_to_label"),
            { id: "l1", add: OBJECTS },
            "token"
        );
        expect(result).not.toHaveProperty("isError", true);
        expect(result.content[0].text).toBe("Successfully updated label assignments.");
    });
});
