import { describe, expect, it } from "vitest";
import { DEFAULT_FOCUS, formatImageFocus, imageFocusStyle, panImageFocus, parseImageFocus } from "./imageFocus";

describe("day cell image crop", () => {
  it("round-trips stored text and treats blank or broken text as centered", () => {
    expect(parseImageFocus("")).toEqual(DEFAULT_FOCUS);
    expect(parseImageFocus("x,1")).toEqual(DEFAULT_FOCUS);
    expect(parseImageFocus("20,80.5,2")).toEqual({ x: 20, y: 80.5, zoom: 2 });
    expect(parseImageFocus("-5,140,9")).toEqual({ x: 0, y: 100, zoom: 4 });
    expect(formatImageFocus({ x: 20.04, y: 80.46, zoom: 1.234 })).toBe("20,80.5,1.23");
    expect(formatImageFocus(DEFAULT_FOCUS)).toBe("");
  });

  it("styles nothing when centered and zooms around the focus point", () => {
    expect(imageFocusStyle(DEFAULT_FOCUS)).toBeUndefined();
    expect(imageFocusStyle({ x: 10, y: 0, zoom: 2 })).toEqual({ objectPosition: "10% 0%", transformOrigin: "10% 0%", transform: "scale(2)" });
  });

  it("moves the picture with the pointer inside the overhang the cover crop leaves", () => {
    // A 400×800 picture in a 200×100 frame covers at 0.5: 200×400, overhanging 300px vertically only.
    const box = { naturalWidth: 400, naturalHeight: 800, width: 200, height: 100 };
    expect(panImageFocus(DEFAULT_FOCUS, 40, 30, box)).toEqual({ x: 50, y: 40, zoom: 1 });
    expect(panImageFocus(DEFAULT_FOCUS, 0, -9999, box).y).toBe(100);
    // Zoomed 2×, it overhangs 200px across and 700px down.
    expect(panImageFocus({ x: 50, y: 50, zoom: 2 }, -100, 70, box)).toEqual({ x: 100, y: 40, zoom: 2 });
    expect(panImageFocus(DEFAULT_FOCUS, 10, 10, { ...box, naturalWidth: 0 })).toEqual(DEFAULT_FOCUS);
  });
});
