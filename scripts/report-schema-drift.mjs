#!/usr/bin/env node
// Adds a section to the spec-refresh pull-request body: request fields the new spec
// gives an operation that its hand-written tool (coversEndpoint) does not accept yet,
// and gaps the new spec closed. Compares two versions of the drift baseline,
// src/__tests__/__snapshots__/handWrittenSchemaDrift.json.
//
// Usage:
//   node scripts/report-schema-drift.mjs <old-baseline.json> <new-baseline.json>
// Prints GitHub-flavored markdown to stdout.

import { readFileSync } from "node:fs";

const [oldPath, newPath] = process.argv.slice(2);
if (!oldPath || !newPath) {
    console.error("Usage: node scripts/report-schema-drift.mjs <old-baseline.json> <new-baseline.json>");
    process.exit(1);
}

const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const before = read(oldPath);
const after = read(newPath);

/** "tool: field" entries in `a` and not in `b`, for one section of the baseline. */
function difference(section, a, b) {
    const entries = [];
    for (const [tool, items] of Object.entries(a[section] ?? {})) {
        const other = new Set(b[section]?.[tool] ?? []);
        for (const item of items) if (!other.has(item)) entries.push(`- \`${tool}\`: \`${item}\``);
    }
    return entries;
}

const newGaps = difference("missingFields", after, before);
const closedGaps = difference("missingFields", before, after);
const newUnchecked = difference("uncheckedEndpoints", after, before);

console.log("### Hand-written tools missing new spec fields");
console.log();
if (newGaps.length || newUnchecked.length) {
    console.log(
        "These hand-written tools cover an operation that now has request fields their input schema does not accept. Agents cannot send them until the tool is updated or moved onto the generated flow. They were added to the drift baseline in this PR.",
    );
    console.log();
    console.log(newGaps.length ? newGaps.join("\n") : "_None._");
    if (newUnchecked.length) {
        console.log();
        console.log("Covered endpoints the spec no longer exposes, so the check cannot see them:");
        console.log();
        console.log(newUnchecked.join("\n"));
    }
} else {
    console.log("_None._");
}
if (closedGaps.length) {
    console.log();
    console.log("Gaps closed because the spec no longer has the field:");
    console.log();
    console.log(closedGaps.join("\n"));
}
