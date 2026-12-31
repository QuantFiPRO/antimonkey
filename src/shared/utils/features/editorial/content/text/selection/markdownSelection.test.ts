import { describe, expect, it } from "vitest";
import { wrapMarkdownSelection } from "./markdownSelection";

describe("wrapMarkdownSelection", () => {
  it("keeps a trailing space outside bold markers", () => {
    expect(wrapMarkdownSelection("how people", 0, 4, "**", "**")).toEqual({
      value: "**how** people",
      selectionStart: 2,
      selectionEnd: 5,
    });
  });

  it("keeps leading and trailing whitespace outside the markers", () => {
    expect(wrapMarkdownSelection("say  how intense  engagements", 3, 18, "**", "**")).toEqual({
      value: "say  **how intense**  engagements",
      selectionStart: 7,
      selectionEnd: 18,
    });
  });

  it("creates an insertion point for an empty selection", () => {
    expect(wrapMarkdownSelection("how", 0, 0, "**", "**")).toEqual({
      value: "****how",
      selectionStart: 2,
      selectionEnd: 2,
    });
  });

  it("leaves a whitespace-only selection outside the markers", () => {
    expect(wrapMarkdownSelection("how people", 3, 4, "**", "**")).toEqual({
      value: "how**** people",
      selectionStart: 5,
      selectionEnd: 5,
    });
  });
});
