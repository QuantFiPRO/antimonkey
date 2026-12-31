import catalog from "./uamyPresentationMedia.json";

const assets = import.meta.glob<string>("../../../../assets/uamy/august-2026-*.jpg", { eager: true, query: "?url", import: "default" });
export const UAMY_PRESENTATION_MEDIA = (catalog as { file: string; sites: string[]; caption: string; credit: string; source: string; kind: string; slide: number; asOf: string; sha256: string }[]).map(item => {
  const src = assets[`../../../../assets/uamy/${item.file}`];
  if (!src) throw new Error(`Missing presentation graphic: ${item.file}`);
  return { ...item, src };
});

const projectGraphics: Record<string, string[]> = {
  "Montana Smelter": ["thompson-falls"],
  "Radersburg Mill": ["radersburg"],
  "Madero Smelter": ["madero"],
  "Bear River Zeolite": ["brz-facility", "brz-deposit", "zeolite-uses"],
  "Alaska Operations": ["alaska-map"],
};

export function presentationGraphicsForProject(name: string) {
  const slugs = projectGraphics[name] ?? [];
  return UAMY_PRESENTATION_MEDIA.filter(item => slugs.some(slug => item.file === `august-2026-${slug}.jpg`));
}
