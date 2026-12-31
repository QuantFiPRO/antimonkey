import { afterEach, describe, expect, it, vi } from "vitest";
const http = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@tauri-apps/plugin-http", () => ({ fetch: http.fetch }));
import { fetchLeadershipCompensation } from "./pocketbase";
import { setDesktopIntegrations } from "../integrations";

// These suites exercise the live PocketBase client, as with ANTIMONKEY_PB_URL set.
setDesktopIntegrations({ pocketBaseUrl: "https://pb.example.test/pb" });
afterEach(() => { http.fetch.mockReset(); vi.restoreAllMocks(); });

describe("leadership compensation reader", () => {
  it("reads only UAMY compensation fields and preserves each person's older coverage across pages", async () => {
    http.fetch.mockResolvedValueOnce({ status: 200, json: async () => ({ items: [{ id: "newer" }], totalPages: 2 }) })
      .mockResolvedValueOnce({ status: 200, json: async () => ({ items: [{ id: "older" }], totalPages: 2 }) });
    expect((await fetchLeadershipCompensation()).map(row => row.id)).toEqual(["newer", "older"]);
    const url = new URL(http.fetch.mock.calls[0][0]);
    expect(url.pathname).toContain("/executive_comp/records");
    expect(url.searchParams.get("filter")).toBe('symbol = "UAMY"');
    expect(url.searchParams.get("fields")).toContain("source_url");
    expect(http.fetch.mock.calls.every(([, options]) => options.method === "GET")).toBe(true);
  });
  it("does not treat a failed read as zero compensation", async () => {
    http.fetch.mockResolvedValueOnce({ status: 503 });
    await expect(fetchLeadershipCompensation()).rejects.toThrow("HTTP 503");
  });
});
