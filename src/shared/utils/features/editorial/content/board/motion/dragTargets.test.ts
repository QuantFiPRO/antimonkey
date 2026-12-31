import { describe, expect, it } from "vitest";
import { insertsAfter, moveInto, nearestRect, trashArmed, withinBoardBand, type Box } from "./dragTargets";

const box = (left: number, top: number, width: number, height: number): Box =>
  ({ left, top, width, height, right: left + width, bottom: top + height });

const ids = (list: { id: string }[]) => list.map((i) => i.id);
const list = (...names: string[]) => names.map((id) => ({ id }));

describe("moveInto", () => {
  it("drops a later card onto an earlier one, taking its place", () => {
    expect(ids(moveInto(list("a", "b", "c", "d"), "d", "b", false))).toEqual(["a", "d", "b", "c"]);
  });

  it("drops an earlier card onto a later one, landing just past it", () => {
    expect(ids(moveInto(list("a", "b", "c", "d"), "a", "c", false))).toEqual(["b", "c", "a", "d"]);
  });

  it("lands after the target when the hole on its far side was hovered", () => {
    expect(ids(moveInto(list("a", "b", "c", "d"), "d", "b", true))).toEqual(["a", "b", "d", "c"]);
  });

  it("lands after the last card when the run-off past the board was hovered", () => {
    expect(ids(moveInto(list("a", "b", "c"), "a", "c", true))).toEqual(["b", "c", "a"]);
  });

  it("returns the same list when either card is missing", () => {
    const original = list("a", "b");
    expect(moveInto(original, "a", "zz", false)).toBe(original);
    expect(moveInto(original, "zz", "b", false)).toBe(original);
  });

  it("returns the same list when the move would change nothing", () => {
    const original = list("a", "b", "c");
    expect(moveInto(original, "a", "a", false)).toBe(original);
  });
});

describe("trashArmed", () => {
  const trash = box(500, 700, 84, 84);

  it("arms when the cursor is inside the bin", () => {
    expect(trashArmed({ x: 542, y: 742 }, box(0, 0, 10, 10), trash)).toBe(true);
  });

  it("does not arm while the pointer is outside the visible sidebar target", () => {
    expect(trashArmed({ x: 542, y: 670 }, box(0, 0, 10, 10), trash)).toBe(false);
  });

  it("does not arm when a large note covers the bin but the pointer stays on the canvas", () => {
    // the note sits on the bin; the cursor is up where the note was grabbed
    expect(trashArmed({ x: 542, y: 400 }, box(480, 660, 200, 160), trash)).toBe(false);
  });

  it("does not arm when the note only clips the corner of the bin", () => {
    expect(trashArmed({ x: 542, y: 300 }, box(570, 770, 200, 160), trash)).toBe(false);
  });

  it("does not arm when nothing is near the bin", () => {
    expect(trashArmed({ x: 100, y: 100 }, box(0, 0, 200, 160), trash)).toBe(false);
  });
});

describe("insertsAfter", () => {
  const card = box(100, 100, 200, 100); // 100..300 x, 100..200 y

  it("is true below the card", () => expect(insertsAfter({ x: 200, y: 260 }, card)).toBe(true));
  it("is false above the card", () => expect(insertsAfter({ x: 200, y: 40 }, card)).toBe(false));
  it("is true level with the card and right of its middle", () =>
    expect(insertsAfter({ x: 280, y: 150 }, card)).toBe(true));
  it("is false level with the card and left of its middle", () =>
    expect(insertsAfter({ x: 120, y: 150 }, card)).toBe(false));
});

describe("nearestRect", () => {
  const cards = [
    { id: "a", rect: box(0, 0, 100, 100) },
    { id: "b", rect: box(200, 0, 100, 100) },
    { id: "c", rect: box(0, 200, 100, 100) },
  ];

  it("picks the card the point sits inside", () => {
    expect(nearestRect({ x: 250, y: 50 }, cards)).toBe("b");
  });

  it("picks the closest card by edge distance when the point is in a gap", () => {
    expect(nearestRect({ x: 140, y: 50 }, cards)).toBe("a");
    expect(nearestRect({ x: 170, y: 50 }, cards)).toBe("b");
  });

  it("returns null when there is nothing to compare against", () => {
    expect(nearestRect({ x: 0, y: 0 }, [])).toBeNull();
  });
});

describe("withinBoardBand", () => {
  const board = box(200, 100, 800, 500); // 200..1000 x, 100..600 y

  it("accepts the margin beside a centred board", () => {
    expect(withinBoardBand({ x: 1100, y: 300 }, board)).toBe(true);
  });

  it("accepts the run-off under the last row", () => {
    expect(withinBoardBand({ x: 600, y: 700 }, board)).toBe(true);
  });

  it("rejects the toolbar above the board", () => {
    expect(withinBoardBand({ x: 600, y: 60 }, board)).toBe(false);
  });

  it("rejects a point well off to the side", () => {
    expect(withinBoardBand({ x: 1400, y: 300 }, board)).toBe(false);
  });
});
