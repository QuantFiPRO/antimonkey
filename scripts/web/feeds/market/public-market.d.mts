import type { Plugin } from "vite";
import type { PublicMarketData } from "../../../../src/shared/utils/market/sessions/prices/yahooMarket";
export function createPublicMarketService(options?: { fetchImpl?: typeof fetch; now?: () => number; responseTtlMs?: number }): { get(): Promise<PublicMarketData> };
export function publicMarketPlugin(): Plugin;
export function publicMarketMiddleware(service?: { get(): Promise<PublicMarketData> }):
  (req: { url?: string; method?: string }, res: { setHeader(name: string, value: string): void; statusCode: number; end(body: string): void }, next: () => void) => void;
