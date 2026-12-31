import { ACCEPTANCES, DELIVERY_ORDERS, SHIPMENT_GROUPS } from "../../data/deliveries/dlaDeliveries";

export const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

export const ORDERED = sum(DELIVERY_ORDERS.map(order => order.obligated));
export const ACCEPTED = sum(SHIPMENT_GROUPS.filter(group => group.accepted).map(group => group.value));
export const PIPELINE = sum(SHIPMENT_GROUPS.filter(group => !group.accepted).map(group => group.value));
export const SHIPPED_POUNDS = sum(SHIPMENT_GROUPS.map(group => group.pounds));

/**
 * Cumulative dollar range ($M) each order covers, in order sequence. A lane is a running
 * total: it fills when total accepted dollars pass the orders before it plus its own.
 */
export const ORDER_RANGES = DELIVERY_ORDERS.reduce<{ id: string; from: number; to: number }[]>((ranges, order) => {
  const from = ranges.length ? ranges[ranges.length - 1].to : 0;
  return [...ranges, { id: order.id, from, to: from + order.obligated }];
}, []);

const FIRST = ACCEPTANCES[0];
export const LAST_ACCEPTANCE = ACCEPTANCES[ACCEPTANCES.length - 1];

/** $M per year between the first and last acceptance (Jul 15 to Oct 14, 2026). */
export const PACE = (LAST_ACCEPTANCE.total - FIRST.total) / (LAST_ACCEPTANCE.at - FIRST.at);

/**
 * When cumulative accepted value reaches `value` ($M), as a fractional year: the actual
 * acceptance date for value already accepted, else the Jul–Oct pace held flat.
 */
export function reachedAt(value: number): number {
  if (value <= LAST_ACCEPTANCE.total) return (ACCEPTANCES.find(entry => entry.total >= value - 1e-9) ?? LAST_ACCEPTANCE).at;
  return LAST_ACCEPTANCE.at + (value - LAST_ACCEPTANCE.total) / PACE;
}

export const money = (millions: number, digits = 2) => `$${millions.toFixed(digits)}M`;
