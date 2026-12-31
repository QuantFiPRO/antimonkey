import type { ProjectRecord } from "../../../../support/model/types";

/** Presentation only: retain the immutable source records in PocketBase. */
export function presentProjects(records: ProjectRecord[]): ProjectRecord[] {
  return records.filter(project => project.project_name.trim() !== "Chad Antimony Supply").map(project => ({
    ...project,
    project_name: project.project_name.replace(/\s*\(?USAS\)?\s*$/, "").trim(),
    status: project.status.split(/\n\s*\n\s*\[.*?presentation\]/i)[0].replace(/\s*Sources?:\s*https?:\/\/[\s\S]*$/i, "").trim(),
  }));
}
