import { describe, expect, it } from "vitest";
import historicalCss from "../../../styles/market/financials/historical.css?raw";
import { stylesheetSource } from "../../../styles/shell/stylesheetSource";

const transcriptsCss = stylesheetSource("transcripts.css");

type Rule = { selectors: string[]; declarations: Record<string, string> };

/** Evaluate width queries and track budgets from the authored CSS. These checks
 * do not render the UI; final font/overflow acceptance belongs to the owner. */
function rulesAt(source: string, width: number): Rule[] {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: Rule[] = [];
  for (let pos = 0; pos < css.length;) {
    const open = css.indexOf("{", pos);
    if (open < 0) break;
    let end = open + 1, depth = 1;
    while (depth && end < css.length) {
      if (css[end] === "{") depth++;
      if (css[end] === "}") depth--;
      end++;
    }
    const selector = css.slice(pos, open).trim();
    const body = css.slice(open + 1, end - 1);
    if (selector.startsWith("@container")) {
      const max = selector.match(/max-width:\s*(\d+)px/);
      const less = selector.match(/width\s*<\s*(\d+)px/);
      if (max ? width <= Number(max[1]) : less && width < Number(less[1])) rules.push(...rulesAt(body, width));
    } else if (!selector.startsWith("@")) {
      rules.push({ selectors: selector.split(",").map(part => part.trim()), declarations: Object.fromEntries(
        body.split(";").filter(part => part.includes(":")).map(part => {
          const colon = part.indexOf(":");
          return [part.slice(0, colon).trim(), part.slice(colon + 1).trim()];
        }),
      ) });
    }
    pos = end;
  }
  return rules;
}

function style(rules: Rule[], ...selectors: string[]) {
  return Object.assign({}, ...rules.filter(rule => rule.selectors.some(selector => selectors.includes(selector))).map(rule => rule.declarations)) as Record<string, string>;
}

function transcriptBudget(width: number, search = false) {
  const rules = rulesAt(transcriptsCss, width);
  const grid = style(rules, ".transcripts-grid", ...(search ? [".transcripts-grid.has-hits"] : []));
  const row = style(rules, ".transcript-card", ...(search ? [".transcripts-grid.has-hits .transcript-card"] : []));
  const header = style(rules, ".transcripts-cols", ...(search ? [".transcripts-grid.has-hits .transcripts-cols"] : []));
  expect(row["grid-template-columns"]).toBe(header["grid-template-columns"]);
  const fluid = grid["--transcript-length"].match(/clamp\((\d+)px, calc\(100cqw - (\d+)px - var\(--transcript-hits-space\)\), (\d+)px\)/);
  const length = fluid ? Math.max(Number(fluid[1]), Math.min(Number(fluid[3]), width - Number(fluid[2]) - parseFloat(grid["--transcript-hits-space"]))) : parseFloat(grid["--transcript-length"]);
  const template = row["grid-template-columns"].replace("var(--transcript-length)", `${length}px`);
  const tracks = template.match(/minmax\([^)]*\)|[\d.]+px/g)!;
  const fixed = tracks.reduce((sum, track) => sum + (track.startsWith("minmax") ? 0 : parseFloat(track)), 0);
  const gap = parseFloat(row["column-gap"]);
  const title = width - 16 - gap * (tracks.length - 1) - fixed;
  const word = style(rules, ".transcript-word-section");
  const bar = style(rules, ".transcript-word-bar").display === "none" || word.display === "none" ? 0
    : length - (word["grid-template-columns"].match(/\d+px/g) ?? []).reduce((sum, track) => sum + parseFloat(track), 0)
      - (word["grid-template-columns"].includes("52px") ? 2 : word["grid-template-columns"].includes("66px") ? 2 : 1) * parseFloat(word.gap)
      - (word["padding-inline"] === "0" ? 0 : 8);
  return { title, bar, length, age: style(rules, ".transcript-card-days").display !== "none",
    price: style(rules, ".transcript-card-close").display !== "none",
    range52w: style(rules, ".transcript-card-52w").display !== "none", lengthVisible: word.display !== "none" };
}

describe("responsive transcript track budgets", () => {
  // Page widths include small phones with the initial 48px rail, plus every
  // breakpoint edge; they are narrower than the corresponding viewport.
  it.each([232, 280, 300, 301, 360, 420, 421, 560, 561, 700, 701, 900, 901, 1024, 1100, 1101, 1280, 1600])("reserves readable title space at %ipx with and without search", width => {
    for (const search of [false, true]) {
      const budget = transcriptBudget(width, search);
      expect(budget.title).toBeGreaterThanOrEqual(130);
      if (budget.bar > 0) expect(budget.bar).toBeGreaterThanOrEqual(64);
    }
  });

  it("drops 52W before age, price and finally Length give way", () => {
    expect(transcriptBudget(1600).length).toBe(414);
    expect(transcriptBudget(1024).length).toBeLessThan(414);
    for (const search of [false, true]) {
      expect(transcriptBudget(1101, search)).toMatchObject({ range52w: true, age: true, price: true });
      expect(transcriptBudget(1100, search)).toMatchObject({ range52w: false, age: true, price: true });
    }
    expect(transcriptBudget(901)).toMatchObject({ age: true, price: true, lengthVisible: true });
    expect(transcriptBudget(900)).toMatchObject({ age: false, price: true, lengthVisible: true });
    expect(transcriptBudget(700)).toMatchObject({ age: false, price: false, lengthVisible: true });
    expect(transcriptBudget(561).lengthVisible).toBe(true);
    expect(transcriptBudget(560).lengthVisible).toBe(false);
    expect(transcriptBudget(301)).toMatchObject({ lengthVisible: false, bar: 0 });
  });
});

describe("responsive Historical column budgets", () => {
  const columns = [...historicalCss.matchAll(/\.hist-table th\.(c-[\w]+) \{ width: (\d+)px; \}/g)]
    .map(([, name, width]) => ({ name, width: Number(width) }))
    .filter((column, index, all) => all.findIndex(other => other.name === column.name) === index);
  const visibleAt = (width: number) => {
    const rules = rulesAt(historicalCss, width);
    const visible = columns.filter(column => style(rules, `.hist-table .${column.name}`).display !== "none");
    const sized = visible.map(column => ({ ...column, cssWidth: style(rules, `.hist-table th.${column.name}`).width }));
    const fixed = sized.reduce((sum, column) => sum + (column.cssWidth === "auto" ? 0 : parseFloat(column.cssWidth)), 0);
    return sized.map(column => ({ ...column, width: column.cssWidth === "auto" ? width - fixed : parseFloat(column.cssWidth) }));
  };

  it("fits every pixel width from a small phone to the full table, with or without share-history columns", () => {
    expect(columns).toHaveLength(13);
    for (let width = 220; width <= 1100; width++) {
      const columns = visibleAt(width);
      for (const caps of [true, false]) {
        const used = columns.filter(column => caps || !["c-cap", "c-capchange"].includes(column.name)).reduce((sum, column) => sum + column.width, 0);
        expect(used, `columns at ${width}px`).toBeLessThanOrEqual(width);
      }
    }
  });

  it("keeps 52W after RVol and Sigma, and trades mobile badges for close and volume", () => {
    expect(visibleAt(600).map(column => column.name)).toContain("c-r52");
    expect(visibleAt(600).map(column => column.name)).not.toContain("c-rvol");
    expect(visibleAt(600).map(column => column.name)).not.toContain("c-sigma");
    expect(style(rulesAt(historicalCss, 599), ".hist-table .today-chip").display).toBe("none");
    expect(style(rulesAt(historicalCss, 599), ".hist-table .streak-chip").display).toBe("none");
    expect(style(rulesAt(historicalCss, 900), ".hist-table .today-chip").display).toBeUndefined();
    expect(visibleAt(304).map(column => column.name)).toEqual(["c-date", "c-move", "c-close", "c-volume"]);
    expect(visibleAt(232).map(column => column.name)).toEqual(["c-date", "c-move", "c-close"]);
  });
});
