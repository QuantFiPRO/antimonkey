import { expect, it, vi } from "vitest";
import { createTimelineEvent } from "../../../../../../desktop/api/pocketbase/pocketbase";
import { showAppToast } from "../../../../../utils/ui/toast";
import type { TimelineRecord } from "../../../../../support/model/types";
import type * as CalendarTest from "../dialogs/CalendarDayModal.test";

type ReadTestHelpers = Pick<typeof CalendarTest, "propsFor" | "saved" | "renderAsOpened" | "labeled" | "classed" | "change" | "elements" | "transfer">;

/** A saved event opens as text; the pencil edits it in place; a save closes at once. */
export function testCalendarReadMode(helpers: ReadTestHelpers) {
  const { renderAsOpened, propsFor, saved, elements, labeled, classed, change, transfer } = helpers;
  const flush = () => new Promise((resolve) => setTimeout(resolve));
  const withImages: TimelineRecord = { ...saved, image: "a.jpg", images: ["a.jpg", "b.jpg"], details: "Context" };
  it("opens a saved event as text with its images and no inputs, list or save", () => {
    const modal = renderAsOpened(propsFor([withImages], true));
    expect(classed(modal, "cal-modal-read")).toBeDefined();
    expect(labeled(modal, "Additional information")).toBeUndefined();
    expect(classed(modal, "cal-event-list")).toBeUndefined();
    expect(classed(modal, "am-btn-primary")).toBeUndefined();
    expect(elements(modal).filter((element) => element.type === "img" && element.props.src === "/saved-image.png")).toHaveLength(2);
    expect(labeled(modal, "Remove image")).toBeUndefined();
  });

  it("turns the fields into inputs with the pencil, each image with its own x", () => {
    const props = propsFor([withImages], true);
    labeled(renderAsOpened(props), "Edit event").props.onClick();
    const modal = renderAsOpened(props);
    expect(labeled(modal, "Additional information").props.value).toBe("Context");
    expect(elements(modal).filter((element) => element.props["aria-label"] === "Remove image")).toHaveLength(2);
    expect(labeled(modal, "Edit event")).toBeUndefined();
  });

  it("switches to editing when an image is pasted onto a saved event", async () => {
    const props = propsFor([withImages], true);
    classed(renderAsOpened(props), "cal-day-modal").props.onPaste({ clipboardData: transfer(new File(["x"], "x.png", { type: "image/png" })), preventDefault: vi.fn() });
    await flush();
    const modal = renderAsOpened(props);
    expect(elements(modal).filter((element) => element.props["aria-label"] === "Remove image")).toHaveLength(3);
  });

  it("adds a new event at once, then swaps in PocketBase's record and says so", async () => {
    const real = { ...saved, id: "real", event: "Fresh" };
    vi.mocked(createTimelineEvent).mockResolvedValue(real);
    const props = propsFor([]);
    change(classed(renderAsOpened(props), "cal-modal-event-input"), "Fresh");
    classed(renderAsOpened(props), "am-btn-primary").props.onClick();
    const pending = vi.mocked(props.onCreated).mock.calls[0][0];
    expect(pending).toMatchObject({ event: "Fresh" });
    expect(pending.id).toMatch(/^pending-/);
    expect(props.onClose).toHaveBeenCalledOnce();
    await flush();
    expect(props.onDeleted).toHaveBeenCalledWith(pending.id);
    expect(props.onCreated).toHaveBeenLastCalledWith(real);
    expect(showAppToast).toHaveBeenCalledWith("Event added");
  });
}
