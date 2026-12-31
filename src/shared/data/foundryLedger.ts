import { DAY_MS, dayTime, freezeDeep, orderEvents } from "../../foundry/operations/production/model";
import type { HistoricalEvent, Mass, Money, Source } from "../../foundry/operations/types";

/**
 * Reconciled with Atlas research and re-verified against the published documents on
 * 2026-10-11; the 2024 sources (V16) were verified against MOFCOM, SEC EDGAR and the filed call
 * transcript on 2026-10-14. The operational update was checked against EDGAR, company
 * disclosures and The Line on 2026-11-05. Owner Timeline catalysts are not evidence of operations.
 */
export const FOUNDRY_SOURCES = freezeDeep({
  mofcom33remarks: { title: "MOFCOM spokesperson: antimony export controls", url: "https://www.mofcom.gov.cn/xwfb/xwfyrth/art/2024/art_d8d45f1062554034a386bf131110a1b4.html", published: "2024-08-15", locator: "Remarks on the joint MOFCOM / General Administration of Customs announcement of export controls on antimony and superhard materials: compliant exports will be licensed." },
  mofcom33: { title: "MOFCOM and GAC Announcement No. 33 of 2024", url: "https://www.mofcom.gov.cn/zwgk/zcfb/art/2024/art_a4711acb06364199a3c5a06d7f2be6d8.html", published: "2024-08-15", locator: "Antimony ores and raw materials, metal and products, oxides of 99.99% purity and above, compounds, hydrides, indium antimonide and gold-antimony smelting and separation technology may be exported only under licence. In force September 15, 2024. A licensing regime, not a blanket ban." },
  q3_2024call: { title: "Q3 2024 call · SEC Exhibit 99.1", url: "https://www.sec.gov/Archives/edgar/data/101538/000165495424014256/uamy_ex991.htm", published: "2024-11-13", locator: "Call of November 12, 2024, filed November 13 (transcript also at stockanalysis.com). Gary Evans: a concept paper to the Department of Defense \"in mid-October\"; \"last week for two consecutive days\" five members of the U.S. government from three DoD divisions visited the Philipsburg and Thompson Falls facilities; two white papers requested; \"nothing definitive yet\". No visit dates and no contract." },
  mofcom46: { title: "MOFCOM Announcement No. 46 of 2024", url: "https://www.mofcom.gov.cn/zfxxgk/gkml/art/2024/art_99f5d51bbe6a412ca309d5818c4dee52.html", published: "2024-12-03", locator: "Bans dual-use exports to U.S. military users or uses; gallium, germanium, antimony and superhard-material dual-use exports to the United States are in principle not licensed. In force on publication, December 3, 2024." },
  ceo2024: { title: "CEO appointment · SEC Form 8-K", url: "https://www.sec.gov/Archives/edgar/data/101538/000165495424015415/uamy_8k.htm", published: "2024-12-11", locator: "Event December 9, 2024: Gary C. Evans appointed Chief Executive Officer and Principal Executive Officer, previously Co-CEO (effective March 1, 2024, 8-K filed March 4, 2024); Joe Bardswich becomes EVP and Chief Mining Engineer." },
  fy2024: { title: "2024 Form 10-K", url: "https://www.sec.gov/Archives/edgar/data/101538/000165495425003048/uamy_10k.htm", published: "2025-03-20", locator: "Item 1: \"the only operating, permitted antimony smelter located in the U.S.\"; the Montana facility \"purchases ore primarily from one supplier in Canada\"; Mexico shut down for most of 2024. Balance sheet: cash $18,172,120 at December 31, 2024." },
  groundbreaking: { title: "Montana Governor: expansion ceremony", url: "https://news.mt.gov/Governors-Office/Governor_Gianforte_Celebrates_Expansion_of_US_Antimony_in_Thompson_Falls", published: "2025-09-25", locator: "Ceremony commemorates the expansion already underway; not the start of physical work." },
  hill2025: { title: "October mining update · SEC Exhibit 99.1", url: "https://www.sec.gov/Archives/edgar/data/101538/000110465925104039/tm2529798d1_ex99-1.htm", published: "2025-10-30", locator: "DEQ October 2; exploration October 7; hammer October 8; ore hauled to a flotation mill near Radersburg, before its UAMY acquisition." },
  fy2025call: { title: "FY2025 call · SEC Exhibit 99.1", url: "https://www.sec.gov/Archives/edgar/data/101538/000110465926033361/tm269611d1_ex99-1.htm", published: "2026-03-19", locator: "March 19 webcast, subsequently filed: May 2025 expansion start; concrete design, building and equipment delays; expected May completion was a target." },
  annual: { title: "2025 Form 10-K", url: "https://www.sec.gov/Archives/edgar/data/101538/000110465926032049/uamy-20251231x10k.htm", published: "2026-03-19", locator: "Description of business; balance sheet; subsequent events" },
  acquisition: { title: "Radersburg acquisition · SEC Exhibit 99.1", url: "https://www.sec.gov/Archives/edgar/data/101538/000110465926004822/tm263602d1_ex99-1.htm", published: "2026-01-20", locator: "Closing on January 16; cash purchase consideration" },
  q1: { title: "Q1 2026 Form 10-Q", url: "https://www.sec.gov/Archives/edgar/data/101538/000110465926061193/uamy-20260331x10q.htm", published: "2026-05-14", locator: "Balance sheet; Notes 5 and 9; capital expenditures" },
  q1call: { title: "Q1 operating call · SEC Exhibit 99.1", url: "https://www.sec.gov/Archives/edgar/data/101538/000110465926062742/tm2614820d1_ex99-1.htm", published: "2026-05-15", locator: "Webcast May 14. Jeffrey Fink: commissioning, three manual lines, 230 and 75 ton/month capacities; Aaron Tenesch: Bolivia" },
  wet: { title: "Radersburg wet commissioning", url: "https://www.accessnewswire.com/newsroom/en/metals-and-mining/united-states-antimony-corporation-announces-today-%22wet-commissioning%22-of-its-rad-1187169", published: "2026-07-07", locator: "Wet commissioning; laboratory and concentrate production planned for mid-July; a rock-breaking and ribbon-cutting ceremony at the mill that day, 11 a.m. to 2 p.m. Not filed with the SEC" },
  q2: { title: "Q2 2026 Form 10-Q", url: "https://www.sec.gov/Archives/edgar/data/101538/000110465926094035/uamy-20260630x10q.htm", published: "2026-08-11", locator: "Balance sheet; Notes 5, 9, 16; revenue policy; July recognition of the first DLA shipments" },
  q2release: { title: "Q2 2026 operating results", url: "https://usantimony.com/wp-content/uploads/gravity_forms/2-dbc5eb4a0dee7afbc4a7138457de0fdb/2026/08/Q2_2026_EPR_8.11.26-AsFiled.pdf", published: "2026-08-11", locator: "Highlights and DLA Delivery Schedule table; also SEC Exhibit 99.1 of August 11" },
  q2call: { title: "Q2 2026 call · SEC Exhibit 99.1", url: "https://www.sec.gov/Archives/edgar/data/101538/000110465926097708/tm2622899d2_ex99-1.htm", published: "2026-08-17", locator: "Webcast August 11. Aaron Tenesch: regular ore shipments to Madero, daily ore feed at Radersburg, first Bolivian shipment on the water and approximately 150 tons/month expected at full rate." },
  deck: { title: "August 2026 investor presentation", url: "https://usantimony.com/wp-content/uploads/gravity_forms/5-bb2404d2e0871868d6eaff6d8ea5afba/2026/08/UAMY-Investor-Presentation_2026-0812.pdf", published: "2026-08-12", locator: "Slide 5: smelter nameplates and Radersburg ore-feed nameplate (150+ tons/day, potential upgrade to 250). Slide 9: Bolivian flake 'ready for immediate ATO production'." },
  hill: { title: "Stibnite Hill update · SEC Exhibit 99.1", url: "https://www.sec.gov/Archives/edgar/data/101538/000110465926100539/tm2623553d2_ex99-1.htm", published: "2026-08-25", locator: "42 truckloads, about 576 tons of ore averaging about 10% Sb; about 42 tons per operating day; flotation and alternative smelter destinations." },
  restart: { title: "Stibnite Hill mining restart", url: "https://usantimony.com/wp-content/uploads/2026/01/2026-0402_Restart%20of%20Stibnite%20Hill%20Mining%20Activities.pdf", published: "2026-04-02", locator: "Restart announced April 2 following the early-November winter closure; exact last working day in 2025 not supplied." },
  q3_2025: { title: "Q3 2025 Form 10-Q", url: "https://www.sec.gov/Archives/edgar/data/101538/000110465925110313/uamy-20250930x10q.htm", published: "2025-11-12", locator: "\"In May 2025, the Company paid $230,000 to acquire the surface rights related to its patented lode mining claim located in Thompson Falls, Montana.\" History: original claims bought 1969 (10-K FY2014), surface rights of idle claims sold 2007–08 (10-K FY2008)" },
  jv: { title: "Antimony JV agreement · SEC Exhibit 99.1", url: "https://www.sec.gov/Archives/edgar/data/101538/000110465926012702/tm265766d1_ex99-1.htm", published: "2026-02-10", locator: "\"The ownership of the JV is 51% Americas and 49% US Antimony, with US Antimony serving as the managing member.\"" },
  usasJv: { title: "Americas Gold and Silver JV release", url: "https://www.newsfilecorp.com/release/283399/Americas-Gold-and-Silver-Signs-Joint-Venture-Agreement-with-US-Antimony-to-Construct-Antimony-Processing-Facility-in-Idahos-Silver-Valley-Unlocking-Value-from-Its-Antimony-Production-and-Strengthening-U.S.-Critical-Mineral-Security", published: "2026-02-10", locator: "\"an 18-month period to complete construction of the JV Facility ... starting from the completion of an agreed project budget\". The partner's release; not in UAMY's" },
  febDeck: { title: "February 2026 investor presentation · SEC Exhibit 99.1", url: "https://www.sec.gov/Archives/edgar/data/101538/000110465926021490/tm267586d1_ex99-1.htm", published: "2026-02-27", locator: "Madero nameplate 200 tons/month or 7 tons/day. Slide 13 dates the restart to April 2025. Slide 11 reports 27,000 acres of Alaska mining claims." },
  september: { title: "Third-quarter DLA shipments update", url: "https://usantimony.com/wp-content/uploads/gravity_forms/2-dbc5eb4a0dee7afbc4a7138457de0fdb/2026/09/2026-09-30-DLA-Shipments-to-go-on-website.pdf", published: "2026-09-30", locator: "Table '3rd Quarter and Near-term DLA Delivery Schedule' (image only); Bolivian flake; Stibnite Hill stockpile. Also on ACCESS Newswire; not filed with the SEC" },
  nolan: { title: "Nolan Creek update – SEC Exhibit 99.2", url: "https://www.sec.gov/Archives/edgar/data/101538/000110465926118600/tm2628217d1_ex99-2.htm", published: "2026-10-26", locator: "October 26 8-K furnishes the release. Mining began in October with an approximately 1,000-ton exploration bulk sample; approximately 1,000 tons of lode ore are to be moved to Radersburg for processing. Shipment is prospective; the release does not specify the ton unit." },
  theLine: { title: "The Line · Don't Quit Ft Gary C. Evans, Episode 167", url: "https://www.youtube.com/watch?v=49izMwF3fes", published: "2026-11-02", locator: "English automatic captions. 7:58 two-year DLA expectation, 20:41 original plants and new grant-backed plant, 25:06–25:17 pursuit of 2–3× scale, 27:08–27:16 Alaska acreage and areas. The remarks refer to a same-day Q3 shipment release, so publication date does not establish a new operating observation." },
  dlaContract: { title: "DLA contract SP8000-25-D-0007 · SEC Exhibit 10.1", url: "https://www.sec.gov/Archives/edgar/data/101538/000110465925110313/uamy-20250930xex10d1.htm", published: "2025-11-12", locator: "A.1.2 for the ordering period and $245M ceiling. Section C, Table 1 for estimated pounds; §§4–13 for ingot specs, sampling, release, shipping and acceptance." },
} satisfies Record<string, Source>);

const ingots = (value: number): Mass => ({ value, unit: "lb", basis: "finished-product", approximate: true });
const usd = (amount: number): Money => ({ amount, currency: "USD", approximate: true });

const events: readonly HistoricalEvent[] = [
  // ---- 2024: the origin of the U.S. antimony push (V16) ----
  { id: "opening-2024", when: { kind: "day", date: "2024-08-15" }, sourceId: "fy2024", evidence: "filing", milestone: false,
    title: "THOMPSON FALLS, AUGUST 2024", detail: "The only operating, permitted antimony smelter in the U.S. processes ore purchased mainly from one Canadian supplier.", effects: [
      { kind: "facility", facility: "legacy", status: "operating" }, { kind: "route", route: "purchased", status: "processing" },
    ] },
  { id: "madero-restart", when: { kind: "month", month: "2025-04" }, sourceId: "febDeck", evidence: "company-disclosure", milestone: true,
    title: "MADERO SMELTER RESTARTS", detail: "UAMY restarts its existing smelter in Coahuila, Mexico, with recurring shipments of imported ore.", effects: [
      { kind: "facility", facility: "madero", status: "operating" },
    ] },
  { id: "china-controls-announced", when: { kind: "day", date: "2024-08-15" }, sourceId: "mofcom33remarks", evidence: "official-announcement", milestone: true,
    title: "CHINA ANNOUNCES ANTIMONY EXPORT CONTROLS", detail: "MOFCOM and China Customs place antimony ores, metal, oxides and smelting technology under export licensing from September 15.", effects: [] },
  { id: "china-licensing-effective", when: { kind: "day", date: "2024-09-15" }, sourceId: "mofcom33", evidence: "official-announcement", milestone: true,
    title: "CHINESE ANTIMONY LICENSING TAKES EFFECT", detail: "Exports of the listed antimony items now require a Chinese export licence. Licensed shipments can continue.", effects: [] },
  { id: "dod-concept-paper", when: { kind: "range", start: "2024-10-11", end: "2024-10-20", label: "Mid-October 2024" }, sourceId: "q3_2024call", evidence: "management-statement", milestone: true,
    title: "CONCEPT PAPER TO THE DEFENSE DEPARTMENT", detail: "USAC submits a concept paper to the Department of Defense seeking funding in several areas, as Gary Evans later described on the November 12 call.", effects: [] },
  // The visit is dated only as "last week" on the November 12 call: the calendar week before it.
  { id: "dod-visit", when: { kind: "range", start: "2024-11-03", end: "2024-11-09" }, notice: "start", sourceId: "q3_2024call", evidence: "management-statement", milestone: true,
    title: "DOD REPRESENTATIVES VISIT USAC", detail: "Gary Evans later reported a two-day visit by five government representatives from three DoD divisions to USAC's Philipsburg and Thompson Falls facilities.", effects: [] },
  { id: "dod-interest-disclosed", when: { kind: "day", date: "2024-11-12" }, sourceId: "q3_2024call", evidence: "management-statement", milestone: true,
    title: "EVANS DISCUSSES DEFENSE INTEREST", detail: "On the third-quarter call, Gary Evans describes the visit and two white papers the Department of Defense requested, stressing that nothing is definitive yet.", effects: [] },
  { id: "china-us-restrictions", when: { kind: "day", date: "2024-12-03" }, sourceId: "mofcom46", evidence: "official-announcement", milestone: true,
    title: "CHINA TIGHTENS U.S. RESTRICTIONS", detail: "Announcement No. 46 bans dual-use exports to U.S. military users. Gallium, germanium, antimony and superhard-material exports to the United States in principle receive no licence.", effects: [] },
  { id: "evans-ceo", when: { kind: "day", date: "2024-12-09" }, sourceId: "ceo2024", evidence: "filing", milestone: true,
    title: "GARY EVANS BECOMES CEO", detail: "Co-CEO since March 2024, Gary Evans becomes Chief Executive Officer. Joe Bardswich becomes Executive Vice President and Chief Mining Engineer.", effects: [] },
  { id: "year-end-2024", when: { kind: "day", date: "2025-01-01" }, sourceId: "fy2024", evidence: "filing", milestone: false,
    title: "2024 YEAR-END BALANCE SHEET", detail: "The 2024 Form 10-K reports year-end cash for the whole company.", effects: [
      { kind: "cash-report", balance: 18172120, asOf: "2024-12-31" },
    ] },
  // ---- 2025 onward (unchanged dates and measurements) ----
  { id: "opening-2025", when: { kind: "day", date: "2025-04-01" }, sourceId: "q3_2025", evidence: "filing", milestone: false,
    title: "LEGACY THOMPSON FALLS", detail: "The existing Thompson Falls smelter processes purchased feed ahead of the expansion.", effects: [
      { kind: "facility", facility: "legacy", status: "operating" }, { kind: "route", route: "purchased", status: "processing" },
    ] },
  { id: "expansion-contracting", when: { kind: "month", month: "2025-04" }, sourceId: "q3_2025", evidence: "filing", milestone: true,
    title: "EXPANSION ENGINEERING ENGAGED", detail: "The company begins contracting for the expansion's engineering and construction.", effects: [{ kind: "facility", facility: "expansion", status: "planned" }] },
  { id: "expansion-underway", when: { kind: "month", month: "2025-05" }, sourceId: "fy2025call", evidence: "management-statement", milestone: true,
    title: "THOMPSON FALLS EXPANSION UNDERWAY", detail: "Management dates the start of the Thompson Falls expansion to May 2025. Site preparation and construction continue through the year.", effects: [{ kind: "facility", facility: "expansion", status: "construction" }] },
  { id: "expansion-ceremony", when: { kind: "day", date: "2025-09-25" }, sourceId: "groundbreaking", evidence: "official-announcement", milestone: true,
    title: "CEREMONIAL GROUNDBREAKING", detail: "Governor Gianforte joins the ceremony for the Thompson Falls expansion, under construction since May.", effects: [] },
  { id: "stibnite-plan-approved", when: { kind: "day", date: "2025-10-02" }, sourceId: "hill2025", evidence: "company-disclosure", milestone: true,
    title: "STIBNITE HILL PLAN APPROVED", detail: "Montana DEQ approves the Stibnite Hill operating-plan modification, clearing the way for mechanized exploration.", effects: [] },
  { id: "stibnite-exploration", when: { kind: "day", date: "2025-10-07" }, sourceId: "hill2025", evidence: "company-disclosure", milestone: true,
    title: "STIBNITE HILL EXPLORATION BEGINS", detail: "Mechanized exploration and bulk sampling begin on Stibnite Hill using cut-and-cover panels.", effects: [] },
  { id: "stibnite-hammer", when: { kind: "day", date: "2025-10-08" }, sourceId: "hill2025", evidence: "company-disclosure", milestone: true,
    title: "HYDRAULIC HAMMER MOBILIZED", detail: "A hydraulic hammer joins the Stibnite Hill program to break harder rock. Ore is hauled to a flotation mill near Radersburg.", effects: [] },
  { id: "stibnite-winter-2025", when: { kind: "range", start: "2025-11-01", end: "2025-11-10" }, sourceId: "restart", evidence: "company-disclosure", milestone: true,
    title: "STIBNITE HILL WINTER INACTIVITY", detail: "Stibnite Hill work stops for the winter in early November.", effects: [] },
  // Surface-rights acquisition is separate from the October exploration start.
  { id: "stibnite-hill-reacquired", when: { kind: "month", month: "2025-05" }, sourceId: "q3_2025", evidence: "filing", milestone: false, quiet: true,
    title: "STIBNITE HILL BACK IN HAND", detail: "UAMY bought the original claims in 1969 and mined them until 1983, then sold the surface rights of idle claims in 2007–08. It begins buying them back in May 2025, adding more claims in March 2026.", effects: [
      { kind: "facility", facility: "stibnite-hill", status: "acquired" },
    ] },
  { id: "jv-agreement", when: { kind: "day", date: "2026-02-10" }, sourceId: "jv", evidence: "company-disclosure", milestone: true, quiet: true,
    title: "IDAHO ANTIMONY JV SIGNED", detail: "A hydrometallurgical plant at Americas Gold & Silver's Galena Complex, owned 51% by Americas and 49% by UAMY, with UAMY as managing member. Its metal flake will feed the Thompson Falls smelter.", effects: [
      { kind: "facility", facility: "idaho-jv", status: "planned" },
    ] },
  { id: "stibnite-restart", when: { kind: "day", date: "2026-04-02" }, sourceId: "restart", evidence: "company-disclosure", milestone: true,
    title: "STIBNITE HILL RESTARTS", detail: "Mining resumes on Stibnite Hill after the winter closure.", effects: [] },
  { id: "opening", when: { kind: "day", date: "2026-01-01" }, sourceId: "annual", evidence: "filing", milestone: false,
    title: "THE MONTANA OPERATION", detail: "The existing smelter runs on purchased feed while the expansion is under construction.", effects: [
      { kind: "facility", facility: "legacy", status: "operating" }, { kind: "facility", facility: "expansion", status: "construction" },
      { kind: "route", route: "purchased", status: "processing" }, { kind: "cash-report", balance: 30494320, asOf: "2025-12-31" },
    ] },
  { id: "radersburg-acquired", when: { kind: "day", date: "2026-01-16" }, sourceId: "acquisition", evidence: "company-disclosure", milestone: true,
    title: "RADERSBURG ACQUIRED", detail: "UAMY completes the $4.75M cash purchase of the Radersburg flotation facility.", effects: [
      { kind: "facility", facility: "radersburg", status: "acquired" }, { kind: "financial", classification: "capex-paid", amount: 4750000 },
      { kind: "route", route: "stibnite", status: "documented" },
    ] },
  { id: "nolan-creek-acquired", when: { kind: "month", month: "2026-01" }, sourceId: "q2", evidence: "filing", milestone: false,
    title: "NOLAN CREEK CLAIMS ACQUIRED", detail: "UAMY acquires 36 federal mining claims in Alaska's Koyukuk Mining District.", effects: [
      { kind: "facility", facility: "nolan-creek", status: "acquired" },
    ] },
  { id: "grant-approved", when: { kind: "day", date: "2026-03-25" }, sourceId: "q2", evidence: "filing", milestone: true,
    title: "EXPANSION MILESTONES APPROVED", detail: "Grant milestones for the expansion are approved, creating a receivable of about $12.8M.", effects: [
      { kind: "financial", classification: "grant-award", amount: 12800000, approximate: true },
    ] },
  { id: "q1-reported", when: { kind: "day", date: "2026-03-31" }, sourceId: "q1", evidence: "filing", milestone: true,
    title: "FIRST-QUARTER ACCOUNTS", detail: "The 10-Q reports first-quarter antimony product sales and quarter-end cash for the whole company.", effects: [
      { kind: "revenue-report", scope: "antimony", ytd: 5554943, through: "2026-03-31" },
      { kind: "revenue-report", scope: "company", ytd: 6784069, through: "2026-03-31" },
      { kind: "revenue-report", scope: "dla", ytd: 0, through: "2026-03-31" },
      { kind: "cash-report", balance: 3220400, asOf: "2026-03-31" },
    ] },
  { id: "grant-collected", when: { kind: "month", month: "2026-04" }, sourceId: "q2", evidence: "filing", milestone: true,
    title: "GRANT CASH RECEIVED", detail: "About $12.8M of expansion grant funds is collected in April.", effects: [
      { kind: "financial", classification: "grant-receipt", amount: 12800000, approximate: true },
    ] },
  { id: "commissioning-start", when: { kind: "range", start: "2026-05-01", end: "2026-05-14" }, sourceId: "q1call", evidence: "management-statement", milestone: true,
    title: "FURNACE COMMISSIONING", detail: "Commissioning begins in early May. By the May 14 call, three furnace lines are running manually; management puts the new plant's capacity at \"about 230 tons a month with all nine furnaces running\".", effects: [
      { kind: "facility", facility: "expansion", status: "commissioning", installedFurnaces: 9, functionalLines: 3, nameplate: { kind: "nameplate", period: "month", value: 230, unit: "source-ton-unspecified", basis: "unspecified", approximate: true } },
      { kind: "facility", facility: "legacy", status: "operating", nameplate: { kind: "nameplate", period: "month", value: 75, unit: "source-ton-unspecified", basis: "unspecified", approximate: true } },
      { kind: "route", route: "bolivia", status: "prepared" },
    ] },
  { id: "nine-furnace-target", when: { kind: "month", month: "2026-07" }, sourceId: "q1call", evidence: "target", milestone: true,
    title: "TARGET: ALL NINE FURNACES NEAR MID-JULY", detail: "On the May 14 call, management expects all nine furnaces to be running by around mid-July.", effects: [
      { kind: "facility", facility: "expansion", status: "operating", functionalLines: 9 },
    ] },
  { id: "dla-1-2-delivered", when: { kind: "month", month: "2026-06" }, sourceId: "q2release", evidence: "company-disclosure", milestone: true,
    title: "FIRST DLA DELIVERIES", detail: "The first two shipments, about 82,000 lb of antimony metal ingots, are delivered to the DLA in June. Formal acceptance follows in July.", effects: [
      { kind: "delivery", batch: "dla-1-2", shipments: ["1", "2"], status: "delivered", reported: "Delivered in June 2026", mass: ingots(82000), value: usd(2600000) },
    ] },
  { id: "q2-accounts", when: { kind: "day", date: "2026-06-30" }, sourceId: "q2", evidence: "filing", milestone: true,
    title: "MIDYEAR ACCOUNTS", detail: "The 10-Q reports company-wide antimony revenue for the half year, and cash excluding Treasury holdings and restricted cash.", effects: [
      { kind: "revenue-report", scope: "antimony", ytd: 11422600, through: "2026-06-30" },
      { kind: "revenue-report", scope: "company", ytd: 14709670, through: "2026-06-30" },
      { kind: "revenue-report", scope: "dla", ytd: 0, through: "2026-06-30" },
      { kind: "cash-report", balance: 41434379, asOf: "2026-06-30" },
      { kind: "capital-commitment", amount: 39000000, incurred: 33000000, approximate: true },
    ] },
  { id: "radersburg-wet", when: { kind: "day", date: "2026-07-07" }, sourceId: "wet", evidence: "company-disclosure", milestone: true,
    title: "RADERSBURG WET COMMISSIONING", detail: "Wet commissioning begins at Radersburg on the day of the mill's rock-breaking and ribbon-cutting ceremony. Laboratory commissioning and first concentrate are planned for mid-July.", effects: [
      { kind: "facility", facility: "radersburg", status: "commissioning" },
    ] },
  { id: "dla-accepted", when: { kind: "month", month: "2026-07" }, sourceId: "q2release", evidence: "company-disclosure", milestone: true,
    title: "DLA ACCEPTANCE CONFIRMED", detail: "The DLA formally accepts the first two deliveries.", effects: [
      { kind: "delivery", batch: "dla-1-2", shipments: ["1", "2"], status: "accepted", reported: "Formally accepted in July 2026", mass: null, value: null },
    ] },
  { id: "dla-1-2-revenue", when: { kind: "month", month: "2026-07" }, sourceId: "q2", evidence: "filing", milestone: true,
    title: "FIRST DLA REVENUE RECOGNIZED", detail: "The $2.6M for the first two shipments is recognized as revenue in July, in third-quarter results.", effects: [
      { kind: "delivery", batch: "dla-1-2", shipments: ["1", "2"], status: "revenue-recognized", reported: "Recognized in July 2026", mass: null, value: usd(2600000) },
    ] },
  { id: "expansion-update", when: { kind: "day", date: "2026-08-11" }, sourceId: "q2release", evidence: "company-disclosure", milestone: true,
    title: "EXPANSION SUBSTANTIALLY COMPLETE", detail: "The expansion is substantially complete and the Radersburg mill is commissioned. DLA loads 3–4 are in transit and loads 5–7 await inspection.", effects: [
      { kind: "facility", facility: "expansion", status: "ramp-up", functionalLines: null },
      { kind: "facility", facility: "radersburg", status: "commissioned" },
      { kind: "delivery", batch: "dla-1-2", shipments: ["1", "2"], status: "delivered", reported: "1 & 2 (Delivered)", mass: ingots(82000), value: usd(2600000) },
      { kind: "delivery", batch: "dla-3-4", shipments: ["3", "4"], status: "in-transit", reported: "3 & 4 (In Transit)", mass: ingots(81000), value: usd(2600000) },
      { kind: "delivery", batch: "dla-5-7", shipments: ["5", "6", "7"], status: "produced", reported: "5, 6, 7 (Waiting on Inspection)", mass: ingots(126000), value: usd(3970000) },
      // A historical three-line commissioning observation cannot become a current furnace-count claim.
    ] },
  { id: "bolivia-on-water", when: { kind: "day", date: "2026-08-11" }, sourceId: "q2call", evidence: "management-statement", milestone: true,
    title: "BOLIVIAN FLAKE AT SEA", detail: "\"The first shipment from Bolivia is on the water.\" Delivery to Thompson Falls is expected within a month.", effects: [
      { kind: "route", route: "bolivia", status: "in-transit" },
    ] },
  { id: "radersburg-operating", when: { kind: "day", date: "2026-08-17" }, sourceId: "q2call", evidence: "management-statement", milestone: true,
    title: "RADERSBURG MILL OPERATING", detail: "In the August 11 call filed August 17, management reports Stibnite Hill ore being fed into the mill daily after wet commissioning. The mill concentrates ore before smelting.", effects: [
      { kind: "facility", facility: "radersburg", status: "operating" },
      { kind: "route", route: "stibnite", status: "processing" },
    ] },
  { id: "stibnite-haul", when: { kind: "day", date: "2026-08-25" }, sourceId: "hill", evidence: "company-disclosure", milestone: true,
    title: "STIBNITE HILL FEEDS RADERSBURG", detail: "UAMY reports about 576 tons of ore hauled in 42 truckloads, averaging about 10% Sb. The haul pace reached about 42 tons per operating day. Radersburg concentrate can feed Thompson Falls or Madero.", effects: [
      { kind: "material-observation", id: "hill-haul", route: "stibnite", stage: "raw", location: "Radersburg", mass: { value: 576, unit: "source-ton-unspecified", basis: "feedstock", approximate: true } },
    ] },
  { id: "dla-3-4-delivered", when: { kind: "range", start: "2026-08-12", end: "2026-09-30" }, sourceId: "september", evidence: "company-disclosure", milestone: true,
    title: "DLA LOADS 3–4 DELIVERED", detail: "Loads 3–4, in transit on August 11, are listed as delivered on September 30, with the value restated to about $2.50M.", effects: [
      { kind: "delivery", batch: "dla-3-4", shipments: ["3", "4"], status: "delivered", reported: "Loads 3 & 4 · Delivered", mass: ingots(81000), value: usd(2500000) },
    ] },
  { id: "bolivia-arrival", when: { kind: "quarter", year: 2026, quarter: 3 }, sourceId: "september", evidence: "company-disclosure", milestone: true,
    title: "BOLIVIAN FLAKE ARRIVES", detail: "About 99%-pure antimony flake from the partner's operating Bolivian hydromet plant arrives at Thompson Falls in Q3 for further processing. Sustained monthly deliveries are unverified.", effects: [
      { kind: "route", route: "bolivia", status: "arrived" },
      { kind: "material-observation", id: "bolivia-arrival", route: "bolivia", stage: "raw", location: "Thompson Falls", mass: null },
    ] },
  { id: "dla-q3-schedule", when: { kind: "day", date: "2026-09-30" }, sourceId: "september", evidence: "company-disclosure", milestone: true,
    title: "Q3 DLA SCHEDULE", detail: "Loads 5–7 ship the week of September 28. Loads 8, 9 and Lot 10 are produced and waiting on sampling, and Lot 11 is in production.", effects: [
      { kind: "delivery", batch: "dla-1-2", shipments: ["1", "2"], status: "delivered", reported: "Loads 1 & 2 · Delivered", mass: ingots(82000), value: usd(2600000) },
      { kind: "delivery", batch: "dla-5-7", shipments: ["5", "6", "7"], status: "in-transit", reported: "Shipped week of 9/28/26; delivery expected same week · In transit", mass: ingots(113000), value: usd(3600000) },
      { kind: "delivery", batch: "dla-8", shipments: ["8"], status: "produced", reported: "Waiting on sampling · Produced", mass: ingots(40000), value: usd(1250000) },
      { kind: "delivery", batch: "dla-9", shipments: ["9"], status: "produced", reported: "Waiting on sampling · Produced", mass: ingots(40000), value: usd(1250000) },
      { kind: "delivery", batch: "dla-10-lot-10", shipments: ["10-lot-10"], status: "produced", reported: "Load 10 (Lot 10): Waiting on sampling · Produced; pounds estimated", mass: ingots(20000), value: usd(630000) },
      { kind: "delivery", batch: "dla-10-lot-11", shipments: ["10-lot-11"], status: "in-production", reported: "Load 10 (Lot 11): In production; pounds estimated", mass: ingots(20000), value: usd(470000) },
    ] },
  { id: "stibnite-processing", when: { kind: "day", date: "2026-09-30" }, sourceId: "september", evidence: "company-disclosure", milestone: true,
    title: "STIBNITE HILL PROCESSING CONFIRMED", detail: "The September update confirms processing at Radersburg and describes the stockpile as more than 400,000 lb of antimony.", effects: [
      { kind: "material-observation", id: "radersburg-stockpile", route: "stibnite", stage: "raw", location: "Radersburg", mass: { value: 400000, unit: "lb", basis: "unspecified", atLeast: true } },
    ] },
  { id: "nolan-creek-bulk-sample", when: { kind: "day", date: "2026-10-26" }, sourceId: "nolan", evidence: "company-disclosure", milestone: true,
    title: "NOLAN CREEK BULK SAMPLE", detail: "October mining began with an exploration bulk sample. UAMY plans to haul about 1,000 tons of lode ore to Radersburg to test the economics of producing military-spec antimony trisulfide. Arrival is unconfirmed.", effects: [
      { kind: "facility", facility: "nolan-creek", status: "bulk-sampling" },
    ] },
  { id: "the-line-167", when: { kind: "day", date: "2026-11-02" }, sourceId: "theLine", evidence: "management-statement", milestone: true,
    title: "GARY EVANS ON THE ANTIMONY RAMP", detail: "Evans says the grant-backed Thompson Falls expansion is operating and ramping weekly, alongside the original plant and Madero. He cites about 27,000 leased Alaska acres across seven areas and is pursuing 2–3× company scale.", effects: [] },
  // ---- Planned, through 2028. None of these is applied to the reconstructed plant. ----
  { id: "all-furnaces-q3-target", when: { kind: "quarter", year: 2026, quarter: 3 }, sourceId: "q2release", evidence: "target", milestone: true,
    title: "TARGET: ALL FURNACES IN Q3", detail: "On August 11 the company restates its goal of the expansion \"becoming fully operational on all furnaces during the third quarter of 2026\".", effects: [
      { kind: "facility", facility: "expansion", status: "operating", functionalLines: 9 },
    ] },
  { id: "bolivia-test-cargo", when: { kind: "month", month: "2026-10" }, sourceId: "deck", evidence: "target", milestone: true,
    title: "TARGET: BOLIVIAN TEST CARGO", detail: "The August investor deck lists \"18 tons for testing\" due in port at the end of October 2026.", effects: [] },
  { id: "stibnite-season-end", when: { kind: "month", month: "2026-11" }, sourceId: "restart", evidence: "scenario", milestone: true,
    title: "SCENARIO: STIBNITE HILL WINTER CLOSURE", detail: "The 2025 campaign stopped \"in early November due to winter weather\". This model draws no Stibnite Hill ore after October 2026.", effects: [] },
  { id: "jv-construction", when: { kind: "quarter", year: 2026, quarter: 4 }, sourceId: "usasJv", evidence: "scenario", milestone: true,
    title: "SCENARIO: JV BUDGET AGREED, BUILD BEGINS", detail: "Americas describes an 18-month build \"starting from the completion of an agreed project budget\". Q4 2026 is this model's assumption for that budget.", effects: [
      { kind: "facility", facility: "idaho-jv", status: "construction" },
    ] },
  { id: "bolivia-full-rate", when: { kind: "quarter", year: 2027, quarter: 1 }, sourceId: "q2call", evidence: "scenario", milestone: true,
    title: "SCENARIO: BOLIVIA AT ~150 T/MONTH", detail: "The partner's plant \"is expected to come fully online over the next several months at a rate of approximately 150 tons per month\". This model's assumption places that in Q1 2027; the flake feeds the Thompson Falls smelter.", effects: [
      { kind: "route", route: "bolivia", status: "processing" },
    ] },
  { id: "nolan-mill-feed-target", when: { kind: "range", start: "2027-01-01", end: "2027-06-30", label: "First half of 2027" }, sourceId: "nolan", evidence: "target", milestone: true,
    title: "TARGET: NOLAN CREEK MILL FEED TRIAL", detail: "UAMY plans to demonstrate whether Nolan Creek can supply Radersburg at its ore-feed nameplate using long-hole open stoping.", effects: [] },
  { id: "jv-completion", when: { kind: "month", month: "2028-06" }, sourceId: "q1call", evidence: "scenario", milestone: true,
    title: "SCENARIO: IDAHO JV COMPLETE", detail: "This model's assumption: an 18-month build from a Q4 2026 budget completes in mid-2028, matching \"when completed in 2028\" from the May 14 call. The design rate is 1,000 t/month of flake, 490 attributable to UAMY, as feed for Thompson Falls.", effects: [
      { kind: "facility", facility: "idaho-jv", status: "commissioning" },
    ] },
];

export const FOUNDRY_LEDGER: readonly HistoricalEvent[] = freezeDeep(orderEvents(events));
/**
 * Playback starts August 15, 2024, the day China announced its antimony export controls (V16;
 * V15 began April 1, 2025), and ends September 30, 2028: one quarter after the last modelled
 * milestone (the Idaho JV, mid-2028), so the timeline closes inside 2028 rather than running up
 * to 2029. `reported` is the last day of evidence for the modelled plant operations: after it the
 * scene is a labelled forecast. Later off-site disclosures and commentary can still appear.
 */
export const FOUNDRY_RANGE = freezeDeep({ start: "2024-08-15", end: "2028-09-30", reported: "2026-09-30", checked: "2026-11-05" });
/** The last millisecond of the last reported day: the playhead is in the forecast only once it passes this. */
export const REPORTED_THROUGH = dayTime(FOUNDRY_RANGE.reported) + DAY_MS - 1;
/** The published table total. Used only to prove the per-status ledger neither drops nor double-counts a batch. */
export const SEPTEMBER_SCHEDULE_TOTAL = freezeDeep({ pounds: 396000, value: 12300000, sourceId: "september" });
