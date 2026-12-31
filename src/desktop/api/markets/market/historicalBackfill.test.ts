import { describe, expect, it } from "vitest";
import backfillFile from "../../../data/uamyHistoricalBackfill.json";
import sharesFile from "../../../data/uamySharesHistory.json";
import filingCounts from "../../../../../scripts/research/market/historical-caps/evidence/uamy-filing-share-counts.json";
import xbrl from "../../../../../scripts/research/market/historical-caps/evidence/uamy-sec-xbrl-shares.json";
import tradeChecks from "../../../../../scripts/research/market/historical-caps/evidence/uamy-no-trade-verification.json";
import { sharesInForce, validateHistoricalBackfill } from "../../../../shared/utils/market/historical/series/historicalMarketCap";

const backfill = validateHistoricalBackfill(backfillFile, "UAMY");
const caps = backfill?.caps ?? [];
const observations = sharesFile.observations;
const byDate = new Map(caps.map(row => [row[0], row]));

describe("persisted UAMY Historical backfill", () => {
  it("is well formed and covers every stored session from the first in 2000", () => {
    expect(backfill).not.toBeNull();
    expect(caps[0][0]).toBe("2000-02-24");
    expect(caps.at(-1)?.[0]).toBe(backfillFile.through);
    expect(caps).toHaveLength(backfillFile.inputs.sessions);
    caps.forEach((row, index) => { if (index > 0) expect(row[0] > caps[index - 1][0]).toBe(true); });
  });

  it("has a cap and a daily change for every displayed session, derived exactly from close and shares", () => {
    const counts = sharesInForce(caps.map(row => row[0]), observations, backfillFile.inputs.splits);
    caps.forEach(([date, close, shares, sharesDate, cap, change], index) => {
      expect(counts[index], date).toEqual({ shares, date: sharesDate });
      expect(cap, date).toBe(Math.round(shares * close));
      expect(change, date).toBe(index === 0 ? null : cap - caps[index - 1][4]);
    });
  });

  it("matches SEC counts at known dates, net of treasury stock and across the 2021 offerings", () => {
    const shares = (date: string) => byDate.get(date)?.[2];
    expect(shares("2000-02-24")).toBe(16_900_252); // FY1999 10-KSB balance sheet
    expect(shares("2010-12-31")).toBe(56_307_382); // FY2010 10-K balance sheet, also XBRL
    expect(shares("2021-02-03")).toBe(91_810_100); // 15.3M-share offering close
    expect(shares("2021-02-16")).toBe(102_800_100); // 10.99M-share offering close
    expect(shares("2025-12-31")).toBe(139_892_631); // 140,042,270 issued less 149,639 treasury
    expect(byDate.get("2025-12-31")?.[4]).toBe(Math.round(139_892_631 * 5.02));
  });

  it("builds the share history only from SEC evidence, with a reason for every rejected count", () => {
    const accessions = new Set([
      ...filingCounts.filings.map(filing => filing.accession),
      ...filingCounts.offerings.map(offering => offering.accession),
      ...Object.values(xbrl.facts).flat().map(fact => String(fact[2])),
    ]);
    expect(observations[0]).toMatchObject({ date: "1999-12-31", kind: "period-end" });
    observations.forEach((row, index) => {
      expect(accessions.has(row.accession), row.date).toBe(true);
      if (index > 0) expect(row.date > observations[index - 1].date).toBe(true);
    });
    expect(sharesFile.rejected.every(row => row.reason.length > 20 && accessions.has(row.accession))).toBe(true);
  });

  it("recovers only sourced ranges and lists every no-trade session", () => {
    const audit = backfillFile.rangeAudit;
    expect(backfill?.ohlcRepairs.every(repair => byDate.has(repair.date) && repair.high >= repair.low)).toBe(true);
    expect(audit.roundingRepairs + audit.tradedSessionsRestored.length).toBe(backfill?.ohlcRepairs.length);
    expect(audit.unverifiedFlatSessions).toEqual([]);
    expect(audit.unverifiedNoTradeSessions).toEqual([]);
    expect(new Set(audit.noTradeSessions).size).toBe(audit.noTradeSessions.length);
    expect(audit.noTradeSessions.every(date => byDate.has(date))).toBe(true);
  });

  it("checks every zero-volume session against independent evidence before calling it a no-trade day", () => {
    const checks = new Map(tradeChecks.sessions.map(row => [row.date, row]));
    const audit = backfillFile.rangeAudit;
    expect(audit.noTradeSessions.length + audit.tradedSessionsRestored.length + audit.tradedWithoutRange.length).toBe(checks.size);
    for (const date of audit.noTradeSessions) {
      const check = checks.get(date);
      expect(check?.cnbcFt, date).toBe("no bar");
      expect(typeof (check as { finra?: unknown } | undefined)?.finra === "object", date).toBe(false);
    }
    expect(backfill?.ohlcRepairs.find(repair => repair.date === "2005-03-04")).toEqual({ date: "2005-03-04", high: 0.71, low: 0.65, close: 0.7, volume: 44000 });
    expect(backfill?.rangeNotes.map(note => note.date)).toEqual(["2015-11-27"]);
  });
});
