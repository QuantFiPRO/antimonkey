import { testCalendarImageEditing } from "../export/calendarDayImageCases";
import { testCalendarReadMode } from "../export/calendarDayReadCases";
import { Children,isValidElement,type ReactElement,type ReactNode } from "react";
import { afterEach,beforeEach,describe,expect,it,vi } from "vitest";
import { CalendarDayModal } from "./CalendarDayModal";
import { EVENT_TYPES,type CalendarDayModalProps } from "../../grid/shared/calendarShared";
import { createTimelineEvent,updateTimelineEvent } from "../../../../../../desktop/api/pocketbase/pocketbase";
import { downscaleImage } from "../../../../../utils/features/calendar/export/calendarImage";
import { ZoomDayCell } from "../ZoomDayCell";
import { PaperclipIcon } from "../../../editorial/operators/content/shell/ContentShared";
import { CalendarEventMarker } from "../events/CalendarEventMarker";
import type { TimelineRecord } from "../../../../../support/model/types";
import modalSourceEntry from "./CalendarDayModal.tsx?raw";
import modalSourcePart1 from "./CalendarDayForm.tsx?raw";
import modalSourcePart2 from "../events/CalendarDayEventList.tsx?raw";
import modalSourcePart3 from "./useCalendarDayDraft.ts?raw";
import calendarSource from "../../Calendar.tsx?raw";
import { stylesheetSource } from "../../../../../styles/shell/stylesheetSource";


const modalSource = [modalSourceEntry, modalSourcePart1, modalSourcePart2, modalSourcePart3].join("\n");
export const css = stylesheetSource("calendar-dialogs.css");

// Inspect element props and invoke handlers in Node, without a DOM or browser.
// State/ref slots let the same editor be re-evaluated after a handler runs.
const hooks = vi.hoisted(() => ({
  states: [] as unknown[],
  refs: [] as { current: unknown }[],
  effects: [] as (() => unknown)[],
  stateIndex: 0,
  refIndex: 0,
}));
export type CalendarEditorHooks = typeof hooks;

vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const index = hooks.stateIndex++;
    if (!(index in hooks.states)) hooks.states[index] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[index], (next: unknown) => {
      hooks.states[index] = typeof next === "function" ? next(hooks.states[index]) : next;
    }];
  },
  useRef: (initial: unknown) => {
    const index = hooks.refIndex++;
    return hooks.refs[index] ??= { current: initial };
  },
  useMemo: (calculate: () => unknown) => calculate(),
  useEffect: (effect: () => unknown) => hooks.effects.push(effect),
}));
vi.mock("../../../../../../desktop/api/pocketbase/pocketbase", () => ({
  createTimelineEvent: vi.fn(),
  updateTimelineEvent: vi.fn(),
  deleteTimelineEvent: vi.fn(),
  timelineImageUrl: (record: TimelineRecord) => record.image ? "/saved-image.png" : null,
  timelineSaveError: () => "Only superusers can perform this action. (HTTP 403)",
}));
vi.mock("../../../../../utils/ui/toast", () => ({ showAppToast: vi.fn() }));
vi.mock("../../../../../utils/features/calendar/export/calendarImage", async (original) => ({
  ...await original<typeof import("../../../../../utils/features/calendar/export/calendarImage")>(),
  downscaleImage: vi.fn(),
}));

type ElementProps = {
  children?: ReactNode; className?: string; "aria-label"?: string; disabled?: boolean; placeholder?: string;
  type?: string; role?: string; accept?: string; style?: unknown; value?: unknown; autoSize?: unknown; src?: string;
  "aria-hidden"?: string; required?: boolean; options?: { value: string; label: string }[];
  events: { imageSrc?: string }[];
  ref: { current: unknown };
  onClick: () => void;
  onChange: (event: string | { target: { value?: string; files?: unknown } }) => void;
  onPaste: (event: { clipboardData: unknown; preventDefault: () => void }) => void;
  onDragEnter: (event: { dataTransfer: unknown }) => void;
  onDragOver: (event: { dataTransfer: unknown; preventDefault: () => void }) => void;
  onDrop: (event: { dataTransfer: unknown; preventDefault: () => void }) => void;
};
type Element = ReactElement<ElementProps>;
// The dialog's own small hook-free components are expanded so their buttons can be pressed.
const EXPANDED = new Set(["EventTools", "DraftImageStrip", "CalendarDayRead"]);
export function elements(node: ReactNode): Element[] {
  return Children.toArray(node).flatMap((child) => {
    if (!isValidElement<ElementProps>(child)) return [];
    const type = child.type as { name?: string } & ((props: unknown) => ReactNode);
    if (typeof type === "function" && EXPANDED.has(type.name ?? "")) return [child, ...elements(type(child.props))];
    return [child, ...elements(child.props.children)];
  });
}
export function textIn(node: ReactNode): string {
  return Children.toArray(node).map((child) => isValidElement<{ children?: ReactNode }>(child)
    ? textIn(child.props.children)
    : String(child)).join(" ").replace(/\s+/g, " ").trim();
}
export function labeled(node: ReactNode, label: string): Element {
  return elements(node).find((element) => element.props["aria-label"] === label)!;
}
export function classed(node: ReactNode, name: string): Element {
  return elements(node).find((element) => element.props.className?.split(" ").includes(name))!;
}
// A saved event opens read-only. Most cases test the editor, so `render`
// presses the pencil for them; `renderAsOpened` keeps the read view.
export function renderAsOpened(props: CalendarDayModalProps): Element {
  hooks.stateIndex = hooks.refIndex = 0;
  hooks.effects = [];
  return CalendarDayModal(props);
}
export function render(props: CalendarDayModalProps): Element {
  const modal = renderAsOpened(props);
  const pencil = elements(modal).find((element) => element.props["aria-label"] === "Edit event");
  if (!pencil) return modal;
  pencil.props.onClick();
  return renderAsOpened(props);
}
export function propsFor(events: TimelineRecord[] = [], editing = false): CalendarDayModalProps {
  return {
    cell: { day: 2, dayOfWeek: 5, events }, dateKey: "2026-10-02", cellSize: { width: 218, height: 176 },
    initialEditingId: editing ? events[0]?.id : null,
    onClose: vi.fn(), onCreated: vi.fn(), onUpdated: vi.fn(), onDeleted: vi.fn(),
  };
}
export const saved: TimelineRecord = {
  id: "e1", collectionId: "c1", event: "Existing title", notes: "Private short note",
  date: "2026-10-02 09:30:00.000Z", type: "news", image: "", created: "", updated: "",
};
export const change = (element: Element, value: string) => element.props.onChange({ target: { value } });
export const transfer = (file: File) => ({ files: [file], items: [], types: ["Files"] });

beforeEach(() => {
  hooks.states = [];
  hooks.refs = [];
  vi.clearAllMocks();
  vi.mocked(createTimelineEvent).mockResolvedValue({ ...saved, details: "Caption" });
  vi.mocked(updateTimelineEvent).mockResolvedValue({ ...saved, details: "Caption" });
  vi.mocked(downscaleImage).mockResolvedValue({ blob: new Blob(["compressed"]), filename: "calendar.jpg" });
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:staged-image");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("calendar editor polish", () => {
  it.each([
    { events: [] }, { events: [{ ...saved, details: "" }] }, { events: [saved] },
  ])("enables Additional information for empty or legacy records ($events)", ({ events }) => {
    const modal = render(propsFor(events));
    expect(labeled(modal, "Additional information").props.disabled).not.toBe(true);
    expect(labeled(modal, "Additional information").props.placeholder).toBe("Additional information…");
    expect(textIn(modal)).not.toMatch(/Additional information/i);
    expect(elements(modal).filter((element) => element.props.className === "am-field-label")).toEqual([]);
    expect(textIn(modal)).not.toMatch(/Available once|Shown when the day|Exact size|approximate|Drop, paste/);
    expect(modalSource).not.toContain("additional-information database field is enabled");
    expect(modalSource).not.toContain("Shown when the day is opened on desktop and the website");
    expect(calendarSource).not.toContain("detailsSupported");
  });

  it("keeps the type dot and options beside an accessible optional time, with no visible labels", () => {
    const row = classed(render(propsFor()), "cal-modal-field-row");
    expect(elements(row).filter((element) => element.props.className === "am-field-label")).toEqual([]);
    expect(textIn(row)).toBe("Time");
    expect(labeled(row, "Event type").props.options).toEqual(EVENT_TYPES.map((type) => ({ value: type.key, label: type.label })));
    expect(elements(row).find((element) => element.type === CalendarEventMarker)?.props.type).toBe("news");
    expect(labeled(row, "Time (optional)").props).toMatchObject({ type: "time", value: "" });
    expect(labeled(row, "Time (optional)").props.required).not.toBe(true);
    expect(classed(row, "cal-modal-time-placeholder").props["aria-hidden"]).toBe("true");
    expect(css).toMatch(/\.cal-modal-time-empty[^}]+::-webkit-datetime-edit\s*\{\s*opacity: 0;/);
    expect(css).toMatch(/\.cal-modal-time-wrap:focus-within[^}]+\{\s*display: none;/);
  });

  it("opens the hidden image picker from a flat icon-only control to the left of Type", () => {
    const modal = render(propsFor());
    const preview = classed(modal, "cal-preview-block");
    const row = classed(modal, "cal-modal-field-row");
    const picker = labeled(row, "Attach image");
    const controls = Children.toArray(row.props.children).filter(isValidElement);
    expect((controls[0] as Element).props["aria-label"]).toBe("Attach image");
    expect(labeled(controls[1], "Event type")).toBeDefined();
    expect(labeled(preview, "Attach image")).toBeUndefined();
    expect(textIn(picker)).toBe("");
    expect(elements(picker).some((element) => element.type === PaperclipIcon)).toBe(true);
    expect(elements(preview).find((element) => element.type === ZoomDayCell)?.props.style).toEqual({ width: 218, height: 176 });
    const input = elements(modal).find((element) => element.props.type === "file")!;
    const click = vi.fn();
    input.props.ref.current = { click };
    picker.props.onClick();
    expect(click).toHaveBeenCalledOnce();
    expect(input.props.accept).toBe("image/*");
    const attachCss = /\.cal-modal-attach\s*\{([^}]+)\}/.exec(css)![1];
    expect(attachCss).toContain("width: var(--ctl-h-lg)");
    expect(attachCss).toContain("border: 0");
    expect(attachCss).toContain("background: transparent");
    expect(attachCss).not.toMatch(/dashed|100%/);
  });

  it.each(["paste", "drop", "picker"])("still compresses, previews, uploads and removes an image from %s", async (source) => {
    const props = propsFor();
    let modal = render(props);
    const file = new File(["image"], "original.png", { type: "image/png" });
    const preventDefault = vi.fn();
    const panel = classed(modal, "cal-day-modal");
    if (source === "paste") panel.props.onPaste({ clipboardData: transfer(file), preventDefault });
    else if (source === "drop") {
      const dataTransfer = { ...transfer(file), dropEffect: "none" };
      panel.props.onDragEnter({ dataTransfer });
      panel.props.onDragOver({ dataTransfer, preventDefault });
      expect(dataTransfer.dropEffect).toBe("copy");
      expect(classed(render(props), "cal-day-modal").props.className).toContain("cal-day-modal-drop");
      panel.props.onDrop({ dataTransfer, preventDefault });
    } else {
      const target = { files: [file], value: "original.png" };
      elements(modal).find((element) => element.props.type === "file")!.props.onChange({ target });
      expect(target.value).toBe("");
    }
    expect(downscaleImage).toHaveBeenCalledWith(file);
    if (source !== "picker") expect(preventDefault).toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve));
    modal = render(props);
    const preview = elements(modal).find((element) => element.type === ZoomDayCell)!;
    expect(preview.props.events.at(-1)?.imageSrc).toBe("blob:staged-image");
    classed(modal, "am-btn-primary").props.onClick();
    expect(createTimelineEvent).toHaveBeenCalledWith(expect.objectContaining({ details: "" }), { blob: expect.any(Blob), filename: "calendar.jpg" });
    await new Promise((resolve) => setTimeout(resolve));
    // Reset the saved form and stage once more to exercise explicit removal.
    modal = render(props);
    classed(modal, "cal-day-modal").props.onPaste({ clipboardData: transfer(file), preventDefault });
    await new Promise((resolve) => setTimeout(resolve));
    modal = render(props);
    labeled(modal, "Remove image").props.onClick();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:staged-image");
    expect(labeled(render(props), "Remove image")).toBeUndefined();
  });

  it.each([false, true])("always submits details through %s while preserving title, notes and literal time", async (editing) => {
    const props = propsFor(editing ? [saved] : [], editing);
    let modal = render(props);
    change(classed(modal, "cal-modal-event-input"), "  Existing title  ");
    change(elements(modal).find((element) => element.props.placeholder?.startsWith("Notes"))!, saved.notes);
    change(labeled(modal, "Additional information"), "  Caption  ");
    change(labeled(modal, "Time (optional)"), "09:30");
    modal = render(props);
    expect(textIn(classed(modal, "cal-modal-field-row"))).toBe("");
    classed(modal, "am-btn-primary").props.onClick();
    const draft = { event: saved.event, notes: saved.notes, type: saved.type, date: saved.date, details: "Caption" };
    if (editing) expect(updateTimelineEvent).toHaveBeenCalledWith(saved.id, draft, undefined);
    else expect(createTimelineEvent).toHaveBeenCalledWith(draft, undefined);
    await new Promise((resolve) => setTimeout(resolve));
    expect(editing ? props.onUpdated : props.onCreated).toHaveBeenCalledWith(expect.objectContaining({ details: "Caption" }));
  });

  testCalendarImageEditing(hooks, { propsFor, saved, render, labeled, classed, change, elements, transfer, css, textIn });
  testCalendarReadMode({ propsFor, saved, renderAsOpened, labeled, classed, change, elements, transfer });
});
