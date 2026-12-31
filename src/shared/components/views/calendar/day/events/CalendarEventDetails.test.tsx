import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CalendarEventDetails } from "./CalendarEventDetails";
import { ZoomDayCell } from "../ZoomDayCell";
import { stylesheetSource } from "../../../../../styles/shell/stylesheetSource";

const calendarCss = stylesheetSource("calendar.css");

// Static markup fixture: OPEX's real geometry pass is exercised separately.
vi.mock("react", async original => ({
  ...await original<typeof import("react")>(),
  useRef: (value: unknown) => ({ current: value }),
  useLayoutEffect: () => {},
}));

describe("opened-day additional information", () => {
  const details = "NYSE source caption.\nhttps://www.facebook.com/NYSE.\nMore context.";
  const event = { id: "e1", event: "NYSE visit", notes: "Short cell note", type: "news", imageSrc: "/event.png", details };

  it("shows the full text, source link and uncropped image in the opened day", () => {
    const markup = renderToStaticMarkup(<CalendarEventDetails event={event} imageSrc={event.imageSrc} />);
    expect(markup).toContain("NYSE source caption.");
    expect(markup).toContain("More context.");
    expect(markup).toContain('href="https://www.facebook.com/NYSE"');
    expect(markup).toContain('rel="noopener noreferrer"');
    expect(markup).toContain('src="/event.png"');
  });

  it("keeps details out of the day cell while retaining its existing title and notes", () => {
    const markup = renderToStaticMarkup(<ZoomDayCell cell={{ day: 1, dayOfWeek: 4, events: [] }} events={[event]} />);
    expect(markup).toContain("NYSE visit");
    expect(markup).toContain("Short cell note");
    expect(markup).not.toContain("NYSE source caption");
    expect(markup).not.toContain("facebook.com");
  });

  it("treats HTML and executable links as plain text", () => {
    const markup = renderToStaticMarkup(<CalendarEventDetails event={{ event: "E", notes: "", details: '<script>alert(1)</script> javascript:alert(1)' }} />);
    expect(markup).not.toContain("<script>");
    expect(markup).not.toContain("<a");
    expect(markup).toContain("&lt;script&gt;");
  });

  it("needs no extra content for an older event without details or an image", () => {
    expect(renderToStaticMarkup(<CalendarEventDetails event={{ event: "Older event", notes: "" }} />)).toBe("");
  });

  it("keeps each note below its own image in the shared live/editor/export cell", () => {
    const events = [{ ...event, type: "facebook" }, { ...event, id: "e2", event: "Second title", notes: "Second note", imageSrc: "/second.png" }];
    const markup = renderToStaticMarkup(<ZoomDayCell cell={{ day: 12, dayOfWeek: 1, events: [] }} events={events} />);
    expect(markup).toContain('aria-label="Facebook"');
    expect(markup.indexOf('src="/event.png"')).toBeLessThan(markup.indexOf("Short cell note"));
    expect(markup.indexOf('src="/second.png"')).toBeLessThan(markup.indexOf("Second note"));
    expect(markup).not.toContain("cal-zoom-bullet");
  });

  it("keeps a text-only title on one line and pins its note to the foot of the cell", () => {
    const markup = renderToStaticMarkup(<ZoomDayCell cell={{ day: 12, dayOfWeek: 1, events: [] }} events={[{ ...event, imageSrc: null }]} />);
    expect(markup).toContain('<div class="cal-zoom-foot-notes"><div class="cal-zoom-note cal-zoom-note-foot">Short cell note</div></div>');
    expect(markup.indexOf("NYSE visit")).toBeLessThan(markup.indexOf("Short cell note"));
    // Titles and notes wrap at their own size; nothing is shrunk, clipped or cut with an ellipsis.
    expect(calendarCss).toMatch(/\.cal-zoom-event-text\s*\{[^}]*overflow-wrap: anywhere;/);
    expect(calendarCss).toMatch(/\.cal-zoom-note-foot\s*\{[^}]*white-space: normal;/);
    expect(calendarCss).not.toMatch(/text-overflow: ellipsis/);
    expect(calendarCss).toMatch(/\.cal-zoom-foot-notes\s*\{[^}]*margin-top: auto;/);
  });

  it("puts a price target above an insider trade on the same day", () => {
    const markup = renderToStaticMarkup(<ZoomDayCell cell={{ day: 12, dayOfWeek: 1, events: [] }} events={[
      { ...event, id: "buy", event: "Bardswich buys 5k shares", type: "insider_buy", imageSrc: null },
      { ...event, id: "pt", event: "H.C. Wainwright raises target", notes: "from $9.25", type: "pt", imageSrc: null },
    ]} />);
    expect(markup.indexOf("H.C. Wainwright")).toBeLessThan(markup.indexOf("Bardswich buys"));
  });

  it("puts a price target's note on a dedicated line beneath the headline", () => {
    const markup = renderToStaticMarkup(<ZoomDayCell cell={{ day: 7, dayOfWeek: 2, events: [] }} events={[{
      ...event, event: "Texas Capital Securities initiates coverage - Buy Rating", notes: "$9.50 Price Target", type: "pt", imageSrc: null,
    }]} />);
    expect(markup).toContain('class="cal-zoom-note cal-zoom-note-target"');
    expect(markup).not.toContain("cal-zoom-note-foot");
    expect(markup.indexOf("Buy Rating")).toBeLessThan(markup.indexOf("$9.50 Price Target"));
    expect(calendarCss).toMatch(/\.cal-zoom-note-target\s*\{[^}]*display: block;/);
  });

  it("preserves note-only days and the Today/OPEX flags", () => {
    const markup = renderToStaticMarkup(<ZoomDayCell cell={{ day: 16, dayOfWeek: 5, events: [], isToday: true, opex: true }} events={[{ ...event, event: "", imageSrc: null }]} />);
    expect(markup).toContain("Short cell note");
    expect(markup).toContain("cal-zoom-today-chip");
    expect(markup).toContain("cal-zoom-opex");
    expect(markup).not.toContain("cal-zoom-event-row");
  });
});
