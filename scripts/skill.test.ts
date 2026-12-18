import {readFileSync} from "node:fs";
import {expect, test} from "vitest";

test("the marketplace serves the portable skill with the current form guide", () => {
    const read = (file: string) => readFileSync(file, "utf8");
    const plugin = JSON.parse(read(".claude-plugin/marketplace.json")).plugins[0];
    expect(plugin.source).toBe("./.agents");
    const skill = plugin.source + "/skills/react-kit";
    expect(read(skill + "/SKILL.md")).toContain("references/forms.md");
    const guide = read(skill + "/references/forms.md").replace(/^<!-- GENERATED .*? -->\n\n/, "");
    expect(guide).toEqual(read("src/form/README.md"));
});
