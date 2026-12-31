import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { highlightTranscriptText } from "./TranscriptContent";

const render = (text: string, search: string) => renderToStaticMarkup(<>{highlightTranscriptText(text, search)}</>);
const matches = (html: string) => [...html.matchAll(/<mark[^>]*>(.*?)<\/mark>/g)].map(match => match[1]);

describe("transcript text search", () => {
  it("finds every occurrence case-insensitively, including a single character", () => {
    expect(matches(render("Antimony and ANTIMONY", "antimony"))).toEqual(["Antimony", "ANTIMONY"]);
    expect(matches(render("Antimony", "n"))).toEqual(["n", "n"]);
  });

  it("treats regex punctuation literally", () => {
    expect(matches(render("$3.12 vs $3x12; [a+b]", "$3.12"))).toEqual(["$3.12"]);
    expect(matches(render("$3.12 vs $3x12; [a+b]", "[a+b]"))).toEqual(["[a+b]"]);
  });

  it("matches decoded entities without turning source or query text into HTML", () => {
    expect(matches(render("R&D <img onerror=alert(1)>", "R&D"))).toEqual(["R&amp;D"]);
    const html = render("R&D <img onerror=alert(1)>", "<img");
    expect(html).not.toContain("<img");
    expect(matches(html)).toEqual(["&lt;img"]);
    expect(html).toContain("data-transcript-match");
  });

  it("leaves the text intact for empty or unmatched queries", () => {
    expect(render("Antimony", "")).toBe("Antimony");
    expect(render("Antimony", "silver")).toBe("Antimony");
  });
});
