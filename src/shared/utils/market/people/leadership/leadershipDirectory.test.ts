import { describe, expect, it } from "vitest";
import type { LeadershipRecord } from "../../../../support/model/types";
import {
  groupLeadership, isGaryEvans, leadershipGroupOf, leadershipMatches,
} from "./leadershipDirectory";

const person = (id: string, name: string, position = ""): LeadershipRecord => ({
  id, name, position, joined: "Q2 2024", background: "", notes: "",
  created: "", updated: "",
});

describe("Leadership directory", () => {
  it("places Gary first in the board directory, even with an old local group override", () => {
    const gary = person("gary", "Gary C. Evans", "Chairman & CEO");
    const lloyd = person("lloyd", "Lloyd Joseph Bardswich");
    expect(isGaryEvans(gary)).toBe(true);
    expect(leadershipGroupOf(gary, { gary: "Executive Leadership" })).toBe("Board of Directors");
    const groups = groupLeadership([lloyd, gary], {});
    expect(groups[0].title).toBe("Board of Directors");
    expect(groups[0].members.map((member) => member.id)).toEqual(["gary", "lloyd"]);
  });

  it("keeps legacy group overrides and defaults without using tenure as rank", () => {
    const rick = person("rick", "Rick Isaak");
    const shawn = person("shawn", "Shawn Winkler");
    const melissa = person("melissa", "Melissa Pagen");
    expect(leadershipGroupOf(rick, { rick: "Leadership" })).toBe("Executive Leadership");
    expect(leadershipGroupOf(melissa, { melissa: "BRZ / Zeolite Operations" })).toBe("Operations");
    expect(groupLeadership([rick, shawn], {}, "")[1].members.map((member) => member.id))
      .toEqual(["shawn", "rick"]);
  });

  it("filters by name and recorded position", () => {
    const leo = person("leo", "Leo Jackson", "VP Logistics");
    expect(leadershipMatches(leo, "jack")).toBe(true);
    expect(leadershipMatches(leo, "logistics")).toBe(true);
    expect(leadershipMatches(leo, "finance")).toBe(false);
  });
});
