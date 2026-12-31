// Capture the shared Calendar DOM at its live CSS size, then rasterize at 4K.
// The shared preview customizes a detached snapshot and saves the same 4K PNG.
import { toBlob } from "html-to-image";
import { EVENT_TYPES, getEventType, gridRows, type MonthData } from "../../../../components/views/calendar/grid/shared/calendarShared";
import { prepareChartLogoWatermark } from "../../../chart/display/render/chartLogoWatermark";
import { offerCalendarImageExport } from "../../../ui/export/image/imageExport";
import { positionCalendarOpex } from "../calendarCellLayout";

const EXPORT_WIDTH = 4000;
/** Always dark: the title, legend and event text are light, so the base never changes. */
const CALENDAR_IMAGE_BACKGROUND = "#000000";

export interface CalendarImageOptions {
  title: string;
  logo: boolean;
  legend: boolean;
  grid: boolean;
  weekdays: boolean;
  weekends: boolean;
  prices: boolean;
  change: boolean;
  images: boolean;
  notes: boolean;
  today: boolean;
}

const PREFS_KEY = "antimonkey:calendar-export:prefs";
const VISIBILITY = {
  logo: ".cal-export-logo",
  legend: ".cal-export-legend",
  weekdays: ".cal-zoom-day-headers",
  prices: ".cal-zoom-cell-center",
  change: ".cal-zoom-pct-chip",
  images: ".cal-zoom-image-wrap",
  notes: ".cal-zoom-note",
  today: ".cal-zoom-today-chip",
} as const;

export function loadCalendarImageOptions(title: string): CalendarImageOptions {
  const defaults: CalendarImageOptions = {
    title,
    logo: true, legend: true, grid: true, weekdays: true, weekends: true, prices: true,
    change: true, images: true, notes: true, today: true,
  };
  try {
    const stored = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null") as Partial<CalendarImageOptions> | null;
    if (!stored || typeof stored !== "object") return defaults;
    for (const key of ["grid", "weekends", ...Object.keys(VISIBILITY)] as const) {
      const option = key as keyof typeof VISIBILITY | "grid" | "weekends";
      if (typeof stored[option] === "boolean") defaults[option] = stored[option];
    }
  } catch { /* Expected fallback: Use the visible calendar settings if storage is unavailable. */ }
  return defaults;
}

export function saveCalendarImageOptions(options: CalendarImageOptions): void {
  // Each month's own title starts fresh; visibility choices are remembered.
  const { title: _title, ...prefs } = options;
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); }
  catch { /* Storage is optional. */ }
}

function applyOptions(frame: HTMLElement, options: CalendarImageOptions): void {
  frame.style.background = CALENDAR_IMAGE_BACKGROUND;
  frame.classList.toggle("cal-export-no-grid", !options.grid);
  frame.classList.toggle("cal-export-no-today", !options.today);
  const title = frame.querySelector<HTMLElement>(".cal-export-title")!;
  title.textContent = options.title;
  title.style.display = options.title.trim() ? "" : "none";
  frame.querySelector<HTMLElement>(".cal-export-header")!.style.display = options.logo || options.title.trim() || options.legend ? "" : "none";
  for (const [key, selector] of Object.entries(VISIBILITY)) {
    for (const node of frame.querySelectorAll<HTMLElement>(selector)) {
      node.style.display = options[key as keyof typeof VISIBILITY] ? "" : "none";
    }
  }
  // Preserve the live pane beneath the day fills: closed days are transparent,
  // while trading days add their light wash. Only replace the base background.
  frame.querySelector<HTMLElement>(".cal-zoom-wrap")!.style.background =
    `linear-gradient(var(--surface-pane), var(--surface-pane)), ${CALENDAR_IMAGE_BACKGROUND}`;

  // Export layout is explicit, independent of the live page's responsive
  // container. Hide real weekend columns, including empty leading cells.
  for (const selector of [".cal-zoom-day-headers", ".cal-zoom-grid"]) {
    const grid = frame.querySelector<HTMLElement>(selector);
    if (!grid) continue;
    grid.style.gridTemplateColumns = `repeat(${options.weekends ? 7 : 5}, minmax(0, 1fr))`;
    if (selector === ".cal-zoom-grid") {
      grid.style.gridTemplateRows = `repeat(${grid.dataset[options.weekends ? "exportRows" : "exportWeekdayRows"]}, 1fr)`;
    }
    const cells = Array.from(grid.children) as HTMLElement[];
    const visible = cells.filter((_, index) => options.weekends || index % 7 !== 0 && index % 7 !== 6);
    const columns = options.weekends ? 7 : 5;
    const lastRow = Math.floor((visible.length - 1) / columns);
    cells.forEach((cell, index) => {
      const show = options.weekends || index % 7 !== 0 && index % 7 !== 6;
      cell.style.display = show ? "flex" : "none";
      if (selector !== ".cal-zoom-grid" || !show) return;
      const position = visible.indexOf(cell);
      cell.style.borderRightWidth = position % columns === columns - 1 ? "0" : "1px";
      cell.style.borderBottomWidth = Math.floor(position / columns) === lastRow ? "0" : "1px";
    });
  }
}

/** The exact white mark used by the Dashboard, with its black field removed. */
async function dashboardMark(): Promise<string> {
  const logo = new Image();
  logo.src = `${import.meta.env.BASE_URL}brand/usac-chart-logo.png`;
  await logo.decode();
  const mark = prepareChartLogoWatermark(logo);
  if (!mark) throw new Error("Calendar export artwork unavailable.");
  return mark.toDataURL("image/png");
}

async function readyImages(node: HTMLElement): Promise<void> {
  // A failed attachment must not silently vanish from a successful-looking PNG.
  const embedded = new Map<string, Promise<string>>();
  await Promise.all(Array.from(node.querySelectorAll("img")).map(async image => {
    image.loading = "eager";
    if (!image.src.startsWith("data:")) {
      let resource = embedded.get(image.src);
      if (!resource) {
        resource = fetch(image.src).then(async response => {
          if (!response.ok) throw new Error("Calendar attachment unavailable.");
          const blob = await response.blob();
          return new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(new Error("Calendar attachment could not be embedded."));
            reader.readAsDataURL(blob);
          });
        });
        embedded.set(image.src, resource);
      }
      image.src = await resource;
    }
    await image.decode();
  }));
}

export async function exportCalendar4K(month: MonthData, source: HTMLElement, edition: "desktop" | "web"): Promise<void> {
  const { width, height } = source.getBoundingClientRect();
  if (!(width > 0 && height > 0)) throw new Error("Calendar has no exportable area.");
  await document.fonts.ready;
  const parent = source.parentElement;
  if (!parent) throw new Error("Calendar is no longer available.");
  const host = document.createElement("div");
  host.className = "cal-export-host";
  host.setAttribute("aria-hidden", "true");
  host.inert = true;
  const frame = document.createElement("div");
  frame.className = `cal-export${edition === "desktop" ? " cal-export-desktop" : ""}`;
  frame.style.width = `${width + 24}px`;
  const header = document.createElement("div");
  header.className = "cal-export-header";
  const image = document.createElement("img");
  image.className = "cal-export-logo";
  image.alt = "Dashboard watermark";
  const title = document.createElement("div");
  title.className = "cal-export-title";
  title.textContent = month.label.toUpperCase();
  const legend = document.createElement("div");
  legend.className = "cal-export-legend";
  const types = new Set(month.days.flatMap(day => day?.events.map(getEventType) ?? []));
  for (const type of EVENT_TYPES.filter(type => types.has(type.key))) {
    const label = document.createElement("span");
    label.className = "cal-export-legend-label";
    label.style.color = type.color;
    label.textContent = type.label;
    legend.append(label);
  }
  header.append(image, title, legend);
  const calendar = source.cloneNode(true) as HTMLElement;
  // Phone presentation is an agenda; exported calendars retain the month grid.
  calendar.classList.remove("cal-mobile-agenda");
  const grid = calendar.querySelector<HTMLElement>(".cal-zoom-grid");
  if (grid) {
    grid.dataset.exportRows = String(gridRows(month));
    grid.dataset.exportWeekdayRows = String(gridRows(month, true));
  }
  calendar.style.flex = "none";
  calendar.style.width = `${width}px`;
  calendar.style.height = `${height}px`;
  // Export starts at the top of each day's content, independently of live scrolling.
  for (const content of calendar.querySelectorAll<HTMLElement>(".cal-zoom-events")) content.scrollTop = 0;
  frame.append(header, calendar);
  host.append(frame);
  // Keep the existing inherited theme and panel/container context.
  parent.append(host);
  try {
    image.src = await dashboardMark();
    await readyImages(frame);
  } finally {
    host.remove();
  }
  const monthNum = String(month.month + 1).padStart(2, "0");
  await offerCalendarImageExport({
    filename: `UAMY_calendar_${month.year}-${monthNum}_4K.png`,
    defaults: loadCalendarImageOptions(month.label.toUpperCase()),
    createPreview: () => {
      const element = frame.cloneNode(true) as HTMLElement;
      return {
        element,
        update: options => {
          applyOptions(element, options);
          for (const cell of element.querySelectorAll<HTMLElement>(".cal-zoom-cell")) positionCalendarOpex(cell);
        },
      };
    },
    render: async options => {
      // Each render owns its clone. Fast changes and Cancel cannot mutate an
      // in-flight capture, the saved snapshot, or the live calendar.
      const captureHost = host.cloneNode(false) as HTMLElement;
      const capture = frame.cloneNode(true) as HTMLElement;
      applyOptions(capture, options);
      captureHost.append(capture);
      parent.append(captureHost);
      try {
        for (const cell of capture.querySelectorAll<HTMLElement>(".cal-zoom-cell")) positionCalendarOpex(cell);
        const captureHeight = capture.getBoundingClientRect().height;
        const blob = await toBlob(capture, {
          width: width + 24,
          height: captureHeight,
          canvasWidth: EXPORT_WIDTH,
          canvasHeight: Math.round(EXPORT_WIDTH * captureHeight / (width + 24)),
          pixelRatio: 1,
        });
        if (!blob) throw new Error("Calendar export canvas was empty.");
        return blob;
      } finally {
        captureHost.remove();
      }
    },
  });
}
