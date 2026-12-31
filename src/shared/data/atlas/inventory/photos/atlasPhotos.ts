import type { ProjectRecord } from "../../../../support/model/types";
import type { AtlasSite } from "../../atlas";
import catalog from "./atlasPhotoCatalog.json";
import { UAMY_PRESENTATION_MEDIA } from "../../../filings/presentation/uamyPresentationMedia";

export interface AtlasPhoto { src: string; caption: string; credit: string; source?: string }

/** Operator imagery and explicitly captioned maps; never a generic substitute. */
const bundled: Record<string, AtlasPhoto[]> = {};

const assets = import.meta.glob<string>("../../../../../assets/atlas/research-*.jpg", { eager: true, query: "?url", import: "default" });
for (const item of catalog as { file: string; sites: string[]; caption: string; credit: string; source: string }[]) {
  const src = assets[`../../../../../assets/atlas/${item.file}`];
  if (!src) throw new Error(`Missing atlas image: ${item.file}`);
  for (const id of item.sites) {
    (bundled[id] ??= []).push({ src, caption: item.caption, credit: item.credit, source: item.source });
  }
}
for (const graphic of UAMY_PRESENTATION_MEDIA) {
  for (const id of graphic.sites) (bundled[id] ??= []).push({ src: graphic.src, caption: graphic.caption, credit: graphic.credit, source: graphic.source });
}
export const ATLAS_PHOTOS: Readonly<Record<string, readonly AtlasPhoto[]>> = bundled;

const PROJECT_NAMES: Readonly<Record<string, readonly string[]>> = {
  "thompson-falls": ["Montana Smelter", "Thompson Falls Smelter"],
  "stibnite-hill": ["Montana Mining", "Stibnite Hill"],
  madero: ["Madero Smelter"],
  "bear-river-zeolite": ["Bear River Zeolite"],
  "bolivia-hydromet": ["Bolivia Hydromet Facility"],
  "radersburg-mill": ["Radersburg Mill", "Radersburg Critical Minerals Mill"],
  fostung: ["Fostung"],
  "sudbury-cobalt": ["Iron Mask Cobalt", "Sudbury Basin Cobalt Project"],
  "antimony-jv": ["Idaho Hydromet JV (USAS)", "Idaho Hydromet JV", "Antimony JV Facility"],
};
const key = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

export function photosForAtlasSite(site: AtlasSite, projects: readonly ProjectRecord[], pictureUrl: (project: ProjectRecord) => string | null): AtlasPhoto[] {
  const names = new Set([site.name, ...(PROJECT_NAMES[site.id] ?? [])].map(key));
  const photos = site.operator === "uamy" ? projects.flatMap((project) => {
    if (!names.has(key(project.project_name))) return [];
    const src = pictureUrl(project);
    return src ? [{ src, caption: project.project_name, credit: "US Antimony · Projects" }] : [];
  }) : [];
  return [...photos, ...(ATLAS_PHOTOS[site.id] ?? [])];
}
