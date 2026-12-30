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

const ANALYTICS = `${DOIT_API_BASE}/analytics/v1`;
const PAGE = { maxResults: 5, pageToken: "next" };
const NAMED = { ...PAGE, filter: "owner:a@example.com", nameContains: "prod" };
const SORTED = { sortBy: "name", sortOrder: "asc" };
const CREATED = { minCreationTime: "1700000000000", maxCreationTime: "1700100000000" };

const COMPONENT = { key: "project_id", type: "fixed", values: ["p1"], mode: "is", inverse: true, includeNull: true };
const RULE = { components: [COMPONENT], formula: "A" };
const SELECTED = [
    { action: "select", id: "first" },
    { action: "select", id: "second" },
];
const ALLOCATION = {
    name: "Synthetic",
    description: "Synthetic",
    anomalyDetection: true,
    rule: RULE,
    rules: SELECTED,
    unallocatedCosts: "Other",
    splits: [{ mode: "even", origin: { type: "unallocated" }, targets: [{ type: "allocation_rule", id: "first" }] }],
    folderId: "folder-1",
};

const query = (args: Record<string, unknown>) => new URLSearchParams(Object.entries(args).map(([k, v]) => [k, `${v}`]));

// Every request field of each operation: [tool, arguments, URL without the query].
const LISTS: [string, Record<string, unknown>, string][] = [
    ["list_reports", { ...NAMED, ...CREATED }, `${ANALYTICS}/reports`],
    ["list_budgets", { ...NAMED, ...CREATED }, `${ANALYTICS}/budgets`],
    ["list_alerts", { ...NAMED, ...SORTED }, `${ANALYTICS}/alerts`],
    ["list_allocations", { ...NAMED, ...SORTED }, `${ANALYTICS}/allocations`],
    ["list_dimensions", { ...PAGE, filter: "type:fixed", sortBy: "id", sortOrder: "asc" }, `${ANALYTICS}/dimensions`],
    [
        "list_invoices",
        { ...PAGE, filter: "status:OPEN", minCreationTime: 1, maxCreationTime: 2 },
        `${DOIT_API_BASE}/billing/v1/invoices`,
    ],
];
const WRITES: [string, Record<string, unknown>, string, string][] = [
    ["create_allocation", {}, "POST", `${ANALYTICS}/allocations`],
    ["update_allocation", { id: "a 1" }, "PATCH", `${ANALYTICS}/allocations/a%201`],
];

function toolNamed(name: string) {
    const tool = generatedToolsByName.get(name);
    if (!tool) throw new Error(`${name} is not a generated tool`);
    return tool;
}

/** Arguments the tool accepts: without customerContext and the old names it only rejects. */
function acceptedFields(name: string) {
    const rejected = Object.keys(toolOverrides[name]?.renamedFields ?? {});
    return Object.keys(toolNamed(name).zodSchema.shape)
        .filter((field) => field !== "customerContext" && !rejected.includes(field))
        .sort();
}

const call = (name: string, args: Record<string, unknown>) =>
    handleGeneratedOperationRequest(toolNamed(name), args, "token");
const requests = () => vi.mocked(makeDoitRequest).mock.calls;

describe("generated report, budget, alert, allocation, dimension and invoice tools", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.mocked(makeDoitRequest).mockResolvedValue({});
    });

    afterEach(() => {
        vi.clearAllMocks();
        vi.restoreAllMocks();
    });

    it.each(LISTS)("%s accepts and sends every request field", async (name, args, url) => {
        // A field the spec adds later must be added to the case above.
        expect(acceptedFields(name)).toEqual(Object.keys(args).sort());

        await call(name, { ...args, customerContext: "switched" });

        const [sentUrl, , options] = requests()[0];
        const sent = new URL(sentUrl);
        expect(`${sent.origin}${sent.pathname}`).toBe(url);
        expect(Object.fromEntries(sent.searchParams)).toMatchObject(Object.fromEntries(query(args)));
        expect(options).toMatchObject({ method: "GET", customerContext: "switched" });
    });

    it.each(LISTS)("%s uses the expected page size when none is given", async (name) => {
        await call(name, {});
        // Only list_dimensions replaces the API's own default.
        expect(new URL(requests()[0][0]).search).toBe(name === "list_dimensions" ? "?maxResults=200" : "");
    });

    it.each(WRITES)("%s accepts and sends every request field", async (name, path, method, url) => {
        expect(acceptedFields(name)).toEqual(Object.keys({ ...path, ...ALLOCATION }).sort());

        await call(name, { ...path, ...ALLOCATION });

        expect(makeDoitRequest).toHaveBeenCalledTimes(1);
        expect(makeDoitRequest).toHaveBeenCalledWith(
            url,
            "token",
            expect.objectContaining({ method, body: ALLOCATION })
        );
    });

    it.each([
        { unallocatedCosts: "Other" },
        { unallocatedCosts: null },
        { rules: SELECTED },
        { rules: [{ action: "update", id: "first", ...RULE }, SELECTED[1]] },
    ])("update_allocation sends only the fields it was given: %j", async (patch) => {
        await call("update_allocation", { id: "group", ...patch });
        expect(requests()[0][2]).toMatchObject({ method: "PATCH" });
        expect(requests()[0][2]?.body).toEqual(patch);
    });

    it.each([
        ["create_allocation", { name: "A", rule: { formula: "A" } }],
        ["create_allocation", { name: "A", rule: { ...RULE, components: [{ ...COMPONENT, mode: undefined }] } }],
        [
            "create_allocation",
            { name: "A", rule: { ...RULE, components: [{ ...COMPONENT, type: "attribution_group" }] } },
        ],
        ["update_allocation", { rule: RULE }],
        ["list_alerts", { maxResults: "5" }],
    ])("%s rejects %j without a request", async (name, args) => {
        expect(await call(name, args)).toHaveProperty("isError", true);
        expect(makeDoitRequest).not.toHaveBeenCalled();
    });

    // Dropping an old name would run the call without it: an excluded value would be included,
    // and a filtered list would come back unfiltered.
    describe("arguments that were renamed", () => {
        const withComponent = (extra: Record<string, unknown>) => ({
            components: [{ key: "project_id", type: "fixed", values: ["p1"], mode: "is", ...extra }],
            formula: "A",
        });
        const CASES: [string, Record<string, unknown>, string][] = [
            ["list_reports", { name: "prod" }, "nameContains"],
            ["list_budgets", { name: "prod" }, "nameContains"],
            ["list_allocations", { name: "prod" }, "nameContains"],
            ["create_allocation", { name: "A", rule: withComponent({ inverse_selection: true }) }, "inverse"],
            ["create_allocation", { name: "A", rule: withComponent({ include_null: true }) }, "includeNull"],
            [
                "create_allocation",
                {
                    name: "A",
                    rules: [
                        { action: "create", name: "R", ...withComponent({ inverse_selection: false }) },
                        SELECTED[1],
                    ],
                },
                "inverse",
            ],
            ["update_allocation", { id: "a", rule: withComponent({ inverse_selection: true }) }, "inverse"],
            [
                "update_allocation",
                {
                    id: "a",
                    rules: [{ action: "update", id: "r", ...withComponent({ include_null: true }) }, SELECTED[1]],
                },
                "includeNull",
            ],
        ];

        it.each(CASES)("%s rejects %j and names the replacement", async (name, args, replacement) => {
            const result = await call(name, args);
            expect(result).toHaveProperty("isError", true);
            expect(result.content[0].text).toContain(`Renamed to ${replacement}.`);
            expect(makeDoitRequest).not.toHaveBeenCalled();
        });

        // A server that registers tools by their Zod shape parses the arguments itself and drops
        // unknown keys first, so the rejection has to be part of the shape.
        it.each(CASES)("%s rejects %j when only the shape is registered", (name, args) => {
            expect(z.object(toolNamed(name).zodSchema.shape).safeParse(args).success).toBe(false);
        });
    });
});
