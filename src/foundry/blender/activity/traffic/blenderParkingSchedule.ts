import { dayTime } from "../../../operations/production/model";
import { activitySeconds } from "../../../operations/playback/activity";
import { FOUNDRY_RANGE } from "../../../../shared/data/foundryLedger";
import { COMMUTER_VISIT_WAIT,BLENDER_TRAFFIC_CYCLE,COMMUTER } from "../motion/blenderActivityMotion";
import { SITE_DAY,type SiteTrip,siteTripRuns,type SiteSchedule } from "../schedule/blenderActivitySchedule";
import { VISIT,lotTrip,clearOfDelivery,clearOfVisit,LOT_TRIPS,LOT_GATES } from "./blenderParkingPlan";

/**
 * V16: in activity time the whole of August–November 2024 fits in one site day, so the timeline's
 * first site day also holds the start of the DoD visit, which runs on into the next. Those two days
 * get their own staff trips (pre-expansion, so only the red pickup and the opening's blue pickup):
 * - opening day: the red pickup leaves early (its driver is walking back as the timeline opens) and
 *   the blue pickup arrives in bay 0 as the timeline opens, then stays parked through the visit;
 * - the next day: once the visitors have gone the V13 commuter leaves the spur, and the blue pickup
 *   leaves late in the day; the red pickup is back the day after.
 * Every other day keeps the usual site day. Checked at load below.
 */
const dayStart = (day: number) => day * SITE_DAY;
export const OPENING_DAY = Math.floor(activitySeconds(dayTime(FOUNDRY_RANGE.start)) / SITE_DAY);
const VISIT_DAYS = [Math.floor(VISIT.from / SITE_DAY), Math.floor(VISIT.end / SITE_DAY)] as const;
const RED_EARLY = lotTrip(1, 10, 58);
export const OPENING_LOT_TRIP = lotTrip(0, 40, SITE_DAY + 92);
type LotTrip = ReturnType<typeof lotTrip>;
const carTrip = (lot: LotTrip, gate: Pick<SiteTrip, "level" | "chance" | "quiet">, salt: number): SiteTrip => ({ start: lot.arrive, plan: lot.car, ...gate, salt,
  when: (_, seconds) => clearOfDelivery(seconds, lot.car.duration) && clearOfVisit(seconds, lot.car.duration) });
const lotCarTrip = (i: number): SiteTrip => {
  const base = carTrip(LOT_TRIPS[i], LOT_GATES[i], 11 + i);
  return { ...base, when: (day, seconds) => !VISIT_DAYS.includes(day) && base.when!(day, seconds) };
};
const onDay = (trip: SiteTrip, day: number): SiteTrip => ({ ...trip, quiet: true, chance: undefined, when: (d, seconds) => d === day && trip.when!(d, seconds) });
const redEarlyTrip = onDay(carTrip(RED_EARLY, LOT_GATES[0], 11), VISIT_DAYS[0]);
/** The opening day's blue pickup (bay 0): it is parked through the visit, which never uses bay 0. */
const openingCarTrip: SiteTrip = { start: OPENING_LOT_TRIP.arrive, plan: OPENING_LOT_TRIP.car, level: 0, quiet: true, salt: 14, when: day => day === OPENING_DAY };
/** The driver walks in after parking and back before leaving, on exactly the days the car comes. */
const driverTrips = (lot: LotTrip, car: SiteTrip): SiteTrip[] => [
  { ...car, start: lot.out, plan: lot.toDoor, when: day => siteTripRuns(car, day) },
  { ...car, start: lot.back, plan: lot.toCar, when: day => siteTripRuns(car, day) },
];
export const lotSchedule = (i: number): SiteSchedule => ({ trips: i === 0 ? [lotCarTrip(i), redEarlyTrip] : i === 2 ? [lotCarTrip(i), openingCarTrip] : [lotCarTrip(i)] });
export const driverSchedule = (i: number): SiteSchedule => ({ trips: [
  ...driverTrips(LOT_TRIPS[i], lotCarTrip(i)),
  ...(i === 0 ? driverTrips(RED_EARLY, redEarlyTrip) : []),
  ...(i === 2 ? driverTrips(OPENING_LOT_TRIP, openingCarTrip) : []),
] });
// The visit-day arrangement must hold for the configured timeline: the opening and the visit share a
// first day, the red pickup is gone before the visitors arrive, the V13 commuter leaves after them and
// the blue pickup after it, gone before the next day's first arrival.
{
  const [first, second] = VISIT_DAYS, gone = (lot: LotTrip, day: number) => dayStart(day) + lot.arrive + lot.car.duration;
  if (!(first === OPENING_DAY && second === first + 1)) throw new Error("V16 visit-day staff trips assume the visit starts on the opening site day and ends on the next");
  if (!(gone(RED_EARLY, first) < VISIT.from - 3)) throw new Error("The red pickup must have left before the visit arrives");
  if (!(dayStart(first) + SITE_DAY + 92 > VISIT.end + COMMUTER_VISIT_WAIT + 30)) throw new Error("The blue pickup must leave after the V13 commuter has gone");
  // Gone before the next arrival through the east entrance: the V13 commuter's next cycle or the red pickup.
  const nextCommuter = Math.ceil((dayStart(second) + SITE_DAY) / BLENDER_TRAFFIC_CYCLE) * BLENDER_TRAFFIC_CYCLE + COMMUTER.arrive;
  if (!(gone(OPENING_LOT_TRIP, first) < Math.min(dayStart(second + 1) + LOT_TRIPS[0].arrive, nextCommuter) - 2)) throw new Error("The blue pickup must be gone before the next arrival");
}
