import { afterEach, describe, expect, it, vi } from "vitest";
import { positionCalendarOpex } from "./calendarCellLayout";

const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height });
function fixture(text = rect(8, 70, 70, 14), width = 200, hasNote = true, hasImage = true) {
  const style = { setProperty: vi.fn() };
  const toggleAttribute = vi.fn();
  const note = {};
  const nodes: Record<string, unknown> = {
    ".cal-zoom-opex": { getBoundingClientRect: () => rect(0, 0, 40, 20) },
    ".cal-zoom-day-num": { getBoundingClientRect: () => rect(8, 6, 14, 13) },
    ".cal-zoom-note": hasNote ? note : null,
    ".cal-zoom-image-wrap": hasImage ? {} : null,
    ".cal-zoom-events": { getBoundingClientRect: () => rect(8, 30, width - 16, 80) },
    ".cal-zoom-cell-center": { getBoundingClientRect: () => rect(0, 0, 40, 14) },
  };
  const root = { style, dataset: {} as Record<string, string>, toggleAttribute, querySelector: (selector: string) => nodes[selector], getBoundingClientRect: () => rect(0, 0, width, 120) };
  vi.stubGlobal("document", { createRange: () => ({ selectNodeContents: vi.fn(), getBoundingClientRect: () => text }) });
  vi.stubGlobal("getComputedStyle", () => ({ lineHeight: "14px" }));
  positionCalendarOpex(root as unknown as HTMLElement);
  return root;
}
afterEach(() => vi.unstubAllGlobals());

describe("OPEX cell placement", () => {
  it.each([true, false])("anchors image-free days to the corner (has note: %s)", hasNote => {
    const root = fixture(undefined, 150, hasNote, false);
    expect(root.dataset.opexPlacement).toBe("corner");
    expect(root.style.setProperty).not.toHaveBeenCalled();
    expect(root.toggleAttribute).toHaveBeenCalledWith("data-opex-stacked", false);
  });
  it("fits to the right of a one-line note without changing the note width", () => {
    const root = fixture();
    expect(root.dataset.opexPlacement).toBe("note");
    expect(root.style.setProperty).toHaveBeenCalledWith("--cal-opex-x", "84px");
    expect(root.toggleAttribute).toHaveBeenCalledWith("data-opex-stacked", false);
  });
  it.each([
    { text: rect(8, 70, 70, 28), reason: "two-line note" },
    { text: rect(8, 70, 160, 14), reason: "long one-line note" },
    { text: rect(8, 115, 70, 14), reason: "note outside the visible content" },
  ])("moves beside the day number for $reason", ({ text }) => {
    const root = fixture(text);
    expect(root.dataset.opexPlacement).toBe("header");
    expect(root.style.setProperty).toHaveBeenCalledWith("--cal-opex-x", "28px");
  });
  it("separates the day/OPEX row from the centered quote on a narrow cell", () => {
    const root = fixture(undefined, 150, false);
    expect(root.dataset.opexPlacement).toBe("header");
    expect(root.toggleAttribute).toHaveBeenCalledWith("data-opex-stacked", true);
  });
  it("returns to the original header height when the cell grows", () => {
    const root = fixture(undefined, 250, false);
    expect(root.toggleAttribute).toHaveBeenCalledWith("data-opex-stacked", false);
  });
});

describe("cells reused across months", () => {
  it("drops an OPEX placement the element kept from another month's OPEX day", () => {
    const toggleAttribute = vi.fn();
    const root = { dataset: { opexPlacement: "corner" } as Record<string, string>, toggleAttribute, querySelector: () => null };
    positionCalendarOpex(root as unknown as HTMLElement);
    expect(root.dataset.opexPlacement).toBeUndefined();
    expect(toggleAttribute).toHaveBeenCalledWith("data-opex-stacked", false);
  });
});
