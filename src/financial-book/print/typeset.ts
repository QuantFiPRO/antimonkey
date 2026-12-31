import { PRINT_FONT_METRICS, type PrintFace } from "./fontMetrics";

/** Advance width in print units. Kerning is ignored, so lines are slightly conservative. */
export function measureText(value: string, size: number, face: PrintFace = "serif", letterSpacing = 0): number {
  const metrics = PRINT_FONT_METRICS[face];
  let width = 0, count = 0;
  for (const character of value) {
    width += metrics.widths[character.codePointAt(0)!] ?? metrics.fallback;
    count++;
  }
  return width * size / 1000 + letterSpacing * Math.max(0, count - 1);
}

export interface TypesetOptions {
  size: number;
  face?: PrintFace;
  /** Width of the first line when it carries an indent or a hanging marker. */
  firstWidth?: number;
  /** Balance the rag with a minimum-raggedness pass rather than greedy filling. */
  balanced?: boolean;
}

/**
 * Deterministic line breaking with measured advance widths. Words are never
 * dropped or hyphenated; an unbreakable word wider than the measure keeps its
 * own line. The balanced pass minimises squared slack (excluding the last line)
 * subject to never exceeding the measure, which produces an even book rag.
 */
export function breakLines(value: string, width: number, options: TypesetOptions): string[] {
  const words = value.split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const face = options.face ?? "serif";
  const space = measureText(" ", options.size, face);
  const widths = words.map((word) => measureText(word, options.size, face));
  const limit = (line: number) => line === 0 ? options.firstWidth ?? width : width;
  if (!options.balanced) {
    const lines: string[] = []; let line: string[] = []; let used = 0;
    for (let index = 0; index < words.length; index++) {
      const next = line.length ? used + space + widths[index] : widths[index];
      if (line.length && next > limit(lines.length)) { lines.push(line.join(" ")); line = [words[index]]; used = widths[index]; }
      else { line.push(words[index]); used = next; }
    }
    if (line.length) lines.push(line.join(" "));
    return lines;
  }
  // best[i] = minimum cost of setting words[i..] with words[i] starting a line.
  // The first-line width only applies at index 0; later lines share the measure.
  const count = words.length;
  const best = new Array<number>(count + 1).fill(Infinity), next = new Array<number>(count + 1).fill(count);
  best[count] = 0;
  for (let start = count - 1; start >= 0; start--) {
    let used = -space;
    const available = start === 0 ? limit(0) : width;
    for (let end = start; end < count; end++) {
      used += space + widths[end];
      if (used > available && end > start) break;
      const last = end === count - 1;
      const slack = Math.max(0, available - used);
      const cost = (last ? 0 : (slack / available) ** 2 * 1000) + best[end + 1];
      if (cost < best[start]) { best[start] = cost; next[start] = end + 1; }
    }
  }
  const lines: string[] = [];
  for (let start = 0; start < count; start = next[start]) lines.push(words.slice(start, next[start]).join(" "));
  return lines;
}

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
export const escapeXml = (value: string) => value.replace(/[&<>"']/g, (character) => ENTITIES[character]);

/** Fit a single label by shrinking it within a floor, never by truncating it. */
export function fitSize(value: string, width: number, size: number, minimum: number, face: PrintFace = "serif", letterSpacing = 0): number {
  let fitted = size;
  while (fitted > minimum && measureText(value, fitted, face, letterSpacing) > width) fitted -= 1;
  return fitted;
}
