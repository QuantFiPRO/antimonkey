import { describe, expect, it, vi } from "vitest";
import type { ContentIdea } from "../../../../model/types";
import { SPAN_PRESETS } from "../../../../../utils/features/editorial/content/text/contentSpans";
import { noteContextMenu } from "./noteContextMenu";

const image: ContentIdea = { id: "note", text: "", images: ["image.png"], created: "2026-10-12", size: "wide" };
const actions = () => ({ close: vi.fn(), copyImage: vi.fn(), togglePin: vi.fn(), setSpan: vi.fn() });
const click = (menu: ReturnType<typeof noteContextMenu>, key: string) => menu.onClick!({ key } as Parameters<NonNullable<typeof menu.onClick>>[0]);

describe("Notes context menu", () => {
  it("offers Copy image only for a qualifying image-only note", () => {
    expect(noteContextMenu(image, actions()).items?.map(item => item?.key)).toContain("copy-image");
    for (const idea of [{ ...image, text: "Caption" }, { ...image, images: ["one.png", "two.png"] }, { ...image, description: "Details" }]) {
      expect(noteContextMenu(idea, actions()).items?.map(item => item?.key)).not.toContain("copy-image");
    }
  });
  it("closes before starting the image operation and leaves pin/resize untouched", () => {
    const handlers = actions();
    click(noteContextMenu(image, handlers), "copy-image");
    expect(handlers.close).toHaveBeenCalledOnce();
    expect(handlers.copyImage).toHaveBeenCalledWith("image.png");
    expect(handlers.close.mock.invocationCallOrder[0]).toBeLessThan(handlers.copyImage.mock.invocationCallOrder[0]);
    expect(handlers.togglePin).not.toHaveBeenCalled();
    expect(handlers.setSpan).not.toHaveBeenCalled();
  });
  it("preserves all pin/shape actions, active shape state and their callbacks", () => {
    const handlers = actions();
    const menu = noteContextMenu(image, handlers);
    expect(menu.items?.filter(item => item?.key !== "copy-image").map(item => item?.key)).toEqual(["pin", "shape-label", ...SPAN_PRESETS.map(preset => `span:${preset.label}`)]);
    const selected = menu.items?.find(item => item?.key === "span:Wide") as { "aria-checked": boolean } | undefined;
    expect(selected?.["aria-checked"]).toBe(true);
    click(menu, "pin");
    click(menu, `span:${SPAN_PRESETS[0].label}`);
    expect(handlers.togglePin).toHaveBeenCalledWith("note");
    expect(handlers.setSpan).toHaveBeenCalledWith("note", SPAN_PRESETS[0].span);
    expect(handlers.copyImage).not.toHaveBeenCalled();
  });
});
