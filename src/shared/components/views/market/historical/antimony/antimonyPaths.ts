import type { AntimonyPoint } from "./antimonyData";
import type { TimeRange } from "./antimonyScale";

/** Pixel mapping for one frame of the chart. Values are always USD/t: the unit only relabels the axis. */
export interface Plot {
  width: number;
  height: number;
  x: (time: number) => number;
  y: (usdPerT: number) => number;
  timeAt: (x: number) => number;
}

export function makePlot(range: TimeRange, domain: [number, number], log: boolean, width: number, height: number): Plot {
  const span = range.to - range.from;
  const [low, high] = log ? [Math.log10(domain[0]), Math.log10(domain[1])] : domain;
  const scale = (value: number) => (log ? Math.log10(Math.max(value, 1e-9)) : value);
  return {
    width, height,
    x: (time) => ((time - range.from) / span) * width,
    y: (value) => height - ((scale(value) - low) / (high - low)) * height,
    timeAt: (x) => range.from + (x / width) * span,
  };
}

const fmt = (value: number) => Math.round(value * 10) / 10;

/** Points inside the window plus one neighbour on each side, so lines run to the edges. */
export function windowed(points: AntimonyPoint[], range: TimeRange, reach = 0): AntimonyPoint[] {
  let first = points.findIndex((point) => point.time + reach >= range.from);
  if (first < 0) return [];
  first = Math.max(0, first - 1);
  let last = first;
  while (last < points.length - 1 && points[last].time - reach <= range.to) last++;
  return points.slice(first, last + 1);
}

/** A polyline through monthly points; a gap of more than `maxGapMs` lifts the pen. */
export function linePath(points: AntimonyPoint[], plot: Plot, maxGapMs: number): string {
  let path = "";
  points.forEach((point, index) => {
    const joined = index > 0 && point.time - points[index - 1].time <= maxGapMs;
    path += `${joined ? "L" : "M"}${fmt(plot.x(point.time))},${fmt(plot.y(point.usdPerT))}`;
  });
  return path;
}

const yearStart = (date: string) => Date.UTC(Number(date.slice(0, 4)), 0, 1);

/** Annual values as treads across their calendar year, joined by risers between consecutive years. */
export function stepPath(points: AntimonyPoint[], plot: Plot): string {
  let path = "";
  points.forEach((point, index) => {
    const start = yearStart(point.date);
    const joined = index > 0 && Number(point.date) - Number(points[index - 1].date) === 1;
    const x0 = fmt(plot.x(start)), x1 = fmt(plot.x(Date.UTC(Number(point.date) + 1, 0, 1))), y = fmt(plot.y(point.usdPerT));
    path += `${joined ? `L${x0},${y}` : `M${x0},${y}`}H${x1}`;
  });
  return path;
}

/** Each run of consecutive years closed down to the floor, for the gradient wash under the steps. */
export function stepArea(points: AntimonyPoint[], plot: Plot): string {
  const runs: AntimonyPoint[][] = [];
  points.forEach((point, index) => {
    if (index > 0 && Number(point.date) - Number(points[index - 1].date) === 1) runs.at(-1)!.push(point);
    else runs.push([point]);
  });
  return runs.map((run) => {
    const right = fmt(plot.x(Date.UTC(Number(run.at(-1)!.date) + 1, 0, 1)));
    const left = fmt(plot.x(yearStart(run[0].date)));
    return `${stepPath(run, plot)}L${right},${plot.height}L${left},${plot.height}Z`;
  }).join("");
}
