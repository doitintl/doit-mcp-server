import type { OperationMetadata } from "./types.js";

/**
 * Tool arguments are one flat object, so a body field named like a path, query or header
 * parameter needs a name of its own; otherwise one argument would stand for both values.
 * `customerId` becomes `bodyCustomerId`.
 */
export function exposedBodyFieldName(field: string, takenNames: ReadonlySet<string>): string {
    let name = field;
    while (takenNames.has(name)) {
        name = `body${name.charAt(0).toUpperCase()}${name.slice(1)}`;
    }
    return name;
}

/**
 * Picks the request body out of the parsed tool arguments, under the names the API expects.
 *
 * Shared by the request executor and the approval summary, so what the user confirms
 * is the body that is sent.
 */
export function pickBodyFields(
    metadata: Pick<
        OperationMetadata,
        "pathParams" | "queryParams" | "headerParams" | "resultPaged" | "renamedBodyFields"
    >,
    parsed: Record<string, unknown>
): Record<string, unknown> {
    return Object.fromEntries(
        Object.entries(parsed)
            .filter(
                ([key]) =>
                    !metadata.pathParams.includes(key) &&
                    !metadata.queryParams.includes(key) &&
                    !metadata.headerParams.includes(key) &&
                    // The server's continuation token is consumed before dispatch; never send it upstream.
                    !(metadata.resultPaged && key === "pageToken")
            )
            .map(([key, value]) => [metadata.renamedBodyFields?.[key] ?? key, value])
    );
}
