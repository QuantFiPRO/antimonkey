import { describe, expect, it } from "vitest";
import { appendMarkdown } from "./noteText";

describe("appendMarkdown", () => {
  it("uses the markdown as the whole body when the note is empty", () => {
    expect(appendMarkdown("", "# Sheet\n\nbody")).toBe("# Sheet\n\nbody");
  });

  it("treats a whitespace-only body as empty", () => {
    expect(appendMarkdown("   \n\n ", "# Sheet")).toBe("# Sheet");
  });

  it("appends below existing text rather than replacing it", () => {
    expect(appendMarkdown("my own notes", "# Sheet")).toBe("my own notes\n\n# Sheet");
  });

  it("leaves exactly one blank line when the body already ends in newlines", () => {
    expect(appendMarkdown("my own notes\n\n\n", "# Sheet")).toBe("my own notes\n\n# Sheet");
  });

  it("keeps the body unchanged when the markdown is blank", () => {
    expect(appendMarkdown("my own notes", "   \n ")).toBe("my own notes");
  });

  it("trims trailing whitespace off the markdown", () => {
    expect(appendMarkdown("", "# Sheet\n\n\n")).toBe("# Sheet");
  });
});
