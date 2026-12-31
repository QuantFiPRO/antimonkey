import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadFileExport } from "./fileExport";
import { showAppToast } from "../toast";

vi.mock("../toast", () => ({ showAppToast: vi.fn() }));
let link: { href: string; download: string; parentNode: unknown; click: ReturnType<typeof vi.fn> };
let remove: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks();
  remove = vi.fn(() => { link.parentNode = null; });
  const body = { appendChild: vi.fn(() => { link.parentNode = body; }), removeChild: remove };
  link = { href: "", download: "", parentNode: null, click: vi.fn() };
  vi.stubGlobal("document", { createElement: () => link, body });
  vi.stubGlobal("window", { setTimeout });
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:export");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("shared export delivery", () => {
  it.each(["image/png", "text/csv;charset=utf-8"])("delivers %s with the same cleanup and feedback", async type => {
    const blob = new Blob(["export bytes"], { type });
    downloadFileExport({ blob, filename: "export.file" });
    expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
    expect(link).toMatchObject({ href: "blob:export", download: "export.file" });
    expect(link.click).toHaveBeenCalledOnce();
    expect(remove).toHaveBeenCalledOnce();
    expect(showAppToast).toHaveBeenCalledWith("Exported export.file");
    await vi.advanceTimersByTimeAsync(1000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:export");
  });
  it("retains a caller's partial-data notice", () => {
    downloadFileExport({ blob: new Blob(["csv"]), filename: "atlas.csv" }, "Exported Atlas CSV; images were not checked.");
    expect(showAppToast).toHaveBeenCalledWith("Exported Atlas CSV; images were not checked.");
  });
  it("cleans up a failed download without displaying success", async () => {
    link.click.mockImplementation(() => { throw new Error("download blocked"); });
    expect(() => downloadFileExport({ blob: new Blob(["csv"]), filename: "atlas.csv" })).toThrow("download blocked");
    expect(remove).toHaveBeenCalledOnce();
    expect(showAppToast).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:export");
  });
});
