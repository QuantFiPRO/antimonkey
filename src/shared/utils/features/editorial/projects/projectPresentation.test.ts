import { describe, expect, it } from "vitest";
import { presentProjects } from "./projectPresentation";
import type { ProjectRecord } from "../../../../support/model/types";

describe("project presentation", () => {
  it("removes supply routes and source commentary without mutating source records or operational status", () => {
    const project = { id: "idaho", project_name: "Idaho Hydromet JV (USAS)", status: "Permits pending.\n\n[August 12, 2026 presentation]\nDated source commentary. Sources: https://example.com" } as ProjectRecord;
    const result = presentProjects([project, { ...project, id: "chad", project_name: "Chad Antimony Supply" }]);
    expect(result).toHaveLength(1);
    expect(result[0].project_name).toBe("Idaho Hydromet JV");
    expect(result[0].status).toBe("Permits pending.");
    expect(project.status).toContain("Dated source commentary");
  });
});
