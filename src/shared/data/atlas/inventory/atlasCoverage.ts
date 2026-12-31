import type { LonLat } from "../atlas";

/** Country shading only. Curated strategic sites are included; historic inventory exclusions remain audited separately. */
export const ATLAS_ADVERSARIES: readonly { id: string; label: string; at: LonLat }[] = [
  { id: "156", label: "China", at: [104, 35] },
  { id: "643", label: "Russia", at: [95, 61] },
];
