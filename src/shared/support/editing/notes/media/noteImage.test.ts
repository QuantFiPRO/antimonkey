import { describe, expect, it } from "vitest";
import type { ContentIdea } from "../../../model/types";
import { imageOnlyNoteSource } from "./noteImage";

const idea = (patch: Partial<ContentIdea> = {}): ContentIdea => ({ id: "note", text: "", created: "2026-10-12", images: ["image.png"], ...patch });

describe("image-only note detection", () => {
  it("recognizes one stored image and deduplicates the legacy single-image alias", () => {
    expect(imageOnlyNoteSource(idea())).toBe("image.png");
    expect(imageOnlyNoteSource(idea({ image: "image.png", text: " \n\u200B", description: " \t" }))).toBe("image.png");
  });
  it("excludes captions, meaningful descriptions, attachments, galleries and empty notes", () => {
    for (const patch of [
      { text: "A caption" }, { description: "Details" }, { images: ["one.png", "two.png"] }, { images: [] },
      { attachment: { kind: "csv" as const, file: "data.csv", name: "data.csv", mime: "text/csv" } },
    ]) expect(imageOnlyNoteSource(idea(patch))).toBeNull();
  });
  it("recognizes a single standalone Markdown image and excludes mixed text or repeated images", () => {
    expect(imageOnlyNoteSource(idea({ images: [], description: ' ![Alternative text](https://example.com/image.jpg "Image title") \n' }))).toBe("https://example.com/image.jpg");
    expect(imageOnlyNoteSource(idea({ images: [], description: "![](<https://example.com/image.jpg>)" }))).toBe("https://example.com/image.jpg");
    for (const description of ["Text ![](image.png)", "![](one.png)\n![](two.png)", "[![](one.png)](https://example.com)", "``![](image.png)``"]) {
      expect(imageOnlyNoteSource(idea({ images: [], description }))).toBeNull();
    }
    expect(imageOnlyNoteSource(idea({ description: "![](image.png)" }))).toBeNull();
  });
});
