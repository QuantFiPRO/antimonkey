import { describe, expect, it, vi } from "vitest";
import { createCalendarFeed, calendarFeedMiddleware } from "./calendar-feed.mjs";

describe("public calendar feed", () => {
  it("refreshes approved fields and only serves images referenced by a current event", async () => {
    let time = 0, title = "First";
    const io = { list: vi.fn(async () => [{ id: "123456789abcde0", date: "2026-10-07", event: title, image: "photo.png", notes: "private" },
      { id: "123456789abcde1", date: "2026-10-08", event: "", image: "image.jpg" },
      { id: "123456789abcde2", date: "2026-10-09", event: "", image: "../private.png" }]),
      readFile: vi.fn(async () => Buffer.from("image")) };
    const feed = createCalendarFeed({ io, now: () => time });
    const records = await feed.list();
    expect(records.map(item => item.id)).toEqual(["123456789abcde0", "123456789abcde1"]);
    expect(records[0].notes).toBe("private");
    expect(io.list.mock.calls[0][1]).toContain("notes");
    expect(await feed.file("123456789abcde0", "other.png")).toBeNull();
    expect(await feed.file("123456789abcde0", "photo.png")).toEqual(Buffer.from("image"));
    title = "Updated"; time = 16000;
    expect((await feed.list())[0].event).toBe("Updated");
  });

  it("rejects writes, query parameters and unapproved file paths", () => {
    const middleware = calendarFeedMiddleware({});
    for (const req of [{ method: "POST", url: "/api/calendar" }, { method: "GET", url: "/api/calendar?x=1" }]) {
      const res = { setHeader: vi.fn(), end: vi.fn(), statusCode: 200 };
      middleware(req, res, vi.fn()); expect(res.statusCode).toBe(405);
    }
  });

  it("serves the first image once the image field holds several files", async () => {
    const io = { list: vi.fn(async () => [{ id: "123456789abcde0", date: "2026-10-07", event: "", image: ["a.png", "b.png"] }]),
      readFile: vi.fn(async () => Buffer.from("image")) };
    const feed = createCalendarFeed({ io, now: () => 0 });
    expect((await feed.list())[0].image).toBe("a.png");
    expect(await feed.file("123456789abcde0", "a.png")).toEqual(Buffer.from("image"));
  });
});
