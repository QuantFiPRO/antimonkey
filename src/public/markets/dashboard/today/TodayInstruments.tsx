import { gaugePosition } from "./todayModel";

export type Tone = "up" | "down" | "neutral";

/** Thirty sessions of volume with today last and lit; the dashed line is the
 * average of the thirty. Bars rise in sequence once, on arrival. */
export function VolumeHistogram({ past, today, average, tone }: { past: number[]; today: number; average: number | null; tone: Tone }) {
  const max = Math.max(today, average ?? 0, ...past) || 1;
  const height = (value: number) => `${Math.max(value / max * 100, 4)}%`;
  return <div className="ti-bars" role="img" aria-label={`Volume over the last ${past.length + 1} sessions, today last`}>
    {past.map((value, index) => <span key={index} style={{ height: height(value), animationDelay: `${index * 14}ms` }} />)}
    <span data-today data-tone={tone} style={{ height: height(today), animationDelay: `${past.length * 14 + 60}ms` }} />
    {average != null && <i className="ti-bars-average" style={{ bottom: height(average) }} />}
  </div>;
}

/** The year in ten graduations with the price as a needle. */
export function YearScale({ low, high, price }: { low: number; high: number; price: number }) {
  return <div className="ti-year" role="img" aria-label={`Price ${price.toFixed(2)} within the 52-week range ${low.toFixed(2)} to ${high.toFixed(2)}`}>
    <div className="ti-year-scale">
      {Array.from({ length: 11 }, (_, index) => <span key={index} className="ti-tick" data-major={index % 5 === 0 || undefined} style={{ left: `${index * 10}%` }} />)}
      <span className="ti-year-fill" style={{ right: `${100 - gaugePosition(price, low, high)}%` }} />
      <span className="ti-needle" style={{ left: `${gaugePosition(price, low, high)}%` }} />
    </div>
    <div className="ti-year-ends" aria-hidden="true"><span>{low.toFixed(2)}</span><span>{high.toFixed(2)}</span></div>
  </div>;
}
