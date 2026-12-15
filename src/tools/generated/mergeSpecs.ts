import type { OpenAPIV3 } from "openapi-types";

/**
 * Combines a primary OpenAPI document with one or more supplementary documents (for example,
 * v2 service snapshots bundled alongside the v1 snapshot). Fails fast on duplicate path templates
 * so overlapping specs cannot silently overwrite each other.
 */
export function mergeOpenApiSpecs(base: OpenAPIV3.Document, ...overlays: OpenAPIV3.Document[]): OpenAPIV3.Document {
    const paths: OpenAPIV3.PathsObject = { ...(base.paths ?? {}) };
    const seenPaths = new Set(Object.keys(paths));
    const tags: OpenAPIV3.TagObject[] = [...(base.tags ?? [])];
    const seenTags = new Set(tags.map((tag) => tag.name.toLowerCase()));

    for (const overlay of overlays) {
        for (const [pathTemplate, pathItem] of Object.entries(overlay.paths ?? {})) {
            if (seenPaths.has(pathTemplate)) {
                throw new Error(`Duplicate OpenAPI path template while merging specs: ${pathTemplate}`);
            }
            seenPaths.add(pathTemplate);
            paths[pathTemplate] = pathItem;
        }
        for (const tag of overlay.tags ?? []) {
            const key = tag.name.toLowerCase();
            if (!seenTags.has(key)) {
                seenTags.add(key);
                tags.push(tag);
            }
        }
    }

    return {
        ...base,
        paths,
        tags,
    };
}
