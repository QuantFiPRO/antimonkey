import { describe, expect, it } from "vitest";
import { editorSafeMarkdown } from "./editorMarkdown";

describe("editorSafeMarkdown", () => {
  it("escapes a bare less-than that MDX would read as a tag", () => {
    expect(editorSafeMarkdown("ore (>10% Sb, <0.2% Pb, As, S)")).toBe("ore (>10% Sb, \\<0.2% Pb, As, S)");
    expect(editorSafeMarkdown("a <b and c")).toBe("a \\<b and c");
    expect(editorSafeMarkdown("x < 5")).toBe("x \\< 5");
  });

  it("leaves real tags, comments and existing escapes alone", () => {
    for (const keep of ['<img src="/a.png" alt="" width="40" />', "<u>underlined</u>", "line<br />break", "<!-- note -->", "already \\<0.2"]) {
      expect(editorSafeMarkdown(keep)).toBe(keep);
    }
  });

  it("does not touch fenced or inline code", () => {
    const code = "```ts\nif (a <b) {}\n```\nand `x <0.2` here <0.2";
    expect(editorSafeMarkdown(code)).toBe("```ts\nif (a <b) {}\n```\nand `x <0.2` here \\<0.2");
  });

  it("parses the hydromet note's chemistry line as MDX would", () => {
    expect(editorSafeMarkdown("Traditional pathway: ore (>10% Sb, <0.2% Pb, As, S) → flotation")).not.toMatch(/(?<!\\)<0/);
  });
});
