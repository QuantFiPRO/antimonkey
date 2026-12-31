import { describe, expect, it } from "vitest";

/**
 * No coloured left edge, anywhere (owner rule, 2026-10-09: "no left bordered
 * colored anything EVER"). A left border or an inset left box-shadow may be a
 * neutral hairline — a column rule, a quote mark, a scrollbar gutter — but
 * never an accent stripe: no red, amber, green or any other tinted bar down
 * the side of a toast, readout, row or quote.
 */

const STYLESHEETS = import.meta.glob<string>("../../../../**/*.css", { query: "?raw", import: "default", eager: true });

const rel = (path: string) => path.replace(/^\.\.\//, "");

interface Declaration { file: string; selector: string; property: string; value: string }

/** Every declaration in a stylesheet with the selector it sits under (comments stripped). */
function declarations(file: string, css: string): Declaration[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const found: Declaration[] = [];
  const stack: string[] = [];
  let buffer = "";
  const flush = () => {
    const match = /^\s*([-a-z]+)\s*:\s*([\s\S]+?)\s*$/i.exec(buffer);
    if (match) found.push({ file, selector: stack[stack.length - 1] ?? "", property: match[1].toLowerCase(), value: match[2].replace(/\s*!important$/i, "").trim() });
    buffer = "";
  };
  for (const char of text) {
    if (char === "{") { stack.push(buffer.trim().replace(/\s+/g, " ")); buffer = ""; }
    else if (char === "}") { flush(); stack.pop(); }
    else if (char === ";") flush();
    else buffer += char;
  }
  return found;
}

/** Neutral: a line token, transparent, white/black at any alpha, or a grey. Anything else is a colour. */
function isNeutral(colour: string): boolean {
  const c = colour.trim().toLowerCase();
  if (/^var\(--(f-)?line[-a-z]*\)$/.test(c) || c === "transparent" || c === "currentcolor") return true;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(c);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].split("").map((d) => d + d).join("") : hex[1];
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    return Math.max(r, g, b) - Math.min(r, g, b) <= 12;
  }
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(c);
  if (rgb) {
    const [r, g, b] = rgb.slice(1, 4).map(Number);
    const alpha = rgb[4] === undefined ? 1 : Number(rgb[4]);
    return Math.max(r, g, b) - Math.min(r, g, b) <= 12 || alpha <= 0.2;
  }
  return false;
}

/** The colour named in a border shorthand / border-left-color value, if any. */
function borderColour(value: string): string | null {
  const parts = value.match(/var\([^)]*\)|rgba?\([^)]*\)|[^\s]+/gi) ?? [];
  const notColour = /^(none|hidden|solid|dashed|dotted|double|groove|ridge|inset|outset|thin|medium|thick|[\d.]+(px|r?em|%)?)$/i;
  return parts.find((part) => !notColour.test(part)) ?? null;
}

/** Colours of every inset shadow that is offset to the right — i.e. drawn as a left edge. */
function leftInsetShadowColours(value: string): string[] {
  return value.split(/,(?![^(]*\))/).flatMap((shadow) => {
    const s = shadow.trim();
    if (!/^inset\b/i.test(s)) return [];
    const offset = /^inset\s+([\d.]+)px\s+0(?:px)?\s+0(?:px)?\b/i.exec(s);
    if (!offset || Number(offset[1]) === 0) return [];
    const colour = /(var\([^)]*\)|rgba?\([^)]*\)|#[0-9a-f]{3,6}\b)\s*$/i.exec(s);
    return colour ? [colour[1]] : [];
  });
}

const all = Object.entries(STYLESHEETS).flatMap(([path, css]) => declarations(rel(path), css));

describe("no coloured left edges", () => {
  it("draws every left border in a neutral line colour", () => {
    const coloured = all
      .filter((d) => /^border-(left|inline-start)(-color)?$/.test(d.property))
      .filter((d) => !/^(0|none)\b/.test(d.value))
      .filter((d) => { const colour = borderColour(d.value); return colour !== null && !isNeutral(colour); });
    expect(coloured).toEqual([]);
  });

  it("never fakes one with an inset box-shadow", () => {
    const coloured = all
      .filter((d) => d.property === "box-shadow")
      .filter((d) => leftInsetShadowColours(d.value).some((colour) => !isNeutral(colour)));
    expect(coloured).toEqual([]);
  });

  it("knows a coloured edge when it sees one", () => {
    expect(isNeutral("var(--accent-red)")).toBe(false);
    expect(isNeutral("var(--f-accent)")).toBe(false);
    expect(isNeutral("rgba(224, 75, 58, 0.55)")).toBe(false);
    expect(isNeutral("var(--line-strong)")).toBe(true);
    expect(isNeutral("#3a3a3a")).toBe(true);
    expect(borderColour("2px solid var(--f-accent)")).toBe("var(--f-accent)");
    expect(borderColour("3px solid rgba(224, 75, 58, 0.55)")).toBe("rgba(224, 75, 58, 0.55)");
    expect(leftInsetShadowColours("inset 2px 0 0 var(--accent-amber), inset 0 -1px 0 var(--line-soft)")).toEqual(["var(--accent-amber)"]);
  });
});
