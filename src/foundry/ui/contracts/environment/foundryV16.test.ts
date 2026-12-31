import { start, end } from "./foundryV16TestFixtures";
import { describe,expect,it } from "vitest";
import { FOUNDRY_LEDGER,FOUNDRY_RANGE,FOUNDRY_SOURCES } from "../../../../shared/data/foundryLedger";
import { DAY_MS,crossedEvents,dateBounds,dateLabel,dayTime,effectiveTime,noticeTime,reconstruct } from "../../../operations/production/model";
import { ACTIVITY_PER_DAY,FOUNDRY_PACING,OPENING_SITE_SECOND,PACING_EPOCH,SITE_DAY_SECONDS,VISIT_ACTIVITY_SECONDS } from "../../../operations/production/capacity/pacing";
import { FoundryClock,NOTICE } from "../../../operations/playback/clock/playback";
import { playbackDateLabel } from "../../controls/FoundryDock";
import { activitySeconds } from "../../../operations/playback/activity";
import {
BLENDER_ACTORS,
LOT_SLOTS,
OPENING_DAY,
SITE_DAY,
VISIT,
blenderActivityAtSeconds,
blenderActorPose,
emptyBlenderPose,
siteDayQuiet,
type BlenderActorPose,
} from "../../../blender/activity/motion/blenderActivity";
import manifest from "../../../assets/thompson-falls-v13.manifest.json";

/** The V15/V15.1 lanes as approved (the owner: "the right-side Y near the feed bags is already approved"). */


const event = (id: string) => { const found = FOUNDRY_LEDGER.find(item => item.id === id); if (!found) throw new Error(id); return found; };



describe("V16 timeline: August 15, 2024 to September 30, 2028", () => {
  it("opens on the day China announced its antimony export controls and keeps the 2028 ending", () => {
    expect(FOUNDRY_RANGE).toMatchObject({ start: "2024-08-15", end: "2028-09-30", reported: "2026-09-30" });
    expect(event("china-controls-announced").when).toEqual({ kind: "day", date: "2024-08-15" });
    // The opening milestone is announced as history starts playing from the first day.
    const clock = new FoundryClock(start, end, FOUNDRY_LEDGER, (end - start) / (30.4375 * DAY_MS) * 20_000, FOUNDRY_PACING);
    clock.play();
    expect(clock.getSnapshot().toast?.id).toBe("china-controls-announced");
  });
  it("keeps every 2025-2028 date and measurement as V15 had them", () => {
    const kept: Record<string, unknown> = {
      "expansion-contracting": { kind: "month", month: "2025-04" }, "expansion-underway": { kind: "month", month: "2025-05" },
      "expansion-ceremony": { kind: "day", date: "2025-09-25" }, "stibnite-exploration": { kind: "day", date: "2025-10-07" },
      "radersburg-acquired": { kind: "day", date: "2026-01-16" }, "commissioning-start": { kind: "range", start: "2026-05-01", end: "2026-05-14" },
      "radersburg-wet": { kind: "day", date: "2026-07-07" }, "stibnite-haul": { kind: "day", date: "2026-08-25" }, "dla-q3-schedule": { kind: "day", date: "2026-09-30" },
    };
    for (const [id, when] of Object.entries(kept)) expect(event(id).when, id).toEqual(when);
    expect(reconstruct(dayTime("2026-01-01"), FOUNDRY_LEDGER).cash).toMatchObject({ value: 30494320, asOf: "2025-12-31" });
    expect(reconstruct(dayTime("2026-06-30"), FOUNDRY_LEDGER).cash).toMatchObject({ value: 41434379, asOf: "2026-06-30" });
  });
  it("orders the sourced 2024 milestones and keeps announcement, effect and statement apart", () => {
    const ids = ["china-controls-announced", "china-licensing-effective", "dod-concept-paper", "dod-visit", "dod-interest-disclosed", "china-us-restrictions", "evans-ceo"];
    const times = ids.map(id => noticeTime(event(id)));
    for (let i = 1; i < times.length; i++) expect(times[i], ids[i]).toBeGreaterThan(times[i - 1]);
    expect(event("china-controls-announced")).toMatchObject({ evidence: "official-announcement", sourceId: "mofcom33remarks" });
    expect(event("china-licensing-effective")).toMatchObject({ evidence: "official-announcement", sourceId: "mofcom33", when: { kind: "day", date: "2024-09-15" } });
    expect(event("china-us-restrictions")).toMatchObject({ evidence: "official-announcement", sourceId: "mofcom46", when: { kind: "day", date: "2024-12-03" } });
    for (const id of ["dod-concept-paper", "dod-visit", "dod-interest-disclosed"]) expect(event(id)).toMatchObject({ evidence: "management-statement", sourceId: "q3_2024call" });
    expect(event("dod-concept-paper").when).toEqual({ kind: "range", start: "2024-10-11", end: "2024-10-20", label: "Mid-October 2024" });
    expect(dateLabel(event("dod-concept-paper").when)).toBe("Mid-October 2024");
    // Official and filed sources only.
    for (const id of ["mofcom33remarks", "mofcom33", "mofcom46"]) expect(FOUNDRY_SOURCES[id as keyof typeof FOUNDRY_SOURCES].url).toMatch(/^https:\/\/www\.mofcom\.gov\.cn\//);
    for (const id of ["q3_2024call", "ceo2024", "fy2024"]) expect(FOUNDRY_SOURCES[id as keyof typeof FOUNDRY_SOURCES].url).toMatch(/^https:\/\/www\.sec\.gov\//);
  });
  it("describes China's 2024 controls as licensing, and the December rule by its own scope", () => {
    for (const id of ["china-controls-announced", "china-licensing-effective"]) {
      expect(event(id).detail, id).toMatch(/licen/i);
      expect(event(id).detail, id).not.toMatch(/\bban|prohibit|embargo|halt|all (worldwide )?exports/i);
    }
    expect(event("china-licensing-effective").detail).toMatch(/Licensed shipments can continue/);
    expect(event("china-us-restrictions").detail).toMatch(/U\.S\. military users/);
    expect(event("china-us-restrictions").detail).toMatch(/in principle/);
    expect(FOUNDRY_SOURCES.mofcom33.locator).toMatch(/not a blanket ban/);
  });
  it("dates the DoD visit only to the week before the November 12 call, announced as it opens, with no outcome", () => {
    const visit = event("dod-visit"), disclosed = event("dod-interest-disclosed");
    expect(visit.when).toEqual({ kind: "range", start: "2024-11-03", end: "2024-11-09" });
    expect(visit.notice).toBe("start");
    expect(noticeTime(visit)).toBe(dayTime("2024-11-03"));
    expect(effectiveTime(visit)).toBeLessThan(effectiveTime(disclosed));
    expect(disclosed.when).toEqual({ kind: "day", date: "2024-11-12" });
    expect(visit.effects).toEqual([]); expect(disclosed.effects).toEqual([]);
    expect(visit.detail).toMatch(/later reported a two-day visit by five government representatives from three DoD divisions/);
    for (const item of [visit, disclosed, event("dod-concept-paper")]) expect(item.detail, item.id).not.toMatch(/contract|agreement|award|secret|classified|\bCIA\b|negotiat/i);
    expect(disclosed.detail).toMatch(/nothing is definitive yet/);
    // The notice is crossed at the window's start; the dock names the week, never a day, while it plays.
    expect(crossedEvents(dayTime("2024-11-02"), dayTime("2024-11-03"), FOUNDRY_LEDGER).map(item => item.id)).toContain("dod-visit");
    for (const day of ["2024-11-03", "2024-11-05", "2024-11-08"]) expect(playbackDateLabel(dayTime(day) + 3_600_000)).toBe("Nov 3–9, 2024");
    expect(playbackDateLabel(dayTime("2024-11-12"))).toBe("Nov 12, 2024");
  });
  it("makes Gary Evans CEO on December 9, 2024 (co-CEO since March 2024), never earlier", () => {
    const ceo = event("evans-ceo");
    expect(ceo).toMatchObject({ when: { kind: "day", date: "2024-12-09" }, evidence: "filing", sourceId: "ceo2024" });
    expect(ceo.detail).toMatch(/Co-CEO since March 2024/);
    for (const item of FOUNDRY_LEDGER.filter(other => other.id !== "evans-ceo" && effectiveTime(other) < effectiveTime(ceo))) expect(item.detail, item.id).not.toMatch(/becomes (Chief Executive|CEO)/);
  });
  it("starts 2024 from a defensible baseline: the legacy smelter on purchased ore, nothing the record dates later", () => {
    for (const day of ["2024-08-15", "2024-11-05", "2025-03-31"]) {
      const state = reconstruct(dayTime(day), FOUNDRY_LEDGER);
      expect(state.facilities.legacy.status, day).toBe("operating"); expect(state.routes.purchased, day).toBe("processing");
      expect(state.facilities["stibnite-hill"].status, day).toBe("unknown"); expect(state.facilities.radersburg.status, day).toBe("unknown");
      expect(state.facilities.expansion.status, day).toBe("unknown"); expect(state.facilities.expansion.installedFurnaces, day).toBeNull();
      expect(state.deliveries, day).toEqual({}); expect(state.revenue.company, day).toBeNull();
    }
    expect(event("opening-2024").detail).toMatch(/only operating, permitted antimony smelter in the U\.S\./);
    expect(reconstruct(dayTime("2026-01-15"), FOUNDRY_LEDGER).facilities.radersburg.status).toBe("unknown");
    expect(reconstruct(dayTime("2026-01-16"), FOUNDRY_LEDGER).facilities.radersburg.status).toBe("acquired");
  });
});

describe("V16 pacing", () => {
  it("only paces history before April 2025, so 2025-2028 activity time is exactly V15's", () => {
    for (const segment of FOUNDRY_PACING.segments) expect(segment.to).toBeLessThanOrEqual(PACING_EPOCH);
    for (const day of ["2025-04-01", "2025-09-25", "2026-05-14", "2027-07-01", "2028-09-30"]) {
      const at = dayTime(day);
      expect(activitySeconds(at), day).toBeCloseTo((at - PACING_EPOCH) / DAY_MS * 20 / 30.4375, 9);
    }
    // Monotonic and exactly invertible across the paced stretch.
    let previous = -Infinity;
    for (let at = start; at < PACING_EPOCH + 30 * DAY_MS; at += 0.5 * DAY_MS) {
      const seconds = activitySeconds(at);
      expect(seconds).toBeGreaterThan(previous); previous = seconds;
      expect(Math.abs(blenderActivityAtSeconds(seconds) - at)).toBeLessThan(5);
    }
  });
  it("speeds the quiet stretches modestly and slows the visit week so the visit fits it", () => {
    const quiet = FOUNDRY_PACING.segments.filter(segment => !segment.eventId), visit = FOUNDRY_PACING.segments.find(segment => segment.eventId === "dod-visit")!;
    for (const segment of quiet) { expect(segment.rate).toBeGreaterThanOrEqual(1.25); expect(segment.rate).toBeLessThanOrEqual(1.8); }
    expect([visit.from, visit.to]).toEqual(dateBounds(event("dod-visit").when));
    expect((visit.to - visit.from) / DAY_MS * ACTIVITY_PER_DAY / visit.rate).toBeCloseTo(VISIT_ACTIVITY_SECONDS, 6);
    expect(VISIT.end - VISIT.from).toBeLessThanOrEqual(VISIT_ACTIVITY_SECONDS - 1);
  });
  it("opens on a chosen site-day second, deterministically", () => {
    const seconds = activitySeconds(start);
    expect(SITE_DAY_SECONDS).toBe(SITE_DAY);
    expect(((seconds % SITE_DAY) + SITE_DAY) % SITE_DAY).toBeCloseTo(OPENING_SITE_SECOND, 6);
    expect(Math.floor(seconds / SITE_DAY)).toBe(OPENING_DAY);
    expect(siteDayQuiet(OPENING_DAY)).toBe(false);
  });
  it("multiplies the reader's speed, never replaces it, and leaves seeking untouched", () => {
    const visit = FOUNDRY_PACING.segments.find(segment => segment.eventId === "dod-visit")!;
    const clock = new FoundryClock(start, end, FOUNDRY_LEDGER, (end - start) / (30.4375 * DAY_MS) * 20_000, FOUNDRY_PACING);
    clock.setSpeed(4); clock.seek(visit.from + DAY_MS); clock.play();
    const before = clock.at; clock.step(1000);
    // At 4x inside the visit week: four times the slowed pace, and the speed stays 4.
    expect(clock.getSnapshot().speed).toBe(4);
    expect(clock.at - before).toBeCloseTo(4 * visit.rate * 30.4375 * DAY_MS / 20, -2);
    clock.seek(dayTime("2025-06-01")); expect(clock.at).toBe(dayTime("2025-06-01"));
    // Outside every segment the pace is V15's.
    clock.play(); const outside = clock.at; clock.step(1000);
    expect(clock.at - outside).toBeCloseTo(4 * 30.4375 * DAY_MS / 20, -2);
  });
  it("keeps the DoD visit's notice up while its slowed week plays", () => {
    const clock = new FoundryClock(start, end, FOUNDRY_LEDGER, (end - start) / (30.4375 * DAY_MS) * 20_000, FOUNDRY_PACING);
    clock.seek(dayTime("2024-11-02")); clock.play();
    let shownMs = 0;
    for (let frame = 0; frame < 4000 && clock.at < dayTime("2024-11-09"); frame++) { clock.step(16); if (clock.getSnapshot().toast?.id === "dod-visit") shownMs += 16; }
    expect(shownMs).toBeGreaterThan(NOTICE.maxMs * 2);
    expect(shownMs).toBeLessThanOrEqual(NOTICE.featuredMaxMs + 32);
  });
});

describe("V16 DoD visit vignette", () => {
  const visitors = BLENDER_ACTORS.filter(actor => actor.role === "visit");
  it("draws two dark vehicles, five visitors and a site host, only inside the documented week", () => {
    expect(visitors.filter(actor => actor.rig === "suv")).toHaveLength(2);
    expect(visitors.filter(actor => actor.id.includes("guest"))).toHaveLength(5);
    expect(visitors.filter(actor => actor.id.includes("host"))).toHaveLength(1);
    const [from, to] = dateBounds(event("dod-visit").when);
    let seen = 0;
    for (let seconds = activitySeconds(start); seconds < activitySeconds(dayTime("2025-06-01")); seconds += .25) {
      const at = blenderActivityAtSeconds(seconds);
      for (const actor of visitors) if (blenderActorPose(actor, at, false, false, emptyBlenderPose()).visible) {
        seen++;
        expect(at, actor.id).toBeGreaterThanOrEqual(from); expect(at, actor.id).toBeLessThan(to);
      }
    }
    expect(seen).toBeGreaterThan(500);
    // Never in reduced motion or a forecast frame.
    const mid = blenderActivityAtSeconds((VISIT.from + VISIT.end) / 2);
    for (const actor of visitors) {
      expect(blenderActorPose(actor, mid, true, false, emptyBlenderPose()).visible).toBe(false);
      expect(blenderActorPose(actor, mid, false, true, emptyBlenderPose()).visible).toBe(false);
    }
  });
  it("reads unmistakably: large black SUVs and visitors in dark suits, white shirts and ties, bare-headed", () => {
    // V17 (owner, 2026-10-14) reverses V16's understated muted jackets and visitor hard hats.
    const luminance = (hex: string) => { const n = parseInt(hex.slice(1), 16); return (.2126 * (n >> 16) + .7152 * ((n >> 8) & 255) + .0722 * (n & 255)) / 255; };
    for (const car of visitors.filter(actor => actor.rig === "suv")) expect(luminance(car.paint!)).toBeLessThan(.08);
    const guests = visitors.filter(actor => actor.id.includes("guest"));
    for (const guest of guests) {
      const outfit = guest.outfit!;
      expect(luminance(outfit.jacket)).toBeLessThan(.16); expect(luminance(outfit.trousers)).toBeLessThan(.16);
      expect(luminance(outfit.shirt!)).toBeGreaterThan(.85);
      // The hard hat's mesh becomes hair (dark), and the suit dressing adds a tie.
      expect(luminance(outfit.hat!)).toBeLessThan(.2); expect(outfit.tie).toBeDefined();
    }
    // The site host keeps the site's PPE.
    expect(visitors.find(actor => actor.id.includes("host"))!.outfit).toBeUndefined();
  });
  it("arrives by the east entrance, parks in the staff bays, meets the host at door 0 and leaves the way it came", () => {
    const cars = visitors.filter(actor => actor.rig === "suv");
    for (const car of cars) {
      let first: BlenderActorPose | null = null, last: BlenderActorPose | null = null;
      const stops = new Map<string, { pose: BlenderActorPose; samples: number }>();
      for (let seconds = VISIT.from; seconds <= VISIT.end + 1; seconds += .1) {
        const p = blenderActorPose(car, blenderActivityAtSeconds(seconds), false, false, emptyBlenderPose());
        if (!p.visible) continue;
        first ??= { ...p }; last = { ...p };
        if (!p.traveling) { const key = `${p.x.toFixed(1)},${p.z.toFixed(1)}`, stop = stops.get(key) ?? { pose: { ...p }, samples: 0 }; stop.samples++; stops.set(key, stop); }
      }
      // The long stop (the visit) is in a staff bay.
      const parked = [...stops.values()].sort((a, b) => b.samples - a.samples)[0].pose;
      const road = (manifest.roads as { name: string; points: number[][] }[]).find(item => item.name === "Front_Approach")!, gate = road.points[0];
      expect(Math.hypot(first!.x - gate[0], first!.z - gate[2]), car.id).toBeLessThan(1);
      expect(Math.hypot(last!.x - gate[0], last!.z - gate[2]), car.id).toBeLessThan(1.5);
      expect(LOT_SLOTS.some(([x, z]) => Math.hypot(parked.x - x, parked.z - z) < .1), car.id).toBe(true);
    }
    // Every visitor appears and disappears at a car door or at door 0, never mid-yard.
    for (const guest of visitors.filter(actor => actor.rig === "worker")) {
      let was = false, last = emptyBlenderPose();
      for (let seconds = VISIT.from; seconds <= VISIT.end + 1; seconds += .1) {
        const p = blenderActorPose(guest, blenderActivityAtSeconds(seconds), false, false, emptyBlenderPose());
        if (p.visible !== was) {
          const at = p.visible ? p : last, door = Math.hypot(at.x - 34.3, at.z + 54.1) < .8;
          const car = LOT_SLOTS.some(([x, z]) => Math.abs(at.x - x) < 1.5 && Math.abs(at.z - z) < 1.8);
          expect(door || car, `${guest.id} pops at (${at.x.toFixed(1)},${at.z.toFixed(1)})`).toBe(true);
        }
        was = p.visible; last = { ...p };
      }
    }
  });
});
