export const sorted = (keys) => [...keys].sort();

const PRIVATE = {
  collectionName: "uamy_private",
  expand: { owner: { email: "owner@example.com" } },
  created: "2026-01-01 00:00:00.000Z",
  updated: "2026-01-02 00:00:00.000Z",
  notes: "PRIVATE-NOTE do not publish",
  description: "PRIVATE-DESCRIPTION",
  internal_flag: true,
  premium: true,
  analyst_report: "PRIVATE-ANALYST-REPORT",
  checklist: ["PRIVATE-CHECKLIST"],
  source_path: "C:\\Users\\someone\\AppData\\Roaming\\antimonkey\\private.sqlite3",
  file_path: "/home/someone/pb_data/storage/x",
  datetime: "2026-01-01T00:00:00Z",
  target_completion: "Q4 2027",
};

export const transcriptRecord = { ...PRIVATE, id: "t1", collectionId: "ctr", title: "Q2 call", text: "Q2 2026", type: "Audio", date: "2026-08-11", length: 7200, transcript: "<p>body</p>" };

export const projectRecord = { ...PRIVATE, id: "p1", collectionId: "cpr", project_name: "Smelter", location: "Montana", phase: "Operational", status: "Running", percent_complete: 80, capacity_size: "2 kt", picture: "thompson falls.jfif" };

export const eventRecord = { ...PRIVATE, id: "e1", collectionId: "cev", event: "Q2 earnings", date: "2026-08-11 13:00:00.000Z", type: "earnings", image: "shot.png", details: "Source: NYSE Facebook. Longer caption.", notes: "Public calendar note" };
