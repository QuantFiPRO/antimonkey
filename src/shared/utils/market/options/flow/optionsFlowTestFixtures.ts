import type { OptionPrint } from "../../../../../desktop/api/markets/options/optionsTape";

export function printOf(overrides: Partial<OptionPrint> = {}): OptionPrint {
  return {
    time: "2026-09-16T14:30:00.000Z",
    contract: "O:UAMY261030C00005000",
    expiration: "2026-10-30",
    right: "call",
    strike: 5,
    price: 1,
    size: 10,
    premium: 1_000,
    exchange: 1,
    conditions: null,
    bid: 0.95,
    ask: 1.05,
    bidSize: 20,
    askSize: 20,
    mid: 1,
    spread: 0.1,
    spreadPct: 0.1,
    quoteAgeMs: 200,
    quoteSource: "rest_nbbo",
    side: "at_ask",
    captureSource: "rest_recovery",
    iv: null,
    delta: null,
    gamma: null,
    openInterest: null,
    spot: null,
    ...overrides,
  };
}

export const GATE = 60_000;
