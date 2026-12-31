import { describe, expect, it } from "vitest";
import {
  DEFAULT_SPAN,
  MAX_SPAN,
  MIN_SPAN,
  clampSpan,
  cycleSpan,
  dropColumn,
  formatSpan,
  gridColumnFor,
  parseSpan,
  SPAN_PRESETS,
  presetLabelFor,
  fineTrack,
  storedTrack,
  spanFromDrag,
  spansEqual,
} from "./contentSpans";

describe("parseSpan", () => {
  it("falls back to the default span when a note has no stored size", () => {
    expect(parseSpan(undefined)).toEqual(DEFAULT_SPAN);
  });

  it("maps each legacy preset name to the span reproducing its old pixel size", () => {
    // spans are in the board's finer tracks: twice the stored track unit
    expect(parseSpan("compact")).toEqual({ cols: 8, rows: 8 });
    expect(parseSpan("standard")).toEqual({ cols: 12, rows: 8 });
    expect(parseSpan("wide")).toEqual({ cols: 24, rows: 8 });
    expect(parseSpan("tall")).toEqual({ cols: 12, rows: 18 });
  });

  it("reads a stored span string, whole or half tracks", () => {
    expect(parseSpan("3x7")).toEqual({ cols: 6, rows: 14 });
    expect(parseSpan("5.5x3.5")).toEqual({ cols: 11, rows: 7 });
  });

  it("clamps a stored span that is out of range", () => {
    expect(parseSpan("99x1")).toEqual({ cols: MAX_SPAN, rows: MIN_SPAN });
  });

  it("falls back to the default span for an unrecognizable value", () => {
    expect(parseSpan("banana" as never)).toEqual(DEFAULT_SPAN);
  });
});

describe("formatSpan", () => {
  it("renders a span as the persisted string", () => {
    expect(formatSpan({ cols: 12, rows: 8 })).toBe("6x4");
    expect(formatSpan({ cols: 11, rows: 7 })).toBe("5.5x3.5");
  });

  it("round-trips through parseSpan", () => {
    expect(parseSpan(formatSpan({ cols: 5, rows: 21 }))).toEqual({ cols: 5, rows: 21 });
  });
});

describe("stored tracks", () => {
  it("keeps every whole stored track exact and gives half tracks the fine track between", () => {
    for (const track of [1, 2, 7, 12]) expect(storedTrack(fineTrack(track))).toBe(track);
    expect(fineTrack(3)).toBe(5);
    expect(fineTrack(3.5)).toBe(6);
    expect(storedTrack(6)).toBe(3.5);
  });
});

describe("clampSpan", () => {
  it("holds both axes inside the board bounds", () => {
    expect(clampSpan(0, 40)).toEqual({ cols: MIN_SPAN, rows: MAX_SPAN });
  });

  it("rounds fractional spans to whole tracks", () => {
    expect(clampSpan(5.4, 3.6)).toEqual({ cols: 5, rows: 4 });
  });
});

describe("spanFromDrag", () => {
  const start = { cols: 6, rows: 4 };

  it("keeps the starting span while the pointer stays inside half a track", () => {
    expect(spanFromDrag(start, 40, -30, 100)).toEqual(start);
  });

  it("grows a column once the pointer crosses half a track", () => {
    expect(spanFromDrag(start, 60, 0, 100)).toEqual({ cols: 7, rows: 4 });
  });

  it("shrinks on both axes when dragged up and to the left", () => {
    expect(spanFromDrag(start, -200, -100, 100)).toEqual({ cols: 4, rows: 3 });
  });

  it("clamps instead of running past the board edge", () => {
    expect(spanFromDrag(start, 9000, 9000, 100)).toEqual({ cols: MAX_SPAN, rows: MAX_SPAN });
  });
});

describe("presetLabelFor", () => {
  it("labels a span that matches a named shape", () => {
    expect(presetLabelFor({ cols: 24, rows: 8 })).toBe("Wide");
  });

  it("returns null for a freely dragged span", () => {
    expect(presetLabelFor({ cols: 3, rows: 7 })).toBeNull();
  });
});

describe("cycleSpan", () => {
  it("advances to the next named shape", () => {
    expect(cycleSpan(SPAN_PRESETS[0].span)).toEqual(SPAN_PRESETS[1].span);
  });

  it("wraps from the last named shape back to the first", () => {
    expect(cycleSpan(SPAN_PRESETS[SPAN_PRESETS.length - 1].span)).toEqual(SPAN_PRESETS[0].span);
  });

  it("starts the cycle over from a span that is not a named shape", () => {
    expect(cycleSpan({ cols: 3, rows: 7 })).toEqual(SPAN_PRESETS[0].span);
  });
});

describe("spansEqual", () => {
  it("compares both axes", () => {
    expect(spansEqual({ cols: 6, rows: 4 }, { cols: 6, rows: 4 })).toBe(true);
    expect(spansEqual({ cols: 6, rows: 4 }, { cols: 6, rows: 5 })).toBe(false);
  });
});

describe("dropColumn", () => {
  // twelve tracks 80px apart (one track plus one gap), the first starting at x = 100
  const LEFT = 100;
  const STEP = 80;

  it("starts a note on the track its left edge is nearest to", () => {
    expect(dropColumn(LEFT + 6 * STEP + 10, LEFT, STEP, 6)).toBe(7);
    expect(dropColumn(LEFT + 6 * STEP - 30, LEFT, STEP, 6)).toBe(7);
    expect(dropColumn(LEFT + 5 * STEP + 30, LEFT, STEP, 6)).toBe(6);
  });

  it("starts at the first track when the note is dropped at or past the board's left edge", () => {
    expect(dropColumn(LEFT, LEFT, STEP, 6)).toBe(1);
    expect(dropColumn(LEFT - 200, LEFT, STEP, 6)).toBe(1);
  });

  it("never lets a note run past the last track", () => {
    expect(dropColumn(LEFT + 23 * STEP, LEFT, STEP, 12)).toBe(13);
    expect(dropColumn(LEFT + 23 * STEP, LEFT, STEP, 24)).toBe(1);
  });

  it("falls back to the first track when the board has no measurable tracks", () => {
    expect(dropColumn(500, LEFT, 0, 6)).toBe(1);
  });
});

describe("gridColumnFor", () => {
  it("leaves a note that was never placed to auto-placement", () => {
    expect(gridColumnFor({ cols: 6, rows: 4 })).toBe("span 6");
  });

  it("starts a placed note on the track it was dropped on", () => {
    expect(gridColumnFor({ cols: 6, rows: 4 }, 7)).toBe("7 / span 6");
    expect(gridColumnFor({ cols: 4, rows: 4 }, 1)).toBe("1 / span 4");
  });

  it("pulls a placed note left just enough when it has since grown past the board edge", () => {
    expect(gridColumnFor({ cols: 16, rows: 4 }, 14)).toBe("9 / span 16");
    expect(gridColumnFor({ cols: 24, rows: 4 }, 14)).toBe("1 / span 24");
  });

  it("treats a stored track that is not a real track as never placed", () => {
    expect(gridColumnFor({ cols: 6, rows: 4 }, 0)).toBe("span 6");
    expect(gridColumnFor({ cols: 6, rows: 4 }, Number.NaN)).toBe("span 6");
  });
});
