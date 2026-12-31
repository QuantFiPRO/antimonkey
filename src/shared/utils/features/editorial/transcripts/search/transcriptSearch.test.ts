import { describe, expect, it, vi } from "vitest";
import { activateTranscriptMatch } from "./transcriptSearch";

function fixture() {
  const scrollTo = vi.fn();
  const scroller = {
    scrollTop: 300, clientTop: 1, clientHeight: 600, scrollTo,
    getBoundingClientRect: () => ({ top: 100 }),
  } as unknown as HTMLElement;
  const attributes = [new Map<string, string>(), new Map<string, string>()];
  const matches = attributes.map((attrs, index) => ({
    setAttribute: (key: string, value: string) => attrs.set(key, value),
    removeAttribute: (key: string) => attrs.delete(key),
    getBoundingClientRect: () => ({ top: 900 + index * 100, height: 20 }),
  })) as unknown as HTMLElement[];
  return { scroller, matches, attributes, scrollTo };
}

describe("transcript match navigation", () => {
  it("centres a match inside the reader using an immediate scroll", () => {
    const { scroller, matches, scrollTo, attributes } = fixture();
    expect(activateTranscriptMatch(scroller, matches, 0)).toBe(0);
    expect(scrollTo).toHaveBeenCalledWith({ top: 809, behavior: "instant" });
    expect(attributes[0].get("data-active")).toBe("true");
  });

  it("wraps in both directions and marks only the active result", () => {
    const { scroller, matches, attributes } = fixture();
    expect(activateTranscriptMatch(scroller, matches, -1)).toBe(1);
    expect(attributes[1].get("data-active")).toBe("true");
    expect(activateTranscriptMatch(scroller, matches, 2)).toBe(0);
    expect(attributes[1].has("data-active")).toBe(false);
    expect(attributes[0].get("data-active")).toBe("true");
  });

  it("does not scroll when there are no body matches", () => {
    const { scroller, scrollTo } = fixture();
    expect(activateTranscriptMatch(scroller, [], 0)).toBe(-1);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("clamps the target at the beginning of the transcript", () => {
    const { scroller, matches, scrollTo } = fixture();
    scroller.scrollTop = 0;
    matches[0].getBoundingClientRect = () => ({ top: 110, height: 20 }) as DOMRect;
    activateTranscriptMatch(scroller, matches, 0);
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "instant" });
  });
});
