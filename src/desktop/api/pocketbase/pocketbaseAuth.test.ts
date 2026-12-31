import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ fetch: vi.fn() }));
const core = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-http", () => ({ fetch: http.fetch }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: core.invoke }));
import { pocketBaseFailure, pocketBaseFetch } from "./pocketbaseAuth";
import { createTimelineEvent, fetchTimeline, timelineSaveError, updateTimelineEvent } from "./pocketbase";
import { setDesktopIntegrations } from "../integrations";
const toast = vi.hoisted(() => ({ showAppToast: vi.fn() }));
vi.mock("../../../shared/utils/ui/toast", () => toast);

setDesktopIntegrations({ pocketBaseUrl: "https://pb.example.test/pb" });
const response = (body: unknown, status = 200) => ({ status, json: async () => body, text: async () => JSON.stringify(body) });

beforeEach(() => {
  http.fetch.mockReset();
  core.invoke.mockReset();
  toast.showAppToast.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("desktop PocketBase session", () => {
  it("sends the owner's token with every request and keeps multipart bodies untouched", async () => {
    core.invoke.mockResolvedValue("owner-token");
    http.fetch.mockResolvedValue(response({}));
    const form = new FormData();
    await pocketBaseFetch("https://pb.example.test/pb/api/x", { method: "POST", body: form });
    const [, init] = http.fetch.mock.calls[0];
    expect(init.headers).toEqual({ Authorization: "owner-token" });
    expect(init.body).toBe(form);
    expect(new Request("https://pb.example.test/pb/api/x", init).headers.get("content-type")).toMatch(/^multipart\/form-data; boundary=/);
  });

  it("signs in again once when PocketBase rejects a stale token", async () => {
    core.invoke.mockResolvedValueOnce("old").mockResolvedValueOnce("new");
    http.fetch.mockResolvedValueOnce(response({}, 401)).mockResolvedValueOnce(response({ ok: true }));
    const res = await pocketBaseFetch("https://pb.example.test/pb/api/x", { method: "GET" });
    expect(res.status).toBe(200);
    expect(core.invoke).toHaveBeenLastCalledWith("pocketbase_token", { refresh: true });
    expect(http.fetch.mock.calls[1][1].headers).toEqual({ Authorization: "new" });
  });

  it("stays anonymous without credentials and says so when PocketBase refuses", async () => {
    core.invoke.mockResolvedValue(null);
    http.fetch.mockResolvedValue(response({ status: 403, message: "Only superusers can perform this action.", data: {} }, 403));
    expect(await createTimelineEvent({ event: "Insider buy", date: "2026-11-17 12:00:00.000Z", notes: "", type: "insider" })).toBeNull();
    expect(http.fetch.mock.calls[0][1].headers).toEqual({ "Content-Type": "application/json" });
    expect(timelineSaveError()).toBe("Only superusers can perform this action. (HTTP 403). The desktop is not signed in to PocketBase: add ANTIMONKEY_PB_EMAIL and ANTIMONKEY_PB_PASSWORD to .env");
  });

  it("names the backend's sign-in failure instead of a generic one", async () => {
    core.invoke.mockRejectedValue("PocketBase refused the desktop sign-in (HTTP 400). Check ANTIMONKEY_PB_EMAIL and ANTIMONKEY_PB_PASSWORD.");
    http.fetch.mockResolvedValue(response({}, 403));
    await pocketBaseFetch("https://pb.example.test/pb/api/x");
    expect(pocketBaseFailure(403, "{}")).toBe("HTTP 403. PocketBase refused the desktop sign-in (HTTP 400). Check ANTIMONKEY_PB_EMAIL and ANTIMONKEY_PB_PASSWORD.");
  });

  it("lists PocketBase's field errors", () => {
    core.invoke.mockResolvedValue("t");
    expect(pocketBaseFailure(400, JSON.stringify({ message: "Failed to create record.", data: { image: { message: "File too large." } } })))
      .toContain("Failed to create record. · image: File too large.");
  });

  it("appends new images and drops removed ones by name instead of replacing all", async () => {
    core.invoke.mockResolvedValue("t");
    const record = { id: "e1", collectionId: "c", event: "", date: "", notes: "", type: "news", image: ["a.jpg", "b.jpg"], created: "", updated: "" };
    http.fetch.mockResolvedValue(response(record));
    const upload = { blob: new Blob(["x"], { type: "image/jpeg" }), filename: "c.jpg" };
    expect(await updateTimelineEvent("e1", {}, { remove: ["a.jpg"], add: [upload] })).toMatchObject({ image: "a.jpg", images: ["a.jpg", "b.jpg"] });
    const form = http.fetch.mock.calls[0][1].body as FormData;
    expect(form.getAll("image-")).toEqual(["a.jpg"]);
    expect(form.getAll("image+")).toHaveLength(1);
    expect(form.getAll("image")).toEqual([]);
    await updateTimelineEvent("e1", {}, { remove: ["b.jpg"], add: [] });
    expect(JSON.parse(http.fetch.mock.calls[1][1].body)).toEqual({ "image-": ["b.jpg"] });
  });

  it("says why the calendar is empty when an anonymous read returns no events", async () => {
    core.invoke.mockResolvedValue(null);
    http.fetch.mockResolvedValue(response({ items: [], totalItems: 0, totalPages: 0 }));
    expect(await fetchTimeline()).toEqual([]);
    expect(toast.showAppToast).toHaveBeenCalledWith(
      "PocketBase returned no calendar events. The desktop is not signed in to PocketBase: add ANTIMONKEY_PB_EMAIL and ANTIMONKEY_PB_PASSWORD to .env",
      "error", 10000);
  });

  it("stays quiet when a signed-in read returns events", async () => {
    core.invoke.mockResolvedValue("t");
    http.fetch.mockResolvedValue(response({ items: [{ id: "e1", date: "2026-11-17 12:00:00.000Z" }], totalPages: 1 }));
    await fetchTimeline();
    expect(toast.showAppToast).not.toHaveBeenCalled();
  });
});
