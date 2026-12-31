import { describe, expect, it } from "vitest";
import { isLinkedTranscript, transcriptWordCount } from "./transcriptLength";

describe("transcript length measure", () => {
  it("uses the stored count when present", () => {
    expect(transcriptWordCount({ id: "x", type: "Earnings Call", length: 5703, transcript: "<p>a b</p>" })).toBe(5703);
  });
  it("counts the text when a full-text record has no stored count", () => {
    expect(transcriptWordCount({ id: "x", type: "Government Document", length: 0, transcript: "<p>one two</p><p>three&nbsp;four</p>" })).toBe(4);
  });
  it("gives Source Reference records their source transcript's word count, not their stub's", () => {
    const ref = { id: "14878aad8993280", type: " Source Reference ", length: 0, transcript: "<p>Source reference, not a transcript.</p>" };
    expect(isLinkedTranscript(ref)).toBe(true);
    expect(transcriptWordCount(ref)).toBe(904);
  });
});
