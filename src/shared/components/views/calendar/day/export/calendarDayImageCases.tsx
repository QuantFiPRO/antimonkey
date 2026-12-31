import { ZoomDayCell } from "../ZoomDayCell";
import { expect,it,vi } from "vitest";
import { createTimelineEvent,updateTimelineEvent } from "../../../../../../desktop/api/pocketbase/pocketbase";
import { downscaleImage } from "../../../../../utils/features/calendar/export/calendarImage";
import { showAppToast } from "../../../../../utils/ui/toast";
import type * as CalendarTest from "../dialogs/CalendarDayModal.test";

type ImageTestHelpers = Pick<typeof CalendarTest, "propsFor" | "saved" | "render" | "labeled" | "classed" | "change" | "elements" | "transfer" | "css" | "textIn">;

export function testCalendarImageEditing(hooks: CalendarTest.CalendarEditorHooks, helpers: ImageTestHelpers) {
  const { propsFor, saved, render, labeled, classed, change, elements, transfer, css, textIn } = helpers;
  it("loads existing details and retains the existing image until explicitly removed", () => {
    const props = propsFor([{ ...saved, details: "Existing context", image: "visit.png" }], true);
    let modal = render(props);
    expect(labeled(modal, "Additional information").props.value).toBe("Existing context");
    expect(labeled(modal, "Time (optional)").props.value).toBe("09:30");
    labeled(modal, "Remove image").props.onClick();
    modal = render(props);
    classed(modal, "am-btn-primary").props.onClick();
    expect(updateTimelineEvent).toHaveBeenCalledWith(saved.id, expect.objectContaining({ details: "Existing context" }), null);
  });

  it("saves on Ctrl+Enter, closes at once, and rolls the grid back with a toast when PocketBase refuses", async () => {
    vi.mocked(updateTimelineEvent).mockResolvedValue(null);
    const original = { ...saved, details: "Keep this context" };
    const props = propsFor([original], true);
    let modal = render(props);
    change(labeled(modal, "Additional information"), "Keep this edited context");
    render(props);
    const addEventListener = vi.fn();
    const removeEventListener = vi.fn();
    vi.stubGlobal("window", { addEventListener, removeEventListener });
    const cleanups = hooks.effects.map((effect) => effect());
    const onKey = addEventListener.mock.calls.find(([name]) => name === "keydown")![1];
    const preventDefault = vi.fn();
    onKey({ key: "Enter", ctrlKey: true, preventDefault });
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(updateTimelineEvent).toHaveBeenCalledOnce();
    // Optimistic: the grid shows the edit and the dialog closes before PocketBase answers.
    expect(props.onUpdated).toHaveBeenCalledWith(expect.objectContaining({ details: "Keep this edited context" }));
    expect(props.onClose).toHaveBeenCalledOnce();
    await new Promise((resolve) => setTimeout(resolve));
    expect(props.onUpdated).toHaveBeenLastCalledWith(original);
    expect(showAppToast).toHaveBeenCalledWith(expect.stringContaining("Only superusers can perform this action. (HTTP 403)"), "error", 10000);
    cleanups.forEach((cleanup) => { if (typeof cleanup === "function") cleanup(); });
    expect(removeEventListener).toHaveBeenCalledWith("keydown", onKey);
  });

  it.each([false, true])("pastes a Facebook image beside Additional information and saves both through edit=%s", async (editing) => {
    const props = propsFor(editing ? [{ ...saved, type: "facebook", image: "existing.png", details: "Original caption" }] : [], editing);
    let modal = render(props);
    labeled(modal, "Event type").props.onChange("facebook");
    change(classed(modal, "cal-modal-event-input"), "Facebook update");
    change(labeled(modal, "Additional information"), "Keep my caption");
    modal = render(props);
    const detailsClassBeforePaste = classed(modal, "cal-modal-details").props.className;
    const file = new File(["paste"], "clipboard.png", { type: "image/png" });
    const preventDefault = vi.fn();
    classed(modal, "cal-day-modal").props.onPaste({ clipboardData: transfer(file), preventDefault });
    expect(classed(render(props), "am-btn-primary").props.disabled).toBe(true);
    await new Promise((resolve) => setTimeout(resolve));
    modal = render(props);
    const container = classed(modal, "cal-modal-details");
    expect(container.props.className).toBe(detailsClassBeforePaste);
    expect(container.props.className).toContain("cal-modal-details-facebook");
    // A paste adds to the event's images; the thumb shows the event's first one.
    expect(classed(container, "cal-modal-details-thumb").props).toMatchObject({ src: editing ? "/saved-image.png" : "blob:staged-image", alt: "Facebook attachment" });
    expect(labeled(container, "Additional information").props.value).toBe("Keep my caption");
    expect(labeled(container, "Additional information").props.autoSize).toMatchObject({ minRows: 3 });
    expect(labeled(container, "Additional information").props.children).toBeUndefined();
    classed(modal, "am-btn-primary").props.onClick();
    const data = expect.objectContaining({ type: "facebook", event: "Facebook update", details: "Keep my caption" });
    const image = expect.objectContaining({ filename: "calendar.jpg", blob: expect.any(Blob) });
    if (editing) expect(updateTimelineEvent).toHaveBeenCalledWith(saved.id, data, { remove: [], add: [image] });
    else expect(createTimelineEvent).toHaveBeenCalledWith(data, image);
    expect(preventDefault).toHaveBeenCalledOnce();
  });

  it("discards an image still processing when switching to a different event", async () => {
    let resolveImage!: (value: { blob: Blob; filename: string }) => void;
    vi.mocked(downscaleImage).mockReturnValueOnce(new Promise(resolve => { resolveImage = resolve; }));
    const props = propsFor([{ ...saved, type: "facebook", image: "existing.png" }]);
    let modal = render(props);
    classed(modal, "cal-day-modal").props.onPaste({ clipboardData: transfer(new File(["paste"], "a.png", { type: "image/png" })), preventDefault: vi.fn() });
    elements(modal).find(element => element.props.className === "cal-event-open")!.props.onClick();
    resolveImage({ blob: new Blob(["old"]), filename: "old.png" });
    await new Promise((resolve) => setTimeout(resolve));
    modal = render(props);
    expect(classed(modal, "cal-modal-details-thumb").props.src).toBe("/saved-image.png");
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("grows both text fields with their content while keeping a bounded, scrollable editor", () => {
    const modal = render(propsFor());
    for (const label of ["Notes", "Additional information"]) {
      expect(labeled(modal, label).props.autoSize).toEqual({ minRows: 3, maxRows: 16 });
    }
    expect(/\.cal-modal-notes\s*\{([^}]+)\}/.exec(css)![1]).toContain("resize: none");
  });

  it.each([true, false])("updates an image-only event's caption without creating another event (opened=%s)", async opened => {
    const imageOnly = { ...saved, date: "2026-10-20 12:00:00.000Z", event: "", notes: "", image: "existing.jpg", details: "" };
    const props = { ...propsFor([imageOnly], opened), dateKey: "2026-10-20", cell: { day: 20, dayOfWeek: 2, events: [imageOnly] } };
    let modal = render(props);
    if (!opened) {
      classed(modal, "cal-event-open").props.onClick();
      modal = render(props);
    }
    expect(textIn(classed(modal, "am-btn-primary"))).toBe("Save changes");
    change(labeled(modal, "Additional information"), "The complete post description\nwith another paragraph.");
    modal = render(props);
    expect(classed(modal, "am-btn-primary").props.disabled).toBe(false);
    classed(modal, "am-btn-primary").props.onClick();
    expect(updateTimelineEvent).toHaveBeenCalledWith(imageOnly.id, expect.objectContaining({
      event: "", notes: "", details: "The complete post description\nwith another paragraph.", date: imageOnly.date,
    }), undefined);
    expect(createTimelineEvent).not.toHaveBeenCalled();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve));
    // Once optimistically, once with PocketBase's saved record.
    expect(props.onUpdated).toHaveBeenCalledTimes(2);
    expect(showAppToast).toHaveBeenCalledWith("Event saved");
  });

  it("lets the preview image be dragged to a crop that saves with the event and shows in the cell", async () => {
    const withImage = { ...saved, image: "existing.jpg", image_focus: "" };
    const props = propsFor([withImage], true);
    let modal = render(props);
    const preview = () => elements(modal).find((element) => element.type === ZoomDayCell)!;
    const editorOf = () => (preview().props as { imageEditor?: { id: string; onChange: (index: number, focus: { x: number; y: number; zoom: number }) => void } }).imageEditor!;
    const editor = editorOf();
    expect(editor.id).toBe(withImage.id);
    expect(classed(modal, "am-btn-primary").props.disabled).toBe(true);
    editor.onChange(0, { x: 20, y: 0, zoom: 1.5 });
    modal = render(props);
    expect(preview().props.events[0]).toMatchObject({ imageFoci: ["20,0,1.5"] });
    expect(classed(modal, "am-btn-primary").props.disabled).toBe(false);
    // Dragging back to centered is no change at all.
    editorOf().onChange(0, { x: 50, y: 50, zoom: 1 });
    modal = render(props);
    expect(classed(modal, "am-btn-primary").props.disabled).toBe(true);
    editorOf().onChange(0, { x: 20, y: 0, zoom: 1.5 });
    modal = render(props);
    classed(modal, "am-btn-primary").props.onClick();
    // The crop stays on this machine; the files are untouched.
    expect(updateTimelineEvent).toHaveBeenCalledWith(withImage.id, expect.not.objectContaining({ image_focus: expect.anything() }), undefined);
    await new Promise((resolve) => setTimeout(resolve));
    // Once optimistically, once with PocketBase's saved record.
    expect(props.onUpdated).toHaveBeenCalledTimes(2);
    expect(showAppToast).toHaveBeenCalledWith("Event saved");
  });

  it("adds a pasted image to an event that already has one instead of replacing it", async () => {
    const props = propsFor([{ ...saved, image: "existing.jpg" }], true);
    let modal = render(props);
    const file = new File(["second"], "second.png", { type: "image/png" });
    classed(modal, "cal-day-modal").props.onPaste({ clipboardData: transfer(file), preventDefault: vi.fn() });
    await new Promise((resolve) => setTimeout(resolve));
    modal = render(props);
    const preview = elements(modal).find((element) => element.type === ZoomDayCell)!;
    expect((preview.props.events[0] as { imageSrcs?: string[] }).imageSrcs).toEqual(["/saved-image.png", "blob:staged-image"]);
    expect(elements(modal).filter((element) => element.props["aria-label"] === "Remove image")).toHaveLength(2);
    classed(modal, "am-btn-primary").props.onClick();
    expect(updateTimelineEvent).toHaveBeenCalledWith(saved.id, expect.anything(), { remove: [], add: [expect.objectContaining({ filename: "calendar.jpg" })] });
  });

  it("has no draggable preview without an image", () => {
    const modal = render(propsFor([saved], true));
    expect((elements(modal).find((element) => element.type === ZoomDayCell)!.props as { imageEditor?: unknown }).imageEditor).toBeUndefined();
  });

  it.each([false, true])("allows Additional information as the only text when editing=%s", editing => {
    const detailsOnly = { ...saved, event: "", notes: "", details: "" };
    const props = propsFor(editing ? [detailsOnly] : [], editing);
    let modal = render(props);
    expect(classed(modal, "am-btn-primary").props.disabled).toBe(true);
    change(labeled(modal, "Additional information"), "A saved caption without a headline");
    modal = render(props);
    expect(classed(modal, "am-btn-primary").props.disabled).toBe(false);
    classed(modal, "am-btn-primary").props.onClick();
    const draft = expect.objectContaining({ event: "", notes: "", details: "A saved caption without a headline" });
    if (editing) expect(updateTimelineEvent).toHaveBeenCalledWith(saved.id, draft, undefined);
    else expect(createTimelineEvent).toHaveBeenCalledWith(draft, undefined);
  });

  it.each([
    { field: "title", original: saved.event, next: "Edited title" },
    { field: "Notes", original: saved.notes, next: "Edited note" },
    { field: "Additional information", original: "", next: "New context" },
    { field: "Event type", original: "news", next: "twitter" },
    { field: "Time (optional)", original: "09:30", next: "10:15" },
  ])("enables Save changes only while $field differs from the saved event", ({ field, original, next }) => {
    const props = propsFor([saved], true);
    let modal = render(props);
    expect(classed(modal, "am-btn-primary").props.disabled).toBe(true);
    classed(modal, "am-btn-primary").props.onClick();
    expect(updateTimelineEvent).not.toHaveBeenCalled();
    const edit = (value: string) => {
      const control = field === "title" ? classed(modal, "cal-modal-event-input") : labeled(modal, field);
      if (field === "Event type") control.props.onChange(value);
      else change(control, value);
      modal = render(props);
    };
    edit(next);
    expect(classed(modal, "am-btn-primary").props.disabled).toBe(false);
    edit(original);
    expect(classed(modal, "am-btn-primary").props.disabled).toBe(true);
  });

  it.each([false, true])("counts a staged image or removal as an edit (existing image=%s)", async existing => {
    const props = propsFor([{ ...saved, image: existing ? "saved.png" : "" }], true);
    let modal = render(props);
    expect(classed(modal, "am-btn-primary").props.disabled).toBe(true);
    const file = new File(["image"], "new.png", { type: "image/png" });
    classed(modal, "cal-day-modal").props.onPaste({ clipboardData: transfer(file), preventDefault: vi.fn() });
    expect(classed(render(props), "am-btn-primary").props.disabled).toBe(true);
    await new Promise((resolve) => setTimeout(resolve));
    modal = render(props);
    expect(classed(modal, "am-btn-primary").props.disabled).toBe(false);
    labeled(modal, "Remove image").props.onClick();
    modal = render(props);
    // Removing the newly added image restores a saved event with no image;
    // removing a replacement also clears the original and remains a change.
    expect(classed(modal, "am-btn-primary").props.disabled).toBe(!existing);
  });

  it("allows clearing the only saved note and does not mistake normalized defaults for edits", () => {
    const props = propsFor([{ ...saved, event: "", notes: "Only note", type: "", date: "2026-10-02 12:00:00.000Z" }], true);
    let modal = render(props);
    expect(classed(modal, "am-btn-primary").props.disabled).toBe(true);
    change(labeled(modal, "Notes"), "");
    modal = render(props);
    expect(classed(modal, "am-btn-primary").props.disabled).toBe(false);
    classed(modal, "am-btn-primary").props.onClick();
    expect(updateTimelineEvent).toHaveBeenCalledWith(saved.id, expect.objectContaining({ event: "", notes: "", details: "" }), undefined);
  });
}
