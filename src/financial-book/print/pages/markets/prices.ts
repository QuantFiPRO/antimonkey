import { BOOK_EDITION } from "../../../../shared/data/financial-book/schema/edition";
import { hairline, label, labelWidth, text } from "../../svg";
import { measureText } from "../../typeset";
import { TYPE } from "../../theme";
import { titleBlock, type PageContext } from "../common";
import { niceTicks } from "./charts";
import { ADVERSARY_BAR, isForeignAdversary } from "./market";

const prices = BOOK_EDITION.prices;
const time = (iso: string) => Date.parse(`${iso.length === 7 ? `${iso}-15` : iso}T00:00:00Z`);
const PROXY_INK = "#9b9a95";
const money = (value: number) => `$${value.toFixed(2)}`;

/**
 * Year columns and gridlines shared by both market pages, with each export
 * control as a short leader rising to the axis at its date from a label in a
 * rail beneath the years. Nothing is printed over the data. Returns the rail's
 * lowest baseline so the page can continue beneath it.
 */
function timeAxis(context: PageContext, area: { left: number; right: number; top: number; bottom: number }, start: string, end: string) {
  const { p } = context;
  const t0 = time(start), t1 = time(end);
  const x = (iso: string) => area.left + (time(iso) - t0) / (t1 - t0) * (area.right - area.left);
  let svg = "";
  // Year names sit just right of their boundary, clear of mid-year leaders.
  for (let year = Number(start.slice(0, 4)); year <= Number(end.slice(0, 4)); year++) {
    const from = Math.max(t0, Date.UTC(year, 0, 1)), to = Math.min(t1, Date.UTC(year + 1, 0, 1));
    const left = area.left + (from - t0) / (t1 - t0) * (area.right - area.left), right = area.left + (to - t0) / (t1 - t0) * (area.right - area.left);
    if (year > Number(start.slice(0, 4))) svg += `<path d="M${left.toFixed(1)} ${area.top}V${area.bottom + 40}" stroke="${p.rule}" stroke-width="1.4" opacity=".28"/>`;
    if (right - left > 200) svg += text(String(year), left + 16, area.bottom + 90, TYPE.axis, { face: "sans", fill: p.ink });
  }
  // Event rail beneath the years: each label hangs right or left of its leader,
  // in the fewest rows where no label overlaps another or sits across a leader.
  const size = 38, railTop = area.bottom + 176, rowPitch = 56;
  const events = prices.trade.exportControls.map((event) => ({ event, ex: x(event.date.length === 7 ? `${event.date}-15` : event.date), width: measureText(event.short, size, "sans") }))
    .filter(({ ex }) => ex >= area.left && ex <= area.right);
  type Placed = { x0: number; x1: number; row: number; leader: number; left: boolean };
  const layout = (sides: readonly boolean[]) => {
    const placed: Placed[] = [];
    events.forEach(({ ex, width }, index) => {
      const left = sides[index], x0 = left ? ex - 16 - width : ex + 16, x1 = x0 + width;
      const blocked = (row: number) => x0 < context.column.left || x1 > context.column.right || placed.some((other) =>
        (other.row === row && x0 < other.x1 + 40 && other.x0 < x1 + 40)
        || (other.row < row && ex > other.x0 - 14 && ex < other.x1 + 14)
        || (other.row > row && other.leader > x0 - 14 && other.leader < x1 + 14));
      let row = 0;
      while (blocked(row) && row < 5) row++;
      placed.push({ x0, x1, row, leader: ex, left });
    });
    // Fewest rows first, then the fewest labels hung to the left.
    return { placed, cost: Math.max(0, ...placed.map((entry) => entry.row)) * 100 + placed.reduce((sum, entry) => sum + entry.row * 10 + (entry.left ? 1 : 0), 0) };
  };
  let best = layout(events.map(() => false));
  for (let mask = 1; mask < 2 ** events.length; mask++) {
    const candidate = layout(events.map((_, index) => !!(mask & (1 << index))));
    if (candidate.cost < best.cost) best = candidate;
  }
  let bottom = area.bottom + 90;
  events.forEach(({ event, ex }, index) => {
    const { row, left } = best.placed[index], ly = railTop + row * rowPitch;
    // The leader leaves the axis with a small arrowhead and ends beside its label.
    svg += `<g data-event="${event.date}"><path d="M${ex.toFixed(1)} ${area.bottom + 8}V${ly - 12}" stroke="${ADVERSARY_BAR}" stroke-width="2.4" opacity=".85"/>`
      + `<path d="M${(ex - 9).toFixed(1)} ${area.bottom + 22}L${ex.toFixed(1)} ${area.bottom + 6}L${(ex + 9).toFixed(1)} ${area.bottom + 22}" fill="none" stroke="${ADVERSARY_BAR}" stroke-width="2.4" stroke-linejoin="miter"/>`
      + text(event.short, left ? ex - 16 : ex + 16, ly, size, { face: "sans", fill: p.ink2, anchor: left ? "end" : "start" }) + "</g>";
    bottom = Math.max(bottom, ly);
  });
  return { svg, x, bottom };
}

/**
 * Antimony price indicators: the honest version of a price history. Argus
 * months published by USGS are solid marks; dated Rotterdam disclosures are
 * open marks; the U.S. customs unit value is one light, continuous proxy line.
 * USGS's annual averages print as figures beneath the key rather than as
 * flat bars across the chart.
 */
export function pricesPage(context: PageContext) {
  const { p, column } = context;
  const proxy = prices.customsProxy;
  // The chart opens with its first monthly observation's year; annual averages carry the earlier years.
  const firstYear = Math.min(...[...proxy.map((row) => row.month), ...prices.discrete.map((row) => row.date)].map((iso) => Number(iso.slice(0, 4))));
  const start = `${firstYear}-01-01`, end = prices.window.end;
  let svg = titleBlock(context, "Antimony Price Indicators", `US$ per pound · ${firstYear}–${end.slice(0, 4)}`, { rule: true });
  const area = { left: column.left + 150, right: column.right - 150, top: 690, bottom: 2420 };
  const all = [...prices.discrete.map((row) => row.usdPerLb), ...proxy.map((row) => row.usdPerLb)];
  const scale = niceTicks(0, Math.max(...all), 3);
  const y = (value: number) => area.bottom - value / scale.high * (area.bottom - area.top);
  for (const tick of scale.ticks) {
    svg += hairline(area.left, y(tick), area.right, p.rule, tick === 0 ? 3 : 1.3, tick === 0 ? .85 : .18);
    svg += text(`$${tick}`, area.left - 28, y(tick) + 21, TYPE.axis, { face: "sans", fill: p.ink2, anchor: "end" });
  }
  const axis = timeAxis(context, area, start, end);
  svg += axis.svg;
  const x = axis.x;

  // Customs proxy: one continuous light line; months under 50 tonnes are open marks on it.
  const path = proxy.map((row, index) => `${index ? "L" : "M"}${x(row.month).toFixed(1)} ${y(row.usdPerLb).toFixed(1)}`).join("");
  svg += `<path d="${path}" fill="none" stroke="${PROXY_INK}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" data-series="customs-proxy"/>`;
  for (const row of proxy.filter((entry) => entry.thin)) svg += `<circle cx="${x(row.month).toFixed(1)}" cy="${y(row.usdPerLb).toFixed(1)}" r="10" fill="${p.paper}" stroke="${PROXY_INK}" stroke-width="4" data-thin-month="${row.month}"/>`;

  // Every label and mark claims its box; a value label takes the first free side of its mark.
  type Box = { x0: number; x1: number; y0: number; y1: number };
  const placed: Box[] = [];
  // The proxy line is sampled along its length, so no value label is printed across it.
  const proxyPoints = proxy.flatMap((row, index) => index ? Array.from({ length: 12 }, (_, step) => {
    const t = step / 12, previous = proxy[index - 1];
    return [x(previous.month) + (x(row.month) - x(previous.month)) * t, y(previous.usdPerLb) + (y(row.usdPerLb) - y(previous.usdPerLb)) * t];
  }) : []);
  const free = (box: Box) => !placed.some((other) => box.x0 < other.x1 + 8 && other.x0 < box.x1 + 8 && box.y0 < other.y1 + 6 && other.y0 < box.y1 + 6)
    && !proxyPoints.some(([px, py]) => px > box.x0 - 6 && px < box.x1 + 6 && py > box.y0 - 6 && py < box.y1 + 6);

  // Discrete published and disclosed prices: marks first, so no label lands on one.
  const marks = prices.discrete.map((point) => ({ point, px: x(point.date), py: y(point.usdPerLb) }));
  for (const { point, px, py } of marks) {
    svg += point.kind === "argus-month"
      ? `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="17" fill="${p.ink}" data-series="argus-month"/>`
      : `<rect x="${(px - 15).toFixed(1)}" y="${(py - 15).toFixed(1)}" width="30" height="30" transform="rotate(45 ${px.toFixed(1)} ${py.toFixed(1)})" fill="${p.paper}" stroke="${p.ink}" stroke-width="4.5" data-series="rotterdam-point"/>`;
    placed.push({ x0: px - 22, x1: px + 22, y0: py - 22, y1: py + 22 });
  }
  for (const { point, px, py } of marks) {
    const value = money(point.usdPerLb), width = measureText(value, 46, "sansSemibold");
    const candidates: Array<{ x: number; y: number; anchor: "middle" | "start" | "end" }> = [
      { x: px, y: py - 36, anchor: "middle" }, { x: px + 30, y: py + 16, anchor: "start" },
      { x: px - 30, y: py + 16, anchor: "end" }, { x: px, y: py + 66, anchor: "middle" },
      { x: px - 26, y: py - 30, anchor: "end" }, { x: px + 26, y: py - 30, anchor: "start" },
      { x: px - 26, y: py + 56, anchor: "end" }, { x: px + 26, y: py + 56, anchor: "start" },
    ];
    const boxes = candidates.map((candidate) => {
      const x0 = candidate.anchor === "middle" ? candidate.x - width / 2 : candidate.anchor === "end" ? candidate.x - width : candidate.x;
      return { candidate, box: { x0, x1: x0 + width, y0: candidate.y - 34, y1: candidate.y + 6 } };
    });
    const chosen = boxes.find(({ box }) => free(box)) ?? boxes[0];
    placed.push(chosen.box);
    svg += text(value, chosen.candidate.x, chosen.candidate.y, 46, { face: "sansSemibold", fill: p.ink2, anchor: chosen.candidate.anchor });
  }

  // Key: each indicator once, with its own mark.
  const keyTop = axis.bottom + 190;
  const keyRows: Array<[string, string]> = [
    [`<circle cx="40" cy="0" r="17" fill="${p.ink}"/>`, "Argus monthly average, metal ≥99.65% Sb, CIF, as published by USGS"],
    [`<rect x="25" y="-15" width="30" height="30" transform="rotate(45 40 0)" fill="${p.paper}" stroke="${p.ink}" stroke-width="4.5"/>`, "Rotterdam metal price, dated company disclosure"],
    [`<path d="M0 0H80" stroke="${PROXY_INK}" stroke-width="5"/><circle cx="40" cy="0" r="10" fill="${p.paper}" stroke="${PROXY_INK}" stroke-width="4"/>`, "U.S. import unit value, unwrought metal · open marks under 50 tonnes"],
  ];
  keyRows.forEach(([mark, caption], index) => {
    const ky = keyTop + index * 86;
    svg += `<g transform="translate(${column.left} ${ky - 16})">${mark}</g>` + text(caption, column.left + 130, ky, 48, { face: "sans", fill: p.ink2 });
  });
  // USGS annual averages (Argus, the same metal basis) as figures, not bars across the chart.
  const annualY = keyTop + keyRows.length * 86 + 70;
  const annual = prices.annual.filter((row) => row.year >= firstYear - 1 && row.year <= Number(end.slice(0, 4)));
  svg += hairline(column.left, annualY - 70, column.right, p.rule, 1.2, .2);
  svg += label("USGS annual average", column.left, annualY, 36, p.ink3, "start", 5);
  let ax = column.left + labelWidth("USGS annual average", 36, 5) + 70;
  for (const row of annual) {
    // USGS precision: a whole-dollar estimate prints as published ("$25e"), never "$25.00e".
    const value = `${Number.isInteger(row.usdPerLb) ? `$${row.usdPerLb}` : money(row.usdPerLb)}${row.estimate ? "e" : ""}`;
    svg += `<g data-series="usgs-annual" data-year="${row.year}">` + text(String(row.year), ax, annualY + 2, 44, { face: "sans", fill: p.ink3 })
      + text(value, ax + measureText(String(row.year), 44, "sans") + 18, annualY + 2, 50, { face: "sansBold", fill: p.ink }) + "</g>";
    ax += measureText(String(row.year), 44, "sans") + 18 + measureText(value, 50, "sansBold") + 72;
  }
  if (annual.some((row) => row.estimate)) svg += text("e USGS estimate", column.right, annualY + 2, 40, { face: "sans", fill: p.ink3, anchor: "end" });
  return svg;
}

/**
 * Trade and processing: what the U.S. actually imports, month by month, around
 * China's export controls, and where each form of antimony comes from.
 * Foreign adversaries print in the chapter's red.
 */
export function tradePage(context: PageContext) {
  const { p, column } = context;
  const trade = prices.trade;
  let svg = titleBlock(context, "Trade & Processing", "U.S. imports", { rule: true });
  svg += text("Unwrought antimony imports, tonnes per month", column.left - 3, 660, TYPE.sectionTitle, { face: "serif", fill: p.ink });
  const months = trade.monthlyUnwroughtImports;
  const start = `${months[0].month}-01`;
  const endMonth = months[months.length - 1].month, endDate = new Date(Date.UTC(Number(endMonth.slice(0, 4)), Number(endMonth.slice(5, 7)), 1)).toISOString().slice(0, 10);
  const area = { left: column.left + 150, right: column.right - 20, top: 800, bottom: 1730 };
  const scale = niceTicks(0, Math.max(...months.map((row) => row.tonnes)), 3);
  const y = (value: number) => area.bottom - value / scale.high * (area.bottom - area.top);
  for (const tick of scale.ticks) {
    svg += hairline(area.left, y(tick), area.right, p.rule, tick === 0 ? 3 : 1.3, tick === 0 ? .85 : .18);
    svg += text(String(tick), area.left - 28, y(tick) + 21, TYPE.axis, { face: "sans", fill: p.ink2, anchor: "end" });
  }
  const axis = timeAxis(context, area, start, endDate);
  const slot = (area.right - area.left) / months.length, width = slot * .62;
  months.forEach((row) => {
    const cx = axis.x(row.month), top = y(row.tonnes);
    svg += row.thin
      ? `<rect x="${(cx - width / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${width.toFixed(1)}" height="${(area.bottom - top).toFixed(1)}" fill="none" stroke="${p.bar}" stroke-width="3"/>`
      : `<rect x="${(cx - width / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${width.toFixed(1)}" height="${(area.bottom - top).toFixed(1)}" fill="${p.bar}" data-month="${row.month}"/>`;
  });
  svg += axis.svg;

  // Import sources by form, 2021–2024: one full-width bar per form.
  const sources = trade.importSourcesByForm;
  let top = Math.max(2160, axis.bottom + 190);
  svg += text(`Import sources by form, ${sources.period}`, column.left - 3, top, TYPE.sectionTitle, { face: "serif", fill: p.ink });
  top += 110;
  const tones = [p.barStrong, p.bar, "#8d99a3", "#b4bcc3", "#d5d9dc"];
  for (const form of sources.forms) {
    svg += label(form.form, column.left, top + 30, 42, p.ink2, "start", 5);
    let x = column.left;
    form.shares.forEach((share, index) => {
      const width = share.percent / 100 * column.width;
      const fill = isForeignAdversary(share.country) ? ADVERSARY_BAR : share.country === "Other" ? "#e2e1dc" : tones[index] ?? p.tint;
      svg += `<rect x="${x.toFixed(1)}" y="${top + 60}" width="${Math.max(2, width - 6).toFixed(1)}" height="70" fill="${fill}" data-country="${share.country}"/>`;
      x += width;
    });
    // Names and shares on one line beneath the bar; narrow segments never hold text.
    let lx = column.left;
    form.shares.forEach((share) => {
      const adversary = isForeignAdversary(share.country);
      const entry = `${share.country} ${share.percent}%`;
      svg += text(entry, lx, top + 196, 54, { face: adversary ? "sansSemibold" : "sans", fill: adversary ? p.accent : p.ink, attributes: adversary ? 'data-adversary="true"' : "" });
      lx += Math.max(300, entry.length * 30 + 70);
    });
    top += 330;
  }
  svg += `<rect x="${column.left}" y="3296" width="34" height="34" fill="${ADVERSARY_BAR}"/>` + text("Foreign adversary (15 CFR 791.4)", column.left + 54, 3330, 46, { face: "sans", fill: p.ink3 });
  svg += text("Open bars: months under 50 tonnes.", column.right, 3330, 46, { face: "sans", fill: p.ink3, anchor: "end" });
  return svg;
}
