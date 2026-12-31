import type { AtlasCapacity } from "../strategy/atlasStrategyTypes";
import type { AtlasSite, AtlasSource } from "../../atlas";
import { UAMY_PRESENTATION, presentationSlideUrl } from "../../../filings/presentation/uamyPresentation";

const slideSource = (slide: number) => `uamy-august-slide-${slide}`;
export const ATLAS_PRESENTATION_SOURCES: Record<string, AtlasSource> = Object.fromEntries(
  [5, 6, 8, 9, 11, 12, 14, 15, 20, 21].map(slide => [slideSource(slide), {
    title: `${UAMY_PRESENTATION.title} · slide ${slide}`,
    ref: presentationSlideUrl(slide), captured: UAMY_PRESENTATION.date, checked: "2026-10-07", legacy: false,
  }]),
);

/** Dated additions to the accepted October research, never a replacement for a
 * newer operating disclosure. Presentation illustrations are not surveyed maps. */
const additions: Record<string, { slides: number[]; detail: string; metrics?: AtlasSite["metrics"]; locality?: string; capacity?: AtlasCapacity }> = {
  "thompson-falls": { slides: [5, 6], detail: "August 12 presentation, slide 5: a combined-platform capacity claim of 300+ source tons/month or 11 tons/day beginning June 2026. This is not verified output, and is not added to the separately disclosed 230 source tons/month new-plant capacity. Slide 6 describes traditional feed requirements as >10% Sb and <0.2% Pb, As, S; these are process specifications, not an assay of any mine or shipment.", metrics: [{ label: "Deck capacity · Aug 12", value: "300+ source tons/month · platform claim, not actual output" }] },
  madero: { slides: [5], detail: "August 12 presentation, slide 5: Coahuila, Mexico; capacity of 200 source tons/month or 7 tons/day. The source does not specify the ton basis. These are alternative monthly/daily capacity descriptions, not additional output.", locality: "Madero" },
  "radersburg-mill": { slides: [5, 20], detail: "August 12 presentation, slide 5: refurbished and commissioned in Q2–Q3 2026, with 150+ source tons/day nameplate ore capacity and potential expansion to 250 source tons/day with light upgrades. Slide 20 lists separate Radersburg DIBC and DOE applications; applications do not establish awards or financing. The existing August operating disclosure takes precedence over the deck's broad commissioning window.", capacity: { value: 150, unit: "source-tons-ore-day", status: "nameplate", product: "Ore feed · 150+ in the presentation", asOf: "2026-08-12", source: slideSource(5), scope: "facility", note: "150+ source tons/day; unspecified ton basis. Potential 250 tons/day requires upgrades and is not installed capacity or actual production." }, metrics: [{ label: "Expansion potential · Aug 12", value: "250 source tons/day · requires upgrades" }] },
  "antimony-jv": { slides: [6, 21], detail: "August 12 presentation, slide 6: a 120,000-square-foot commercial facility in the design phase, targeting 1,000 source tons/month of 99%-pure Sb. USAC reports exclusive North American and Australian licensing rights. Wider feed acceptance, higher recovery and cleaner processing are proposed design benefits, not proven performance of an operating Idaho plant. Slide 21 places commercial hydromet production and ramp-up on a 2027 roadmap; this differs from the 2028 management target retained above. No exact construction or completion day is supplied.", metrics: [{ label: "Design footprint · Aug 12", value: "120,000 sq ft · planned" }, { label: "Design purity · Aug 12", value: "99% Sb · target product purity" }, { label: "Technology license", value: "Exclusive North America and Australia rights · deck claim" }] },
  "bolivia-hydromet": { slides: [9], detail: "August 12 presentation, slide 9: initial 15 metric tons scheduled for June, followed by a planned ramp to 150 metric tons/month. The June date is an older schedule: the August 11 operating call instead reported the first shipment on the water. Additional Bolivian sources were under negotiations, with 18 metric tons for testing expected in port at the end of October 2026. No supplier identity, plant coordinates, receipt or finalized additional contract is established by the deck." },
  "bear-river-zeolite": { slides: [5, 14], detail: "August 12 presentation, slides 5 and 14: 100%-owned Bear River Zeolite mine and processing facility near Preston, Idaho; high-purity natural clinoptilolite. The deck reports 82 completed drill holes and a completed SEC technical report, expanded sales coverage for agriculture and water filtration, and modernization of crushing and packaging. Its potential 200+ year supply-life claim is not a new reserve estimate and does not supersede a later technical report.", metrics: [{ label: "Drilling · Aug 12 deck", value: "82 completed drill holes" }, { label: "Sales focus · Aug 12", value: "Agriculture and water filtration" }] },
  fostung: { slides: [11], detail: "August 12 presentation, slide 11: 100% ownership acquired for $5 million near Sudbury, Ontario; references the S-K 1300 report effective January 31, 2026, dated March 24 and filed April 10. The deck's 54.2-million-pound figure omits a clear W/WO₃ basis, and its $4.6B value conflicts with slide 3's $9.3B. Neither promotional gross-metal value is a mine valuation, reserve, net present value or guaranteed revenue; existing technical-report quantities remain authoritative." },
  "sudbury-cobalt": { slides: [12], detail: "August 12 presentation, slide 12: an Ontario Sudbury Basin portfolio of 455 claims covering approximately 9,483 hectares with road, rail and power access. These are portfolio totals, not the separate 97-claim Iron Mask subproject. No compliant cobalt resource or quantified cobalt grade is supplied.", metrics: [{ label: "Portfolio · Aug 12 deck", value: "455 claims · approximately 9,483 ha" }] },
  "nolan-creek": { slides: [8, 15, 21], locality: "Near Wiseman", detail: "August 12 presentation, slides 8 and 15: Nolan Creek gold-antimony district near Wiseman, Alaska. Slide 21 lists a Nolan Creek resource report as a 2027 catalyst, without a publication day or a declared resource. The map is illustrative and does not establish surveyed claim boundaries." },
  "ester-dome": { slides: [8, 15], detail: "August 12 presentation, slides 8 and 15: Ester Dome / Mohawk Quill–RMA gold-antimony assets in the Ester–Fairbanks area. These portfolio labels are retained with the existing Ester Dome site rather than inventing a second mine or new mineral resource." },
  "true-north-claims": { slides: [8, 15], detail: "August 12 presentation, slides 8 and 15: True North in the Fairbanks-area portfolio, with the Fox logistics facility separately identified. Slide 8 calls True North a gold project; slide 15 includes antimony in the broader asset label. No measured gold or antimony resource is supplied." },
  "stibnite-creek": { slides: [8, 15], detail: "August 12 presentation, slide 8: an antimony-gold project; slide 15 labels it in the Tok-area Alaska portfolio. This locality label is not a surveyed coordinate and does not relocate the existing filing-based pin." },
  "maclaren-river": { slides: [8, 15], detail: "August 12 presentation, slide 15: Maclaren Project on the Denali Highway, Alaska. Slide 8 labels it a gold project while slide 15 labels antimony; the differing portfolio labels do not establish a grade or resource, and the map does not justify a precise new coordinate." },
  "fox-logistics": { slides: [15], detail: "August 12 presentation, slide 15: Fox facility near Fairbanks, separately shown from the True North claims. Retained as logistics support, not an operating antimony mine or a new refinery." },
  "puerto-blanco": { slides: [15], detail: "August 12 presentation, slide 15: Puerto Blanco Mill in Guanajuato, Mexico. The asset map supplies no restart evidence; the existing dormant classification remains in force." },
  "dallas-hq": { slides: [15], detail: "August 12 presentation, slide 15: USAC corporate office in Dallas, Texas. The separate Washington, D.C. government-affairs label lacks an office address, so it is not published as a precise facility pin." },
};

export function withPresentationResearch(site: AtlasSite): AtlasSite {
  const extra = additions[site.id];
  if (!extra) return site;
  return {
    ...site,
    ...(extra.locality ? { locality: extra.locality } : {}),
    ...(extra.capacity && !site.capacity ? { capacity: extra.capacity } : {}),
    detail: [site.detail, extra.detail].filter(Boolean).join("\n\n"),
    metrics: [...site.metrics ?? [], ...extra.metrics ?? []],
    sources: [...new Set([...site.sources, ...extra.slides.map(slideSource)])],
  };
}
