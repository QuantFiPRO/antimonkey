import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadImageExport, offerCalendarImageExport, setImageExportPreviewHandler, type CalendarImageExport } from "./imageExport";
import { showAppToast } from "../../toast";
import { loadCalendarImageOptions } from "../../../features/calendar/export/calendarExport";

vi.mock("../../toast", () => ({ showAppToast: vi.fn() }));
let anchor: { href: string; download: string; click: ReturnType<typeof vi.fn> };
let calendar: CalendarImageExport;
beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks();
  setImageExportPreviewHandler(null);
  anchor = { href: "", download: "", click: vi.fn() };
  vi.stubGlobal("document", { createElement: () => anchor, body: { appendChild: vi.fn(), removeChild: vi.fn() } });
  vi.stubGlobal("window", { setTimeout });
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:export");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  calendar = { filename: "calendar.png", defaults: loadCalendarImageOptions("NOVEMBER 2026"), render: vi.fn(), createPreview: vi.fn() };
});
afterEach(() => {
  setImageExportPreviewHandler(null);
  vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals();
});

describe("shared calendar preview and download delivery", () => {
  it("offers options to the mounted preview without downloading or claiming success", async () => {
    const preview = vi.fn();
    setImageExportPreviewHandler(preview);
    await offerCalendarImageExport(calendar);
    expect(preview).toHaveBeenCalledWith({ kind: "calendar", calendar });
    expect(calendar.render).not.toHaveBeenCalled();
    expect(anchor.click).not.toHaveBeenCalled();
    expect(showAppToast).not.toHaveBeenCalled();
  });

  it("downloads the PNG with its filename and shows the success toast", async () => {
    const blob = new Blob(["PNG"], { type: "image/png" });
    downloadImageExport({ blob, filename: calendar.filename });
    expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
    expect(anchor).toMatchObject({ href: "blob:export", download: "calendar.png" });
    expect(anchor.click).toHaveBeenCalledOnce();
    expect(showAppToast).toHaveBeenCalledWith("Exported calendar.png");
    await vi.advanceTimersByTimeAsync(1000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:export");
  });

  it("retains the default download fallback when the preview host is unavailable", async () => {
    vi.mocked(calendar.render).mockResolvedValue(new Blob(["PNG"]));
    await offerCalendarImageExport(calendar);
    expect(calendar.render).toHaveBeenCalledWith(calendar.defaults);
    expect(anchor.click).toHaveBeenCalledOnce();
    expect(showAppToast).toHaveBeenCalledWith("Exported calendar.png");
  });

  it("propagates fallback capture errors without a success notice or download", async () => {
    vi.mocked(calendar.render).mockRejectedValue(new Error("capture failed"));
    await expect(offerCalendarImageExport(calendar)).rejects.toThrow("capture failed");
    expect(anchor.click).not.toHaveBeenCalled();
    expect(showAppToast).not.toHaveBeenCalled();
  });
});
