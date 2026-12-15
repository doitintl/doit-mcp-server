import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { OpenAPIV3 } from "openapi-types";
import { mergeOpenApiSpecs } from "./mergeSpecs.js";

const dir = path.dirname(fileURLToPath(import.meta.url));
const v1SpecPath = path.resolve(dir, "openapi.json");
const v2SpecPath = path.resolve(dir, "openapi-v2.json");

/**
 * Loads the pre-dereferenced (zero $ref) OpenAPI snapshots bundled at build time. Node-only —
 * the Cloudflare Worker has no filesystem, so it statically imports both snapshots directly
 * instead (see src/core.ts).
 */
export function loadGeneratedToolsSpec(): OpenAPIV3.Document {
    const v1 = JSON.parse(readFileSync(v1SpecPath, "utf8")) as OpenAPIV3.Document;
    const v2 = JSON.parse(readFileSync(v2SpecPath, "utf8")) as OpenAPIV3.Document;
    return mergeOpenApiSpecs(v1, v2);
}
