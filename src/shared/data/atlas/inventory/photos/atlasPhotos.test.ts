import { describe, expect, it } from "vitest";
import { ATLAS_SITE_BY_ID } from "../../atlas";
import { ATLAS_PHOTOS, photosForAtlasSite } from "./atlasPhotos";
import type { ProjectRecord } from "../../../../support/model/types";

const project = (project_name: string): ProjectRecord => ({
  id: "photo", collectionId: "projects", collectionName: "projects", project_name,
  picture: "site.jpg", location: "", phase: "", status: "", percent_complete: 0,
  capacity_size: "", target_completion: "", created: "", updated: "",
});

describe("Atlas site photos", () => {
  it("reuses the Montana Smelter photo at Thompson Falls through the supplied data provider", () => {
    const photos = photosForAtlasSite(ATLAS_SITE_BY_ID.get("thompson-falls")!, [project("Montana Smelter")], p => `/public/${p.id}/${p.picture}`);
    expect(photos[0]).toEqual({ src: "/public/photo/site.jpg", caption: "Montana Smelter", credit: "US Antimony · Projects" });
    expect(photos.slice(1)).toEqual(ATLAS_PHOTOS["thompson-falls"] ?? []);
  });

  it("does not substitute an unrelated project photo when the selected site has none", () => {
    expect(photosForAtlasSite(ATLAS_SITE_BY_ID.get("wild-cattle-creek")!, [project("Montana Smelter")], () => "photo.jpg")).toEqual(ATLAS_PHOTOS["wild-cattle-creek"] ?? []);
    expect(photosForAtlasSite(ATLAS_SITE_BY_ID.get("dallas-hq")!, [project("Montana Smelter")], () => "photo.jpg")).toEqual([]);
    expect(photosForAtlasSite(ATLAS_SITE_BY_ID.get("thompson-falls")!, [project("Montana Smelter")], () => null)).toEqual(ATLAS_PHOTOS["thompson-falls"] ?? []);
  });

  it("keeps bundled operator photos linked to real sites and credited to their primary sources", () => {
    for (const [id, photos] of Object.entries(ATLAS_PHOTOS)) {
      expect(ATLAS_SITE_BY_ID.has(id)).toBe(true);
      for (const photo of photos) {
        expect(photo.src).toMatch(/\.jpg/);
        expect(photo.source).toMatch(/^https:\/\//);
        expect(photo.credit).not.toBe("");
      }
    }
    expect(photosForAtlasSite(ATLAS_SITE_BY_ID.get("hillgrove")!, [], () => null)).toEqual(ATLAS_PHOTOS.hillgrove ?? []);
  });


});
