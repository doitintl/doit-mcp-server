import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { SKILL_REGISTRY } from "../core.js";

const SKILL_URI = "skill://doit-composer-authoring/SKILL.md";

describe("Composer authoring skill through the shared core", () => {
    it("delivers the source file with exact bytes and manifest integrity", () => {
        const skill = SKILL_REGISTRY.getSkill(SKILL_URI).skill;
        const sourcePath = "../../skills/doit-composer-authoring/SKILL.md";
        const raw = readFileSync(new URL(sourcePath, import.meta.url));
        const resource = skill.resources[0];

        expect(skill.resources.map((entry) => entry.uri)).toEqual([SKILL_URI]);
        expect(resource.size).toBe(raw.length);
        expect(resource.digest).toBe(`sha256:${createHash("sha256").update(raw).digest("hex")}`);
        expect(SKILL_REGISTRY.readSkillResource(SKILL_URI).contents[0]).toMatchObject({
            text: raw.toString("utf8"),
            mimeType: "text/markdown",
        });
    });

    it("preserves frontmatter and documents the validation and approval workflow", () => {
        const text = SKILL_REGISTRY.readSkillResource(SKILL_URI).contents[0];
        if (!("text" in text)) throw new Error("Expected skill text");

        const frontmatter = SKILL_REGISTRY.getSkill(SKILL_URI).skill.frontmatter;
        expect(frontmatter).toEqual(parse(text.text.split("---\n")[1]));
        expect(text.text).toContain("validate_composer_recipe");
        expect(text.text).toContain("save_composer_recipe");
        expect(text.text).toContain("confirm_action");
        expect(text.text).toContain("64 KiB");
        expect(text.text).toContain("20 nodes");
    });
});
