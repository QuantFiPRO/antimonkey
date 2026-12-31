// DLA contract SP8000-25-D-0007, Section C, Tables 1–2. Table 1 is an
// estimated procurement quantity. The ordering window and actual orders are separate.
export const DLA_ESTIMATED_INGOT_LB = 6_685_870;
const MIN_INGOT_SB_FRACTION = 0.9965;

// Illustrative operating assumptions for the accelerated case. The ore grade
// references the August 25 Stibnite Hill haul; future grades and recoveries can vary.
export const DLA_SCENARIO_ASSUMPTIONS = Object.freeze({
  oreGrade: 0.10,
  flotationRecovery: 0.80,
  refiningRecovery: 0.90,
  equipmentUtilization: 0.80,
  ingotCapacityShare: 0.80,
  referenceLoadLb: 40_000, // September 30 delivery table, loads 8 and 9.
});

/** Minimum monthly requirements for an even pace over the entire comparison window. */
export function dlaMonthlyRequirements(
  months: 24 | 60,
  assumptions: Readonly<Record<keyof typeof DLA_SCENARIO_ASSUMPTIONS, number>> = DLA_SCENARIO_ASSUMPTIONS,
) {
  const { oreGrade, flotationRecovery, refiningRecovery, equipmentUtilization, ingotCapacityShare, referenceLoadLb } = assumptions;
  const ingotLb = DLA_ESTIMATED_INGOT_LB / months;
  const smelterFeedSbLb = ingotLb * MIN_INGOT_SB_FRACTION / refiningRecovery;
  return {
    ingotLb,
    smelterFeedSbLb,
    // Ore-only equivalent. Purchased concentrate and Bolivian flake join downstream of flotation.
    oreOnlyLb: smelterFeedSbLb / (oreGrade * flotationRecovery),
    finishedCapacityLb: ingotLb / (equipmentUtilization * ingotCapacityShare),
    loadEquivalents: ingotLb / referenceLoadLb,
  };
}
