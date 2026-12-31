import { describe,expect,it } from "vitest";
import type { EcosystemRecord } from "../../../support/model/types";
import source from "./uamyPresentationOfftake.json";
import { isUndisclosedCounterparty,offtakeIdentity } from "./offtakeDisplay";
import { withPresentationOfftake } from "./uamyPresentationOfftake";
import offtakeSource from "../../../components/views/market/contracts/offtake/Offtake.tsx?raw";
import { stylesheetSource } from "../../../styles/shell/stylesheetSource";

const css = stylesheetSource("offtake.css");

const record = (patch: Partial<EcosystemRecord>): EcosystemRecord => ({
  id: "x", Ticker: "", Business_Name: "Example", Country: "USA", Market_Cap: 0, Primary_Minerals: "", Projects_Asset: "",
  Region_District: "", Relationship: "Potential Partner", UAMY_Relevance: "", Link: "", DoD: false, Offtake: "", ...patch,
});
/** The CSS block for one selector, as written. */
const rule = (selector: string) => {
  const start = css.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  return css.slice(start, css.indexOf("}", start));
};

describe("offtake identity avatars", () => {
  it("draws the DLA as a named institution and every undisclosed counterparty anonymously", () => {
    const presented = withPresentationOfftake([]);
    const dla = presented.find(item => item.Business_Name === "Defense Logistics Agency")!;
    expect(offtakeIdentity(dla)).toEqual({ kind: "institution", label: "U.S. government agency" });
    const undisclosed = presented.filter(item => /^Undisclosed/.test(item.Business_Name));
    expect(undisclosed.length).toBe(source.records.length - 1);
    for (const item of undisclosed) expect(offtakeIdentity(item).kind, item.Business_Name).toBe("undisclosed");
  });

  it("never lets a ticker give an undisclosed counterparty a company's artwork", () => {
    const masked = record({ Ticker: "Clarios", Business_Name: "Undisclosed U.S. battery maker" });
    expect(isUndisclosedCounterparty(masked)).toBe(true);
    expect(offtakeIdentity(masked).kind).toBe("undisclosed");
    expect(offtakeIdentity(record({ Business_Name: "" })).kind).toBe("undisclosed");
  });

  it("shows nothing, not a placeholder, for a named company without a verified asset", () => {
    expect(offtakeIdentity(record({ Ticker: "NOLOGO.X", Business_Name: "Example Unlisted Mining" })).kind).toBe("none");
    expect(offtakeSource).not.toContain('"N/A"');
    expect(offtakeSource).not.toContain("offtake-logo");
  });


});


describe("offtake avatar box", () => {
  it("is a fixed square that cannot shrink, with the artwork contained, never cropped", () => {
    const box = rule(".offtake-avatar");
    expect(box).toMatch(/flex:\s*0 0 var\(--avatar-size\)/);
    for (const property of ["width", "min-width", "height", "min-height"]) expect(box).toMatch(new RegExp(`(^|\\s)${property}:\\s*var\\(--avatar-size\\)`));
    expect(box).toMatch(/box-sizing:\s*border-box/);
    expect(box).toMatch(/padding:\s*4px/);
    expect(box).not.toMatch(/radius/);
    const image = rule(".offtake-avatar > img");
    expect(image).toMatch(/object-fit:\s*contain/);
    expect(image).toMatch(/width:\s*100%/);
    expect(image).toMatch(/height:\s*100%/);
    expect(rule(".offtake-avatar.is-light")).toMatch(/border-color/);
  });
});
