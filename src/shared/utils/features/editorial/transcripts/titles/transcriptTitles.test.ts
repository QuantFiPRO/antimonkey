import { describe, expect, it } from "vitest";
import { transcriptTitle } from "./transcriptTitles";
import { transcriptShortDateLabel } from "../dates/transcriptDays";

describe("transcript list titles", () => {
  it("uses a record's approved short name, or its own title tidied", () => {
    expect(transcriptTitle({ id: "arz7ozxw73awt1i", title: "Indefinite Delivery and Indefinite Quantity (IDIQ) Solicitation" })).toBe("IDIQ Solicitation");
    expect(transcriptTitle({ id: "other", title: "\nBloomberg JV USAS UAMY  Interview\r\n" })).toBe("Bloomberg JV USAS UAMY Interview");
  });

  it("writes the phone date as MM/DD/YY on the Eastern day", () => {
    expect(transcriptShortDateLabel("2026-11-12 12:00:00.000Z")).toBe("11/12/26");
    expect(transcriptShortDateLabel("not a date")).toBe("");
  });
});
