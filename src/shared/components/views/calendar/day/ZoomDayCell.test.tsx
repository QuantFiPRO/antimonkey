import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { ZoomDayCell } from "./ZoomDayCell";
import { ImageControl } from "../../../charts/export/ImageControl";
import { CellImages } from "./CellImages";
import type { DayCell } from "../grid/shared/calendarShared";

// These tests inspect handlers without mounting React; geometry has its own suite.
vi.mock("react", async original => ({
  ...await original<typeof import("react")>(),
  useRef: (value: unknown) => ({ current: value }),
  useLayoutEffect: () => {},
}));

const cell: DayCell = { day: 1, dayOfWeek: 4, events: [] };
const events = [{ id: "image-event", event: "Plant update", notes: "", type: "news", imageSrc: "/plant.png" }];

function imageIn(node: ReactNode): ReactElement<{ onOpen?: () => void }> | undefined {
  // CellImages is a component: expand it so its ImageControl can be inspected.
  for (const child of Children.toArray(node)) {
    if (!isValidElement<{ children?: ReactNode; onOpen?: () => void }>(child)) continue;
    if (child.type === ImageControl) return child;
    if (child.type === CellImages) {
      const props = child.props as Parameters<typeof CellImages>[0];
      return imageIn(CellImages(props));
    }
    const image = imageIn(child.props.children);
    if (image) return image;
  }
}

describe("calendar day image actions", () => {
  it.each([
    { dayOfWeek: 0, holiday: undefined, closed: true },
    { dayOfWeek: 6, holiday: undefined, closed: true },
    { dayOfWeek: 4, holiday: "Thanksgiving", closed: true },
    { dayOfWeek: 4, holiday: undefined, closed: false },
  ])("keeps closed-market shading for weekday $dayOfWeek and holiday $holiday", ({ dayOfWeek, holiday, closed }) => {
    const day = ZoomDayCell({ cell: { ...cell, dayOfWeek, holiday }, events });
    expect(day.props.className.split(" ").includes("cal-zoom-weekend")).toBe(closed);
  });

  it("lets image clicks reach the desktop day editor", () => {
    const openDay = vi.fn();
    const day = ZoomDayCell({ cell, events, onClick: openDay });
    expect(day.props.onClick).toBe(openDay);
    expect(imageIn(day)?.props.onOpen).toBeUndefined();
    expect(day.props.role).toBe("group");
    const top = Children.toArray(day.props.children).find(isValidElement) as ReactElement<{ children: ReactNode }>;
    const opener = Children.toArray(top.props.children).find(child => isValidElement(child) && child.type === "button") as ReactElement<{ onClick: (event: { stopPropagation: () => void }) => void }>;
    opener.props.onClick({ stopPropagation: vi.fn() });
    expect(openDay).toHaveBeenCalledOnce();
  });

  it("keeps an explicit public image spotlight separate from the event list", () => {
    const openDay = vi.fn();
    const openImage = vi.fn();
    const day = ZoomDayCell({ cell, events, onClick: openDay, onImageClick: openImage });
    const onOpen = imageIn(day)?.props.onOpen;
    expect(onOpen).toBeTypeOf("function");
    onOpen!();
    expect(openImage).toHaveBeenCalledWith("/plant.png", "Plant update");
    expect(openDay).not.toHaveBeenCalled();
  });

  it("draws an insider buy without a box: a green up-arrow and the share count picked out", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const buy = { id: "b", event: "Lloyd Bardswich buys 10,000 shares", notes: "Form 4 filed Nov 20", type: "insider" };
    const html = renderToStaticMarkup(ZoomDayCell({ cell, events: [buy] }));
    expect(html).toContain("cal-zoom-trade-marker-buy");
    expect(html).toContain('buys <span class="cal-zoom-trade-qty">10,000 shares</span>');
    expect(html).toContain('cal-zoom-note cal-zoom-note-foot">Form 4 filed Nov 20');
    expect(html).not.toContain("cal-zoom-event-text-insider");
    const sale = renderToStaticMarkup(ZoomDayCell({ cell, events: [{ ...buy, event: "John Isaak sells 5,000 shares", type: "insider_sell" }] }));
    expect(sale).toContain("cal-zoom-event-insider-sell");
    expect(sale).toContain("cal-zoom-trade-marker-sell");
    expect(sale).toContain('sells <span class="cal-zoom-trade-qty">5,000 shares</span>');
  });
});
