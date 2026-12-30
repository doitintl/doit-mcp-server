import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DOIT_API_BASE, makeDoitRequest } from "../../../utils/util.js";
import { handleGeneratedOperationRequest } from "../callOperation.js";
import { generatedToolsByName } from "../registry.js";

vi.mock("../../../utils/util.js", async (importOriginal) => ({
    ...(await importOriginal()),
    makeDoitRequest: vi.fn(),
}));

const IAM = `${DOIT_API_BASE}/iam/v1`;
const SUPPORT = `${DOIT_API_BASE}/support/v1`;

const USER_FIELDS = {
    firstName: "A",
    lastName: "B",
    jobTitle: "Founder",
    jobFunction: "Management",
    phone: "+44",
    phoneExtension: "2079460000",
    language: "es",
    roleId: "r1",
};
const INVITE = {
    email: "synthetic@example.com",
    firstName: "A",
    lastName: "B",
    jobTitle: "Founder",
    roleId: "r1",
    organizationId: "o1",
};
const COMMENT = { body: "Synthetic", private: true };

// Every request field of each operation: [tool, arguments, method, URL, body].
const CASES: [string, Record<string, unknown>, string, string, unknown][] = [
    ["list_users", { email: "a@example.com" }, "GET", `${IAM}/users?email=a%40example.com`, undefined],
    ["update_user", { id: "u 1", ...USER_FIELDS }, "PATCH", `${IAM}/users/u%201`, USER_FIELDS],
    ["invite_user", INVITE, "POST", `${IAM}/users/invite`, INVITE],
    ["list_roles", {}, "GET", `${IAM}/roles`, undefined],
    ["list_organizations", {}, "GET", `${IAM}/organizations`, undefined],
    ["list_account_team", {}, "GET", `${DOIT_API_BASE}/customers/v1/accountTeam`, undefined],
    ["list_ticket_comments", { ticketId: 123 }, "GET", `${SUPPORT}/tickets/123/comments`, undefined],
    ["create_ticket_comment", { ticketId: 123, ...COMMENT }, "POST", `${SUPPORT}/tickets/123/comments`, COMMENT],
    ["list_platforms", {}, "GET", `${SUPPORT}/metadata/platforms`, undefined],
    [
        "list_products",
        { platform: "google_cloud_platform" },
        "GET",
        `${SUPPORT}/metadata/products?platform=google_cloud_platform`,
        undefined,
    ],
];

function toolNamed(name: string) {
    const tool = generatedToolsByName.get(name);
    if (!tool) throw new Error(`${name} is not a generated tool`);
    return tool;
}

describe("generated user, ticket comment and catalog tools", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        (makeDoitRequest as vi.Mock).mockResolvedValue({});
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

    it("splits the full product catalog when platform is omitted", async () => {
        const tool = toolNamed("list_products");
        await handleGeneratedOperationRequest(tool, {}, "token");
        expect((makeDoitRequest as vi.Mock).mock.calls[0][0]).toBe(`${SUPPORT}/metadata/products`);
        expect(tool.metadata.resultPaged).toBe(true);
    });

    it("sends only the invite fields it was given, so the API assigns the default role", async () => {
        const body = { email: "synthetic@example.com" };
        await handleGeneratedOperationRequest(toolNamed("invite_user"), body, "token");
        expect((makeDoitRequest as vi.Mock).mock.calls[0][2].body).toEqual(body);
    });

    it.each([
        ["create_ticket_comment", { ticketId: "123", body: "x" }],
        ["list_ticket_comments", { ticketId: "abc" }],
        ["update_user", { id: "", firstName: "A" }],
        ["update_user", { id: "u1", language: "xx" }],
        ["update_user", { id: "u1", phoneExtension: "12a" }],
    ])("%s rejects %j without a request", async (name, args) => {
        const result = await handleGeneratedOperationRequest(toolNamed(name), args, "token");
        expect(result).toHaveProperty("isError", true);
        expect(makeDoitRequest).not.toHaveBeenCalled();
    });
});
