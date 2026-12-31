/**
 * DLA antimony ingot deliveries under contract SP8000-25-D-0007 ($245M ceiling).
 * Sourced numbers only: nothing here is estimated, split or allocated.
 *
 * - Shipment groups (pounds, value, acceptance date, payment month, sampling status):
 *   UAMY Q3 2026 8-K, EX-99.1 "DLA Delivery Status", accession 0001104659-26-126237 (Nov 12, 2026).
 *   Grouped exactly as the company groups them; the company does not give per-lot figures.
 * - Delivery orders (obligated amount, signed date, end date): USAspending.gov award records,
 *   checked Nov 13, 2026. Only orders whose record could be read are listed.
 * - Contract ceiling: USAspending.gov IDV SP8000-25-D-0007.
 */

export type ShipmentStatus = "accepted" | "sampled" | "waiting";

export interface ShipmentGroup {
  label: string;
  pounds: number;
  /** $M */
  value: number;
  /** Lots in each status, as the 8-K describes the group. */
  counts: Partial<Record<ShipmentStatus, number>>;
  accepted?: string;
  paid?: string;
}

export interface DeliveryOrder {
  id: string;
  piid: string;
  /** $M obligated. */
  obligated: number;
  signed: string;
  ends: string;
  endsAt: number;
}

/** Fractional year for a calendar date. */
export const yearFraction = (year: number, month: number, day: number) =>
  year + (Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / (365 * 864e5);

export const SHIPMENT_GROUPS: ShipmentGroup[] = [
  { label: "1 & 2", pounds: 82_000, value: 2.6, counts: { accepted: 2 }, accepted: "Jul 15", paid: "Aug–Sep" },
  { label: "3 & 4", pounds: 80_000, value: 2.52, counts: { accepted: 2 }, accepted: "Aug 24", paid: "Sep" },
  { label: "5, 6, 7", pounds: 113_000, value: 3.6, counts: { accepted: 3 }, accepted: "Oct 14", paid: "Oct" },
  { label: "8 – 14", pounds: 249_000, value: 6.6, counts: { sampled: 4, waiting: 3 } },
];

export const DELIVERY_ORDERS: DeliveryOrder[] = [
  { id: "1", piid: "SP8000-25-F-0009", obligated: 9.948099, signed: "Sep 26, 2025", ends: "Sep 25, 2027", endsAt: yearFraction(2027, 9, 25) },
  { id: "2", piid: "SP8000-26-F-0004", obligated: 1.9140538, signed: "Jan 14, 2026", ends: "Jan 14, 2028", endsAt: yearFraction(2028, 1, 14) },
  { id: "3", piid: "SP8000-26-F-0028", obligated: 15.45350622, signed: "Jun 9, 2026", ends: "Jun 8, 2029", endsAt: yearFraction(2029, 6, 8) },
];

/** Contract ceiling, $M. */
export const CONTRACT_CEILING = 245;

/** Cumulative accepted value ($M) at each acceptance date (8-K table). */
export const ACCEPTANCES = [
  { at: yearFraction(2026, 7, 15), total: 2.6 },
  { at: yearFraction(2026, 8, 24), total: 5.12 },
  { at: yearFraction(2026, 10, 14), total: 8.72 },
];
