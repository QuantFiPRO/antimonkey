/**
 * The December 30, 2026 shareholder letter as the company furnished it to the SEC: Form 8-K Item 7.01,
 * Exhibit 99.1, accession 0001104659-26-141493. Public text, printed in full in both binders.
 *
 * Every word, in order, was checked against the exhibit file itself on 2026-12-30 and is held to the stored copy
 * by scripts/web/data/sec-letter-text.test.mjs. The exhibit is a press release: its dateline paragraph, company
 * description, forward-looking statements notice and contacts are not part of the letter and stay in the original,
 * which every printed copy names. The wording is the company's, including "second quarter of 2026" for the Nolan
 * Creek permit in the 2027 list.
 */
import type { SecLetterBlock } from "./shareholderLetterSecText";

export const SEC_LETTER_2026_BLOCKS: readonly SecLetterBlock[] = [
  { kind: "paragraph", text: "As calendar year 2026 quickly comes to a close, I thought it would be a good time to share with you the meaningful accomplishments your management team made this past year, as well as give you my perspective on 2027." },
  { kind: "paragraph", text: "To say we were busy is an understatement. The accomplishments made in 2026 have positioned United States Antimony Corporation to become and remain, the premier antimony company operating in North America. We are truly the only antimony company in the free (non-socialist) world that can say we are fully integrated. What does that mean exactly? We mine our own antimony; we process it at our midstream flotation facility; and we refine antimony into finished products in both Montana and Mexico. Our goal is to continue to garner more control of our destiny as we further develop Company-owned and controlled assets." },
  { kind: "paragraph", text: "Highlights for the year are as follows:" },
  { kind: "bullet", text: "New Hydrometallurgical Antimony Processing Facility completed in Bolivia with USAC receiving 100% of its output at our Thompson Falls smelter. Our loan to finance this initial operation was repaid in December." },
  { kind: "bullet", text: "Acquisition earlier this year of 100% of a Critical Minerals Flotation Facility (Midstream Asset) located in Radersburg, Montana. This facility is fully staffed and operational." },
  { kind: "bullet", text: "Completed second year of significant antimony mining activity on Stibnite Hill, Montana located adjacent to our smelter. Record production of 364,320 lbs. achieved in 2026 as compared to 144,000 lbs. in 2025, a 153% increase." },
  { kind: "bullet", text: "Newly built antimony smelter is completed and fully operational at Thompson Falls, Montana. It is continuing to increase monthly production of finished products, consistently hitting monthly volume records." },
  { kind: "bullet", text: "Continuing to meet milestones for receipt of our $27 Million in Department of War (DoW) grant award proceeds (received $13 Million thus far), with $14 Million remaining to be collected in early 2027." },
  { kind: "bullet", text: "Technical Report Summary (\"TRS\") completed and filed with the SEC on 100% Company-owned Fostung Tungsten asset located in Ontario, Canada - an estimated $4.6 Billion in future resource revenue" },
  { kind: "bullet", text: "Began implementation of AI technology in certain company-owned mining projects starting with 100%-owned Los Juarez silver legacy asset located in Queretaro, Mexico" },
  { kind: "bullet", text: "TRS completed and filed with the SEC on 100% company-owned Nolan Creek, Alaska Gold/Antimony deposit, acquired in January 2026. Measured and indicated resource value exceeds $314 Million with inferred resource value exceeding $125 Million" },
  { kind: "bullet", text: "BRZ (Zeolite) revenue and tons sold are both tracking to exceed the previous year's reported results by more than 50%" },
  { kind: "bullet", text: "The Company's fourth-quarter gross antimony production should be up over 75% from the volumes produced in the third quarter of 2026." },
  { kind: "bullet", text: "A historic milestone event occurred in December with USAC producing and delivering to its Montana smelter, the first antimony production in over 40 years from the State of Alaska" },
  { kind: "bullet", text: "USAC has successfully moved 999 tons of gold/antimony bearing rock under our existing exploration permit from Nolan Creek, Alaska in the month of December to Radersburg for processing at our flotation facility. The value of this material is estimated at $3.3 Million (antimony only)" },
  { kind: "bullet", text: "Hired a new highly qualified Chief Financial Officer, Shawn Winkler, a former banker with BMO" },
  { kind: "bullet", text: "Implemented Share Repurchase Program of up to $100 Million. The Company continued share repurchases during the third and fourth quarters of 2026" },
  { kind: "heading", text: "So What Do We Anticipate Is In Store For Calendar Year 2027?" },
  { kind: "bullet", text: "Significant growth in antimony volumes produced and sold coming out of the tailgates of both our Mexican and Montana smelters" },
  { kind: "bullet", text: "Continued growth in Company-owned critical mineral mines with new refined products" },
  { kind: "subbullet", text: "Stibnite Hill (Antimony)" },
  { kind: "subbullet", text: "Nolan Creek (Gold/Antimony)" },
  { kind: "subbullet", text: "Fostung Tungsten" },
  { kind: "bullet", text: "Obtain a full operating mining permit at Nolan Creek in the second quarter of 2026" },
  { kind: "bullet", text: "Increased delivery of antimony to the Defense Logistics Agency (DLA) under our existing $245 Million Sole-Source Contract, as evidenced by our record fourth quarter deliveries" },
  { kind: "bullet", text: "Maintaining Gross Profit Margins at record levels" },
  { kind: "bullet", text: "Capital Discipline on all fronts - capital expenditures and overall liquidity" },
  { kind: "bullet", text: "Drill and blast bulk sample material at Fostung Tungsten, then crush the material for upgrading as a saleable product" },
  { kind: "bullet", text: "Completion of some type of third-party Government funding for a new state-of-the-art hydromet plant to be located in Idaho as part of our Joint Venture with Americas Gold and Silver." },
  { kind: "paragraph", text: "I wish to give tremendous credit to the management team we have assembled here at your company. They are all new, hired within the last two and a half years. They are working tirelessly to improve our operations as fast as possible, and I am very excited for you to continue witnessing their achievements." },
  { kind: "paragraph", text: "USAC is unique in the small-to mid-cap critical mineral and rare earth space. We have existing assets currently generating revenues, cash flow and, soon, net earnings. Our capital, to a large extent, has been deployed. We have existing contracts at favorable pricing to sell our finished products, both to our industrial customers and to the U.S. Government. We do not have the financial risk being experienced by most of our competitors. We are not two, three or four years out from completing projects. Our projects are funded and performing today. While equity values for critical mineral and rare earth stocks have been extremely volatile in 2026, and our stock most notably, nothing has changed in the fundamental value of USAC and its asset base, other than that they simply continue to get stronger. I am confident that our financial results in 2027 will reflect that fact. As I write this letter to you, our market capitalization is almost back to $500 Million. When I started this journey four years ago as a board member, USAC had a market value of just $20 Million." },
  { kind: "paragraph", text: "We very much appreciate the confidence you have bestowed in us as a shareholder and we will continue to perform for you to the best of our abilities." },
  { kind: "paragraph", role: "valediction", text: "Very truly yours," },
  { kind: "paragraph", role: "signature", text: "Gary C. Evans" },
  { kind: "paragraph", role: "signature", text: "Chairman and CEO" },
];
