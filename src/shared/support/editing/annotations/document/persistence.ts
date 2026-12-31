import { DEFAULT_STYLE, emptyDocument, type Drawing, type DrawingDocument, type DrawingStyle, type Primitive } from "../geometry/types";

const KINDS: Primitive[] = ["text", "line", "rectangle", "ellipse", "spotlight", "curve", "horizontal"];
export const storageKey = (symbol: string) => `antimonkey:annotations:v1:${symbol.trim().toUpperCase()}:price`;
const color = (value: unknown, fallback: string) => {
  if (typeof value !== "string") return fallback;
  const candidate = value.trim();
  if (/^#[\da-f]{3,4}$/i.test(candidate) || /^#[\da-f]{6}([\da-f]{2})?$/i.test(candidate)) return candidate;
  const match = candidate.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(0(?:\.\d+)?|1(?:\.0+)?|\.\d+))?\s*\)$/i);
  if (!match) return fallback;
  const channels = match.slice(1, 4).map(Number), alpha = match[4] == null ? 1 : Number(match[4]);
  if (channels.some(channel => channel > 255) || alpha < 0 || alpha > 1) return fallback;
  return `rgba(${channels[0]}, ${channels[1]}, ${channels[2]}, ${alpha})`;
};
const number = (value: unknown, fallback: number, min: number, max: number) => typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
export function sanitizeStyle(raw: Partial<DrawingStyle> = {}): DrawingStyle {
  const d = DEFAULT_STYLE;
  return {
    color: color(raw.color, d.color), fill: color(raw.fill, d.fill), textColor: color(raw.textColor, d.textColor),
    width: number(raw.width, d.width, 0, 12), opacity: number(raw.opacity, d.opacity, 0, 1), fillOpacity: number(raw.fillOpacity, d.fillOpacity, 0, 1),
    fontSize: number(raw.fontSize, d.fontSize, 8, 72), padding: number(raw.padding, d.padding, 0, 32), radius: number(raw.radius, d.radius, 0, 32),
    bold: raw.bold === true, align: raw.align === "center" || raw.align === "right" ? raw.align : "left",
    dash: raw.dash === "dashed" || raw.dash === "dotted" ? raw.dash : "solid",
    arrows: raw.arrows === "start" || raw.arrows === "end" || raw.arrows === "both" ? raw.arrows : "none",
  };
}
export function parseDocument(raw: string): DrawingDocument | null {
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.version !== 1 || !Array.isArray(parsed.objects)) return null;
    const ids = new Set<string>();
    const objects: Drawing[] = [];
    for (const o of parsed.objects.slice(0, 2000)) {
      if (!o || !KINDS.includes(o.kind) || typeof o.id !== "string" || ids.has(o.id) || !Array.isArray(o.points)) continue;
      const count = o.kind === "text" || o.kind === "horizontal" ? 1 : o.kind === "curve" ? 3 : 2;
      if (o.points.length !== count || !o.points.every((p: { time: number; price: number }) => p && Number.isFinite(p.time) && Math.abs(p.time) < 8.64e15 && Number.isFinite(p.price) && Math.abs(p.price) < 1e12)) continue;
      ids.add(o.id);
      objects.push({ id: o.id, kind: o.kind, points: o.points.map((p: { time: number; price: number }) => ({ time: p.time, price: p.price })),
        text: typeof o.text === "string" ? o.text.slice(0, 4000) : "", style: sanitizeStyle(o.style ?? {}), locked: o.locked === true });
    }
    return { version: 1, objects, spotlight: { color: color(parsed.spotlight?.color, "#020617"), opacity: number(parsed.spotlight?.opacity, 0.65, 0, 0.95) } };
  } catch { return null; }
}
export interface StorageLike { getItem(key: string): string | null; setItem(key: string, value: string): void }
export function loadDocument(symbol: string, storage?: StorageLike): { document: DrawingDocument; error: string | null } {
  try {
    const raw = (storage ?? localStorage).getItem(storageKey(symbol));
    if (!raw) return { document: emptyDocument(), error: null };
    const document = parseDocument(raw);
    return { document: document ?? emptyDocument(), error: document ? null : "Saved drawings could not be read. Changes will not overwrite that copy." };
  } catch { return { document: emptyDocument(), error: "Local drawing storage is unavailable. Keep this window open to retain this session." }; }
}
