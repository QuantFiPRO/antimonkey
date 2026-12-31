import { antimonyMarketSnapshot, marketFactDisplay } from "../../../../shared/data/financial-book/market/market";
import { text } from "../../svg";
import { measureText } from "../../typeset";
import type { PageContext } from "../common";

export interface ControlTile { name: string; value: number; printed: string; adversary: boolean; members?: number }
interface Box { x: number; y: number; w: number; h: number }

/** Squarified layout: rows of tiles laid along the short side keep each tile close to square. */
function squarify(values: number[], box: Box): Box[] {
  const total = values.reduce((sum, value) => sum + value, 0) || 1;
  const scaled = values.map((value) => value / total * box.w * box.h);
  const out: Box[] = [];
  let rest = { ...box }, start = 0;
  const worst = (row: number[], side: number) => {
    const sum = row.reduce((a, b) => a + b, 0), max = Math.max(...row), min = Math.min(...row);
    return Math.max(side * side * max / (sum * sum), (sum * sum) / (side * side * min));
  };
  while (start < scaled.length) {
    const side = Math.min(rest.w, rest.h);
    let end = start + 1;
    while (end < scaled.length && worst(scaled.slice(start, end + 1), side) <= worst(scaled.slice(start, end), side)) end++;
    const row = scaled.slice(start, end), sum = row.reduce((a, b) => a + b, 0);
    if (rest.w >= rest.h) {
      const width = sum / rest.h; let y = rest.y;
      for (const area of row) { out.push({ x: rest.x, y, w: width, h: area / width }); y += area / width; }
      rest = { x: rest.x + width, y: rest.y, w: rest.w - width, h: rest.h };
    } else {
      const height = sum / rest.w; let x = rest.x;
      for (const area of row) { out.push({ x, y: rest.y, w: area / height, h: height }); x += area / height; }
      rest = { x: rest.x, y: rest.y + height, w: rest.w, h: rest.h - height };
    }
    start = end;
  }
  return out;
}

/**
 * Tiles sized by tonnes: foreign adversaries in red, everyone else in graded
 * slate. Names and figures print inside a tile only where they fit.
 */
export function controlTreemap(context: PageContext, tiles: ControlTile[], box: Box, adversaryFill: string) {
  const { p } = context;
  const slates = [p.barStrong, p.bar, "#7d8a95", "#9aa5ae", "#b4bcc3", "#cdd2d6"];
  let slate = 0, svg = "";
  squarify(tiles.map((tile) => tile.value), box).forEach((cell, index) => {
    const tile = tiles[index], fill = tile.adversary ? adversaryFill : slates[Math.min(slate++, slates.length - 1)];
    const dark = tile.adversary || fill === p.barStrong || fill === p.bar || fill === "#7d8a95";
    svg += `<rect x="${cell.x.toFixed(1)}" y="${cell.y.toFixed(1)}" width="${cell.w.toFixed(1)}" height="${cell.h.toFixed(1)}" fill="${fill}" stroke="${p.paper}" stroke-width="8" data-tile="${tile.name.toLowerCase().replace(/[^a-z]+/g, "-")}"${tile.adversary ? ' data-adversary="true"' : ""}/>`;
    const ink = dark ? p.paper : p.ink, nameSize = cell.w > 700 && cell.h > 300 ? 76 : cell.w > 380 && cell.h > 200 ? 60 : 46;
    const nameWidth = measureText(tile.name, nameSize, "sansSemibold"), figureWidth = measureText(tile.printed, nameSize * .82, "sans");
    if (nameWidth + 50 < cell.w && cell.h > nameSize * 2.6) {
      svg += text(tile.name, cell.x + 28, cell.y + 28 + nameSize, nameSize, { face: "sansSemibold", fill: ink, attributes: tile.adversary ? 'data-adversary="true"' : "" });
      if (figureWidth + 50 < cell.w) svg += text(tile.printed, cell.x + 28, cell.y + 40 + nameSize * 1.95, nameSize * .82, { face: "sans", fill: ink });
    }
  });
  return svg;
}

/** USGS 2025 mine output by country; small producers fold into one tile whose members are named beneath. */
export function mineTiles(isAdversary: (country: string) => boolean, threshold = 2000) {
  const countries = antimonyMarketSnapshot.worldMine.countries
    .filter((country) => country.production2025.status === "published-number" && (country.production2025.value ?? 0) > 0)
    .map((country) => ({ name: country.country, iso: country.isoCode, value: country.production2025.value!, fact: country.production2025 }))
    .sort((a, b) => b.value - a.value);
  const major = countries.filter((country) => country.value >= threshold), minor = countries.filter((country) => country.value < threshold);
  const tiles: ControlTile[] = major.map((country) => ({ name: country.name, value: country.value, printed: `${marketFactDisplay(country.fact)}${country.fact.estimated ? "e" : ""} t`, adversary: isAdversary(country.iso) }));
  const minorTotal = minor.reduce((sum, country) => sum + country.value, 0);
  if (minor.length) tiles.push({ name: `${minor.length} others`, value: minorTotal, printed: `${minorTotal.toLocaleString("en-US")} t`, adversary: false, members: minor.length });
  return { tiles, minor: minor.map((country) => ({ ...country, adversary: isAdversary(country.iso) })) };
}

/**
 * One full-width bar per stage on one 0–100% scale. Named shares are the
 * study's own printed figures; the unlabelled tail is everyone the bar does
 * not name, never a computed number.
 */
export function stageBars(context: PageContext, top: number, stages: Array<{ name: string; shares: ReadonlyArray<{ country: string; isoCode: string; percent: number }> }>, isAdversary: (code: string) => boolean, adversaryFill: string) {
  const { column, p } = context;
  const slates = [p.barStrong, p.bar, "#7d8a95", "#9aa5ae", "#b4bcc3", "#c4cad0"];
  const barsLeft = column.left + 330, width = column.right - barsLeft, height = 96, pitch = 330;
  let svg = "", lines = 0;
  stages.forEach((stage, row) => {
    const y = top + row * pitch;
    svg += `<g data-stage="${stage.name.toLowerCase()}">` + text(stage.name, column.left, y + 64, 64, { face: "sansSemibold", fill: p.ink });
    svg += `<rect x="${barsLeft}" y="${y}" width="${width}" height="${height}" fill="${p.tint}"/>`;
    let x = barsLeft, slate = 0;
    const unlabelled: string[] = [];
    for (const share of stage.shares) {
      const w = share.percent / 100 * width, adversary = isAdversary(share.isoCode);
      const fill = adversary ? adversaryFill : slates[Math.min(slate++, slates.length - 1)];
      svg += `<rect x="${x.toFixed(1)}" y="${y}" width="${Math.max(1, w - 6).toFixed(1)}" height="${height}" fill="${fill}"${adversary ? ' data-adversary="true"' : ""}/>`;
      const labelText = `${share.country} ${share.percent.toFixed(1)}%`, dark = adversary || fill === p.barStrong || fill === p.bar || fill === "#7d8a95";
      if (measureText(labelText, 48, "sansSemibold") + 40 < w) {
        svg += text(labelText, x + 22, y + 64, 48, { face: "sansSemibold", fill: dark ? p.paper : p.ink, attributes: adversary ? 'data-adversary="true"' : "" });
      } else unlabelled.push(share.country);
      x += w;
    }
    // Shares too narrow to hold a label are named on the line beneath, in bar order.
    let lx = barsLeft, ly = y + height + 74;
    for (const country of unlabelled) {
      const share = stage.shares.find((entry) => entry.country === country)!, adversary = isAdversary(share.isoCode), piece = `${country} ${share.percent.toFixed(1)}%`;
      const pieceWidth = measureText(piece, 44, "sans");
      if (lx + pieceWidth > column.right) { lx = barsLeft; ly += 62; }
      svg += text(piece, lx, ly, 44, { face: adversary ? "sansSemibold" : "sans", fill: adversary ? p.accent : p.ink2, attributes: adversary ? 'data-adversary="true"' : "" });
      lx += pieceWidth + 44;
    }
    lines = Math.max(lines, ly);
    svg += "</g>";
  });
  return { svg, bottom: lines + 20 };
}
