import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exportCalendar4K, loadCalendarImageOptions, saveCalendarImageOptions } from "./calendarExport";
import { toBlob } from "html-to-image";
import { offerCalendarImageExport } from "../../../ui/export/image/imageExport";
import { buildMonthGrid, type MonthData } from "../../../../components/views/calendar/grid/shared/calendarShared";
import { stylesheetSource } from "../../../../styles/shell/stylesheetSource";

const css = stylesheetSource("calendar.css");

vi.mock("html-to-image", () => ({ toBlob: vi.fn() }));
vi.mock("../../../ui/export/image/imageExport", () => ({ offerCalendarImageExport: vi.fn() }));
vi.mock("../../../chart/display/render/chartLogoWatermark", () => ({ prepareChartLogoWatermark: () => ({ toDataURL: () => "data:image/png;base64,dashboard" }) }));

// Minimal detached-DOM fixture, with no browser, renderer or network access.
class Element {
  className = "";
  textContent = "";
  src = "";
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  children: Element[] = [];
  parentElement: Element | null = null;
  removed = false;
  classList = { toggle: (name: string, enabled: boolean) => {
    this.className = this.className.split(" ").filter(part => part !== name).concat(enabled ? [name] : []).join(" ");
  }, remove: (name: string) => { this.className = this.className.split(" ").filter(part => part !== name).join(" "); } };
  decode = vi.fn(async () => {});
  constructor(readonly tag: string) {}
  append(...nodes: Element[]) { for (const node of nodes) { node.parentElement = this; this.children.push(node); } }
  setAttribute() {}
  remove() { this.removed = true; }
  querySelector(selector: string): Element | null { return this.querySelectorAll(selector)[0] ?? null; }
  querySelectorAll(selector: string): Element[] {
    return this.children.flatMap(child => [
      ...(selector === child.tag || selector.startsWith(".") && child.className.split(" ").includes(selector.slice(1)) ? [child] : []),
      ...child.querySelectorAll(selector),
    ]);
  }
  getBoundingClientRect() {
    return { width: parseFloat(this.style.width) || 1400, height: this.className.startsWith("cal-export ") || this.className === "cal-export" ? 700 : 600 };
  }
  cloneNode(deep = true) {
    const clone = new Element(this.tag);
    clone.className = this.className;
    clone.textContent = this.textContent;
    clone.src = this.src;
    clone.style = { ...this.style };
    clone.dataset = { ...this.dataset };
    if (deep) clone.append(...this.children.map(child => child.cloneNode()));
    return clone;
  }
}
const month: MonthData = { year: 2026, month: 9, label: "October 2026", days: [{ day: 12, dayOfWeek: 1, isToday: true, events: [
  { id: "e1", collectionId: "", event: "Facebook visit", type: "facebook", image: "photo.jpg", notes: "Note below image", details: "Caption", date: "2026-10-12", created: "", updated: "" },
] }], eventCount: 1 };
let parent: Element;
let source: Element;
let blob: Blob;
beforeEach(() => {
  vi.clearAllMocks();
  blob = new Blob(["the rendered calendar PNG"], { type: "image/png" });
  vi.mocked(toBlob).mockResolvedValue(blob);
  vi.stubGlobal("document", { fonts: { ready: Promise.resolve() }, createElement: (tag: string) => new Element(tag) });
  vi.stubGlobal("Image", class { src = ""; decode = async () => {}; });
  vi.stubGlobal("localStorage", { getItem: vi.fn(() => null), setItem: vi.fn() });
  parent = new Element("div");
  source = new Element("div");
  source.className = "cal-zoom-wrap cal-mobile-agenda";
  const photo = new Element("img"); photo.src = "data:image/png;base64,attachment";
  const note = new Element("div"); note.className = "cal-zoom-note"; note.textContent = "Note below image";
  source.append(photo, note);
  parent.append(source);
});
afterEach(() => vi.unstubAllGlobals());

describe("Calendar export shared-cell capture", () => {
  it.each(["desktop", "web"] as const)("captures the existing cells at their measured dimensions for %s", async edition => {
    await exportCalendar4K(month, source as unknown as HTMLElement, edition);
    expect(toBlob).not.toHaveBeenCalled();
    const request = vi.mocked(offerCalendarImageExport).mock.calls[0][0];
    expect(request.filename).toBe("UAMY_calendar_2026-10_4K.png");
    expect(await request.render(request.defaults)).toBe(blob);
    const [frame, options] = vi.mocked(toBlob).mock.calls[0];
    const element = frame as unknown as Element;
    expect(element.className).toBe(edition === "desktop" ? "cal-export cal-export-desktop" : "cal-export");
    expect(element.children[1].style).toMatchObject({ width: "1400px", height: "600px", flex: "none" });
    expect(element.children[1].children.map(child => child.tag)).toEqual(["img", "div"]);
    expect(element.querySelectorAll(".cal-zoom-note")[0].textContent).toBe("Note below image");
    expect(element.querySelectorAll(".cal-export-logo")[0].src).toBe("data:image/png;base64,dashboard");
    expect(element.querySelectorAll(".cal-export-legend-label").map(label => label.textContent)).toEqual(["Facebook"]);
    // The legend shares the header row with the logo and the month.
    expect(element.children[0].children.map(child => child.className)).toEqual(["cal-export-logo", "cal-export-title", "cal-export-legend"]);
    expect(options).toMatchObject({ width: 1424, canvasWidth: 4000, canvasHeight: Math.round(4000 * 700 / 1424), pixelRatio: 1 });
    expect(source.className).toBe("cal-zoom-wrap cal-mobile-agenda");
    expect(element.children[1].className).toBe("cal-zoom-wrap");
    expect(parent.children[1].removed).toBe(true);
    expect(parent.children[2].removed).toBe(true);
  });
  it("retains the same rounded day badges and removes the Today frame only in desktop captures", () => {
    expect(css).toMatch(/\.cal-export-desktop \.cal-zoom-cell:has\(> \.cal-zoom-today-chip\)::after\s*\{ display: none; \}/);
    expect(css).toMatch(/\.cal-zoom-cell \.cal-zoom-cell-top \.cal-zoom-pct-chip\s*\{\s*border-radius: 999px;/);
    expect(css).toMatch(/\.cal-zoom-event-pt\s*\{\s*background: transparent;/);
  });
  it.each(["desktop", "web"] as const)("always exports the live pane layers over a black base in the %s export", async edition => {
    await exportCalendar4K(month, source as unknown as HTMLElement, edition);
    const request = vi.mocked(offerCalendarImageExport).mock.calls[0][0];
    expect(request.defaults).not.toHaveProperty("background");
    await request.render(request.defaults);
    const capture = vi.mocked(toBlob).mock.calls[0][0] as unknown as Element;
    expect(capture.style.background).toBe("#000000");
    expect(capture.querySelector(".cal-zoom-wrap")?.style.background).toBe(
      "linear-gradient(var(--surface-pane), var(--surface-pane)), #000000",
    );
    expect(css).toMatch(/\.cal-zoom-cell\s*\{[^}]*background-color: rgba\(255, 255, 255, 0\.022\);/);
    expect(css).toMatch(/\.cal-zoom-weekend\s*\{\s*background-color: transparent;/);
    expect(source.style.background).toBeUndefined();
  });
  it("reports rasterization failure and always removes the detached capture", async () => {
    vi.mocked(toBlob).mockRejectedValueOnce(new Error("capture failed"));
    await exportCalendar4K(month, source as unknown as HTMLElement, "desktop");
    const request = vi.mocked(offerCalendarImageExport).mock.calls[0][0];
    await expect(request.render(request.defaults)).rejects.toThrow("capture failed");
    expect(parent.children[2].removed).toBe(true);
  });
  it("blocks a PNG when an event attachment cannot be loaded", async () => {
    source.children[0].src = "https://example.test/missing.jpg";
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false })));
    await expect(exportCalendar4K(month, source as unknown as HTMLElement, "desktop")).rejects.toThrow("attachment unavailable");
    expect(toBlob).not.toHaveBeenCalled();
    expect(offerCalendarImageExport).not.toHaveBeenCalled();
    expect(parent.children[1].removed).toBe(true);
  });

  it("customizes the snapshot independently of the live DOM and other in-flight renders", async () => {
    for (const className of ["cal-zoom-day-headers", "cal-zoom-cell-center", "cal-zoom-pct-chip", "cal-zoom-image-wrap", "cal-zoom-today-chip"]) {
      const node = new Element("div"); node.className = className; source.append(node);
    }
    await exportCalendar4K(month, source as unknown as HTMLElement, "web");
    const request = vi.mocked(offerCalendarImageExport).mock.calls[0][0];
    // The snapshot must also survive live month navigation/edits.
    source.children[1].textContent = "Changed after opening preview";
    const hidden = { ...request.defaults, title: "My calendar",
      logo: false, legend: false, weekdays: false, prices: false, change: false,
      images: false, notes: false, today: false, grid: false };
    await Promise.all([request.render(hidden), request.render(request.defaults)]);
    const custom = vi.mocked(toBlob).mock.calls[0][0] as unknown as Element;
    const original = vi.mocked(toBlob).mock.calls[1][0] as unknown as Element;
    expect(custom.style.background).toBe("#000000");
    expect(custom.className).toContain("cal-export-no-grid");
    expect(custom.className).toContain("cal-export-no-today");
    expect(custom.querySelector(".cal-export-title")?.textContent).toBe("My calendar");
    for (const selector of [".cal-export-logo", ".cal-export-legend", ".cal-zoom-day-headers", ".cal-zoom-cell-center",
      ".cal-zoom-pct-chip", ".cal-zoom-image-wrap", ".cal-zoom-note", ".cal-zoom-today-chip"]) {
      expect(custom.querySelector(selector)?.style.display).toBe("none");
      expect(original.querySelector(selector)?.style.display).toBe("");
    }
    expect(original.querySelector(".cal-zoom-note")?.textContent).toBe("Note below image");
    expect(original.querySelector(".cal-export-title")?.textContent).toBe("OCTOBER 2026");
    expect(source.children[0].style.display).toBeUndefined();
    expect(source.style.background).toBeUndefined();
    expect(parent.children.slice(1).every(node => node.removed)).toBe(true);
  });

  it("rejects an empty capture instead of offering a successful download", async () => {
    vi.mocked(toBlob).mockResolvedValueOnce(null);
    await exportCalendar4K(month, source as unknown as HTMLElement, "desktop");
    const request = vi.mocked(offerCalendarImageExport).mock.calls[0][0];
    await expect(request.render(request.defaults)).rejects.toThrow("canvas was empty");
    expect(parent.children[2].removed).toBe(true);
  });

  it.each(["desktop", "web"] as const)("hides actual weekend columns in both the live preview and saved %s PNG", async edition => {
    // May 2026 ends on Sunday: hiding weekends must also remove the empty final week.
    const selected = buildMonthGrid([], () => "", { start: { year: 2026, month: 4 }, end: { year: 2026, month: 4 } })[0];
    const headers = new Element("div"); headers.className = "cal-zoom-day-headers";
    const grid = new Element("div"); grid.className = "cal-zoom-grid";
    for (let index = 0; index < 7; index++) headers.append(new Element("div"));
    for (let index = 0; index < selected.days.length; index++) grid.append(new Element("div"));
    source.append(headers, grid);
    await exportCalendar4K(selected, source as unknown as HTMLElement, edition);
    const request = vi.mocked(offerCalendarImageExport).mock.calls[0][0];
    const preview = request.createPreview();
    const original = preview.element;
    for (const weekends of [false, true, false]) {
      const options = { ...request.defaults, weekends };
      preview.update(options);
      expect(toBlob).not.toHaveBeenCalled();
      await request.render(options);
      const capture = vi.mocked(toBlob).mock.calls[0][0] as unknown as Element;
      for (const frame of [preview.element as unknown as Element, capture]) {
        const dayHeaders = frame.querySelector(".cal-zoom-day-headers")!;
        const days = frame.querySelector(".cal-zoom-grid")!;
        expect(dayHeaders.style.gridTemplateColumns).toBe(`repeat(${weekends ? 7 : 5}, minmax(0, 1fr))`);
        expect(days.style.gridTemplateRows).toBe(`repeat(${weekends ? 6 : 5}, 1fr)`);
        expect(dayHeaders.children.filter(day => day.style.display !== "none")).toHaveLength(weekends ? 7 : 5);
        days.children.forEach((day, index) => {
          expect(day.style.display).toBe(weekends || index % 7 !== 0 && index % 7 !== 6 ? "flex" : "none");
        });
        const visible = days.children.filter(day => day.style.display !== "none");
        const endOfRow = weekends ? 6 : 4;
        expect(visible[endOfRow].style.borderRightWidth).toBe("0");
        expect(visible[visible.length - 1].style.borderBottomWidth).toBe("0");
      }
      expect(preview.element).toBe(original);
      vi.mocked(toBlob).mockClear();
    }
    expect(headers.children.every(day => day.style.display === undefined)).toBe(true);
  });

  it("updates one preview snapshot without rasterizing, creating URLs, or replacing the content", async () => {
    await exportCalendar4K(month, source as unknown as HTMLElement, "desktop");
    const request = vi.mocked(offerCalendarImageExport).mock.calls[0][0];
    const preview = request.createPreview();
    const title = preview.element.querySelector(".cal-export-title");
    const photo = preview.element.querySelector("img");
    for (const name of ["One", "Two", "Three"]) preview.update({ ...request.defaults, title: name, notes: false });
    expect(preview.element.querySelector(".cal-export-title")).toBe(title);
    expect(title?.textContent).toBe("Three");
    expect(preview.element.querySelector("img")).toBe(photo);
    expect(toBlob).not.toHaveBeenCalled();
    expect(parent.children).toHaveLength(2); // Original calendar and removed preparation host only.
  });

  it("remembers calendar options without reusing a previous month's title or chart preferences", () => {
    const saved = { ...loadCalendarImageOptions("OCTOBER 2026"), title: "Custom", images: false };
    saveCalendarImageOptions(saved);
    const [key, json] = vi.mocked(localStorage.setItem).mock.calls[0];
    expect(key).toBe("antimonkey:calendar-export:prefs");
    expect(JSON.parse(json)).not.toHaveProperty("title");
    vi.mocked(localStorage.getItem).mockReturnValue(json);
    expect(loadCalendarImageOptions("NOVEMBER 2026")).toMatchObject({ title: "NOVEMBER 2026", images: false });
    vi.mocked(localStorage.getItem).mockReturnValue('{"grid":"false","logo":false,"background":"#ffffff"}');
    const stale = loadCalendarImageOptions("NOVEMBER 2026");
    expect(stale).toMatchObject({ grid: true, logo: false });
    expect(stale).not.toHaveProperty("background");
    vi.mocked(localStorage.getItem).mockReturnValue("malformed");
    expect(loadCalendarImageOptions("NOVEMBER 2026").logo).toBe(true);
  });
});
