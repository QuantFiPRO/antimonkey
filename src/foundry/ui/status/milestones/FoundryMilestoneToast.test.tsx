import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FOUNDRY_LEDGER } from "../../../../shared/data/foundryLedger";
import { FoundryMilestoneToast, type FoundryMilestoneToastProps } from "./FoundryMilestoneToast";
import { milestonePhoto } from "./milestonePhotos";

// The image's load-failure state, driven by hand: a static render cannot fire `onError`. The
// component is called as a function (no renderer), so the stand-in hook is never a real hook.
const hook = vi.hoisted(() => ({ failed: false }));
vi.mock("react", async () => {
  const { createRequire } = await import("node:module"), react = createRequire(import.meta.url)("react");
  return { ...react, default: react, useState: () => [hook.failed, (next: boolean) => { hook.failed = next; }] };
});
beforeEach(() => { hook.failed = false; });

type ElementProps = Record<string, unknown> & { children?: ReactNode };
function elements(node: ReactNode): ReactElement<ElementProps>[] {
  return Children.toArray(node).flatMap(child => isValidElement<ElementProps>(child) ? [child, ...elements(child.props.children)] : []);
}
const event = (id: string) => FOUNDRY_LEDGER.find(item => item.id === id)!;
const photo = milestonePhoto("radersburg-wet", { "radersburg-ribbon-cutting": "/assets/foundry-milestone-radersburg-ribbon-cutting-Ab12.jpg" })!;
const toast = (overrides: Partial<FoundryMilestoneToastProps> = {}) => FoundryMilestoneToast({
  event: event("radersburg-wet"), also: [], reduced: false, onDismiss: () => {}, width: 800, photoWidth: 900, photo, ...overrides,
}) as ReactElement<ElementProps>;

describe("the milestone notice's photograph", () => {
  it("falls back to the text notice, at the text width, when the image cannot load", () => {
    const shown = toast();
    expect(shown.props.className).toBe("foundry-toast has-photo");
    expect(shown.props.style).toEqual({ width: 900, "--foundry-toast-text-width": "800px" });
    const image = elements(shown).find(element => element.type === "img")!;
    expect(image.props).toMatchObject({ src: photo.url, loading: "lazy", decoding: "async" });
    (image.props.onError as () => void)();
    expect(hook.failed).toBe(true);
    const fallback = toast();
    expect(fallback.props.className).toBe("foundry-toast");
    expect(fallback.props.style).toEqual({ width: 800 });
    expect(elements(fallback).some(element => element.type === "img" || element.type === "figure")).toBe(false);
    expect(elements(fallback).map(element => element.type).filter(type => typeof type === "string")).toEqual(["div", "span", "button", "h3", "p"]);
  });

  it("keeps the dismiss button and the V15.1 motion, reduced motion included", () => {
    const onDismiss = vi.fn();
    const button = elements(toast({ onDismiss })).find(element => element.type === "button")!;
    expect(button.props["aria-label"]).toBe("Dismiss milestone");
    (button.props.onClick as () => void)();
    expect(onDismiss).toHaveBeenCalledOnce();
    expect(toast().props).toMatchObject({ initial: { opacity: 0, y: -8, scale: 0.985 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: -6 }, transition: { duration: 0.26, ease: [0.22, 1, 0.36, 1] } });
    expect(toast({ reduced: true }).props).toMatchObject({ initial: { opacity: 0, y: 0, scale: 1 }, exit: { opacity: 0, y: 0 }, transition: { duration: 0 } });
  });
});
