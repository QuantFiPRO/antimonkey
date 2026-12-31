import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const http = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@tauri-apps/plugin-http", () => ({ fetch: http.fetch }));
import { fetchTranscriptIndex, fetchTranscripts } from "./pocketbase";
import { pbFetch } from "./pocketbaseRecords";
import { setDesktopIntegrations } from "../integrations";

// These suites exercise the live PocketBase client, as with ANTIMONKEY_PB_URL set.
setDesktopIntegrations({ pocketBaseUrl: "https://pb.example.test/pb" });
const reply = (items: unknown[], totalPages = 1) => ({
  status: 200,
  arrayBuffer: async () => new TextEncoder().encode(JSON.stringify({ items, totalPages })).buffer,
});
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "debug").mockImplementation(() => {});
});
afterEach(() => { http.fetch.mockReset(); vi.restoreAllMocks(); vi.useRealTimers(); });
describe("complete transcript history", () => {
  it("reads all pages, including the oldest transcripts", async () => {
    http.fetch.mockResolvedValueOnce(reply([{ id: "recent" }], 2))
      .mockResolvedValueOnce(reply([{ id: "oldest" }], 2));
    expect((await fetchTranscripts()).map(record => record.id)).toEqual(["recent", "oldest"]);
    expect(http.fetch.mock.calls.map(([url]) => url.split("page=").at(-1))).toEqual(["1", "2"]);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("does not report a partial history when a later page fails", async () => {
    http.fetch.mockResolvedValueOnce(reply([{ id: "recent" }], 2))
      .mockResolvedValueOnce({ status: 503 })
      .mockResolvedValueOnce(reply([{ id: "recent" }], 2))
      .mockResolvedValueOnce({ status: 503 });
    await expect(fetchTranscripts()).rejects.toThrow("HTTP 503");
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["headers", "body"])("aborts stalled %s and recovers with one fresh request", async (stage) => {
    // A native call that ignores cancellation must still have a bounded wait.
    const stalled = new Promise(() => {});
    if (stage === "headers") http.fetch.mockReturnValueOnce(stalled);
    else http.fetch.mockResolvedValueOnce({ status: 200, arrayBuffer: () => stalled });
    http.fetch.mockResolvedValueOnce(reply([{ id: "recovered" }]));
    const pending = fetchTranscripts();
    await vi.advanceTimersByTimeAsync(15_000);
    expect((await pending).map(record => record.id)).toEqual(["recovered"]);
    expect(http.fetch).toHaveBeenCalledTimes(2);
    expect(http.fetch.mock.calls[0][1].signal.aborted).toBe(true);
    expect(http.fetch.mock.calls[1][1].signal.aborted).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("rejects after both attempts stall so the page can offer a retry", async () => {
    http.fetch.mockImplementation(() => new Promise(() => {}));
    const pending = fetchTranscripts();
    const rejected = expect(pending).rejects.toThrow("timed out");
    await vi.advanceTimersByTimeAsync(30_000);
    await rejected;
    expect(http.fetch).toHaveBeenCalledTimes(2);
    expect(http.fetch.mock.calls.every(([, options]) => options.signal.aborted)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("retries a failed body read without returning a partial response", async () => {
    http.fetch.mockResolvedValueOnce({ status: 200, arrayBuffer: async () => { throw new Error("Body interrupted"); } })
      .mockResolvedValueOnce(reply([{ id: "complete" }]));
    expect((await fetchTranscripts()).map(record => record.id)).toEqual(["complete"]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cancels a stalled request promptly without starting a retry", async () => {
    http.fetch.mockImplementation(() => new Promise(() => {}));
    const controller = new AbortController();
    const pending = fetchTranscripts(controller.signal);
    const rejected = expect(pending).rejects.toMatchObject({ name: "AbortError" });
    controller.abort();
    await rejected;
    expect(http.fetch).toHaveBeenCalledTimes(1);
    expect(http.fetch.mock.calls[0][1].signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps a rapid remount independent from the cancelled request", async () => {
    http.fetch.mockImplementationOnce(() => new Promise(() => {})).mockResolvedValueOnce(reply([{ id: "new" }]));
    const oldController = new AbortController();
    const oldRequest = fetchTranscripts(oldController.signal);
    const rejected = expect(oldRequest).rejects.toMatchObject({ name: "AbortError" });
    oldController.abort();
    const nextRequest = fetchTranscripts(new AbortController().signal);
    await rejected;
    expect((await nextRequest).map(record => record.id)).toEqual(["new"]);
    expect(http.fetch).toHaveBeenCalledTimes(2);
  });

  it("fetches metadata and calculates missing word counts without retaining bodies", async () => {
    http.fetch.mockResolvedValueOnce(reply([{ id: "a", type: "call", length: 0 }, { id: "b", type: "call", length: 10 }]))
      .mockResolvedValueOnce(reply([{ id: "a", type: "call", length: 0, transcript: "one two three" }]));
    const result = await fetchTranscriptIndex();
    expect(result.map(item => [item.id, item.length, item.transcript])).toEqual([["a", 3, ""], ["b", 10, ""]]);
    expect(new URL(http.fetch.mock.calls[0][0]).searchParams.get("fields")).not.toContain("transcript");
    expect(http.fetch).toHaveBeenCalledTimes(2);
  });

  it("loads a large metadata history across pages without fetching stored bodies", async () => {
    const records = Array.from({ length: 1000 }, (_, index) => ({ id: String(index), length: 10, type: "call" }));
    http.fetch.mockResolvedValueOnce(reply(records.slice(0, 500), 2)).mockResolvedValueOnce(reply(records.slice(500), 2));
    expect(await fetchTranscriptIndex()).toHaveLength(1000);
    expect(http.fetch).toHaveBeenCalledTimes(2);
  });

  it("closes a failed response before retrying", async () => {
    const cancel = vi.fn().mockResolvedValue(undefined);
    http.fetch.mockResolvedValueOnce({ status: 503, body: { cancel } }).mockResolvedValueOnce(reply([]));
    expect(await fetchTranscripts()).toEqual([]);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("does not impose a transcript deadline on other collections", async () => {
    let finish!: (value: unknown) => void;
    http.fetch.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const pending = pbFetch("uamy_projects", "perPage=50");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(vi.getTimerCount()).toBe(0);
    expect(http.fetch.mock.calls[0][1]).toEqual({ method: "GET" });
    finish({ status: 200, json: async () => ({ items: [{ id: "project" }] }) });
    expect(await pending).toEqual([{ id: "project" }]);
  });
});
