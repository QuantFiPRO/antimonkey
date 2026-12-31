import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTimelineEvent, updateTimelineEvent } from "./pocketbase";
import { normalizeTimelineRecord } from "./pocketbaseTimeline";
import type { TimelineDraft, TimelineRecord } from "../../../shared/support/model/types";

const http = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@tauri-apps/plugin-http", () => ({ fetch: http.fetch }));
import { setDesktopIntegrations } from "../integrations";

// These suites exercise the live PocketBase client, as with ANTIMONKEY_PB_URL set.
setDesktopIntegrations({ pocketBaseUrl: "https://pb.example.test/pb" });

const draft: TimelineDraft = { event: "NYSE visit", date: "2026-10-01 12:00:00.000Z", notes: "Short note", type: "news" };
const saved: TimelineRecord = { ...draft, id: "e1", collectionId: "c1", image: "", created: "", updated: "" };
const response = (body: unknown, status = 200) => ({ status, json: async () => body, text: async () => "" });
const supported = () => response({ items: [{ id: "e1", details: "" }] });

beforeEach(() => {
  http.fetch.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("timeline additional-information writes", () => {
  it("keeps legacy event saves working without a new field or schema API call", async () => {
    http.fetch.mockResolvedValue(response(saved));
    expect(await createTimelineEvent(draft)).toEqual({ ...saved, images: [] });
    expect(http.fetch).toHaveBeenCalledOnce();
    const [url, options] = http.fetch.mock.calls[0];
    expect(url).toMatch(/uamy_timeline\/records$/);
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual(draft);
  });

  it.each(["create", "update"])("refuses a details %s before any write when the field is absent", async (action) => {
    http.fetch.mockResolvedValue(response({ items: [{ id: "e1" }] }));
    const withDetails = { ...draft, details: "NYSE source caption" };
    const result = action === "create" ? await createTimelineEvent(withDetails) : await updateTimelineEvent("e1", withDetails);
    expect(result).toBeNull();
    expect(http.fetch).toHaveBeenCalledOnce();
    expect(http.fetch.mock.calls[0][0]).toMatch(/records\?perPage=1&fields=id,details$/);
    expect(http.fetch.mock.calls[0][1].method).toBe("GET");
  });

  it.each(["create", "update"])("saves details with the original title and short notes through JSON on %s", async (action) => {
    const withDetails = { ...draft, details: "Longer caption\nSource: https://www.facebook.com/NYSE" };
    http.fetch.mockResolvedValueOnce(supported()).mockResolvedValueOnce(response({ ...saved, details: withDetails.details }));
    const result = action === "create" ? await createTimelineEvent(withDetails) : await updateTimelineEvent("e1", withDetails);
    expect(result).toMatchObject({ details: withDetails.details });
    expect(http.fetch.mock.calls[1][1].method).toBe(action === "create" ? "POST" : "PATCH");
    expect(JSON.parse(http.fetch.mock.calls[1][1].body)).toEqual(withDetails);
  });

  it("includes details in an image upload without changing multipart headers", async () => {
    const details = "Image caption and source";
    http.fetch.mockResolvedValueOnce(supported()).mockResolvedValueOnce(response({ ...saved, image: "visit.png", details }));
    const rec = await updateTimelineEvent("e1", { ...draft, details }, { blob: new Blob(["image"], { type: "image/png" }), filename: "visit.png" });
    expect(rec?.details).toBe(details);
    const options = http.fetch.mock.calls[1][1];
    expect(options.method).toBe("PATCH");
    expect(options.body).toBeInstanceOf(FormData);
    expect(options.body.get("details")).toBe(details);
    expect(options.body.get("notes")).toBe(draft.notes);
    expect(options.body.get("image").name).toBe("visit.png");
    expect(options.headers).toBeUndefined();
  });

  it.each(["create", "update"])("confirms multiline details after a real multipart %s normalizes line endings", async (action) => {
    const details = "Last week, USAC joined the conversation.\n\nMining and energy leaders shared their plans.\nSource: https://example.com";
    const image = { blob: new Blob(["image"], { type: "image/png" }), filename: "visit.png" };
    let transmitted = "";
    http.fetch.mockResolvedValueOnce(supported()).mockImplementationOnce(async (url, options) => {
      // plugin-http serializes FormData with a real Request before forwarding
      // its bytes to PocketBase. Inspect those bytes, rather than FormData.get().
      const body = await new Request(url, options).text();
      transmitted = /name="details"\r\n\r\n([\s\S]*?)\r\n--/.exec(body)![1];
      return response({ ...saved, image: "visit.png", details: transmitted });
    });
    const withDetails = { ...draft, details };
    const result = action === "create"
      ? await createTimelineEvent(withDetails, image)
      : await updateTimelineEvent("e1", withDetails, image);
    expect(transmitted).toBe(details.replace(/\n/g, "\r\n"));
    expect(result).toMatchObject({ image: "visit.png", details: transmitted });
    expect(http.fetch).toHaveBeenCalledTimes(2);
  });

  it("still rejects changed text when an image upload also normalizes line endings", async () => {
    http.fetch.mockResolvedValueOnce(supported()).mockResolvedValueOnce(response({ ...saved, details: "First line\r\nChanged line" }));
    expect(await createTimelineEvent({ ...draft, details: "First line\nSecond line" }, {
      blob: new Blob(["image"], { type: "image/png" }), filename: "visit.png",
    })).toBeNull();
  });

  it("can clear details without clearing the existing image", async () => {
    http.fetch.mockResolvedValueOnce(supported()).mockResolvedValueOnce(response({ ...saved, image: "visit.png", details: "" }));
    expect(await updateTimelineEvent("e1", { details: "" })).toMatchObject({ image: "visit.png", details: "" });
    expect(JSON.parse(http.fetch.mock.calls[1][1].body)).toEqual({ details: "" });
  });

  it.each(["create", "update"])("reports failure if a successful %s response did not retain the additional text", async (action) => {
    http.fetch.mockResolvedValueOnce(supported()).mockResolvedValueOnce(response(saved));
    const withDetails = { ...draft, details: "Keep this caption in the editor" };
    const result = action === "create" ? await createTimelineEvent(withDetails) : await updateTimelineEvent("e1", withDetails);
    expect(result).toBeNull();
    expect(http.fetch).toHaveBeenCalledTimes(2);
  });

  it("does not write when the capability probe fails", async () => {
    http.fetch.mockResolvedValue(response({}, 503));
    expect(await updateTimelineEvent("e1", { details: "Caption" })).toBeNull();
    expect(http.fetch).toHaveBeenCalledOnce();
  });
});

describe("timeline image field shapes", () => {
  it("reads one file name or a list as the first image plus all images", () => {
    expect(normalizeTimelineRecord({ ...saved, image: "a.png" })).toMatchObject({ image: "a.png", images: ["a.png"] });
    expect(normalizeTimelineRecord({ ...saved, image: ["a.png", "b.png"] as unknown as string })).toMatchObject({ image: "a.png", images: ["a.png", "b.png"] });
    expect(normalizeTimelineRecord({ ...saved, image: [] as unknown as string })).toMatchObject({ image: "", images: [] });
  });
});
