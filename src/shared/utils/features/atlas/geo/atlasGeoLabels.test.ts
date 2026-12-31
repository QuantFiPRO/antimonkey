import { describe,expect,it } from "vitest";
import { ATLAS_REGIONS,ATLAS_REGION_BY_ID,ATLAS_SITES } from "../../../../data/atlas/atlas";
import { atlasLayerForSite } from "../atlasStrategy";
import {
PLANE_HEIGHT,
PLANE_WIDTH,
WORLD_VIEW_DROP,
WORLD_VIEW_SOUTH_EDGE_LAT,
WORLD_VIEW_ZOOM,
clampCamera,
estimateTextWidth,
fitBox,
formatLonLat,
lonLatBox,
placeLabels,
pointsBox,
projectLonLat,
relativeZoom,
toScreen,
worldViewCamera,
} from "./atlasGeo";
import { vp } from "./atlasGeoTestFixtures";

describe("labels", () => {
  const opts = { fontSize: 10, gap: 10, markerRadius: 8 };

  it("estimates wider text as wider", () => {
    expect(estimateTextWidth("Thompson Falls", 10)).toBeGreaterThan(estimateTextWidth("BRZ", 10));
    expect(estimateTextWidth("", 10)).toBe(0);
  });

  it("places a label to the right when there is room", () => {
    const [label] = placeLabels([{ id: "a", x: 100, y: 100, text: "Tok", priority: 1 }], [{ id: "a", x: 100, y: 100 }], vp, opts);
    expect(label.side).toBe("right");
    expect(label.anchor).toBe("start");
  });

  it("flips to the left at the viewport's right edge", () => {
    const [label] = placeLabels([{ id: "a", x: 790, y: 100, text: "Hillgrove", priority: 1 }], [], vp, opts);
    expect(label.side).toBe("left");
  });

  it("never overlaps two labels, and lets the higher priority choose first", () => {
    const placed = placeLabels(
      [
        { id: "low", x: 100, y: 100, text: "Galena", priority: 1 },
        { id: "high", x: 100, y: 106, text: "Thompson Falls", priority: 9 },
      ],
      [],
      vp,
      opts,
    );
    const high = placed.find((l) => l.id === "high")!;
    expect(high.side).toBe("right");
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i].box;
        const b = placed[j].box;
        expect(a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0).toBe(false);
      }
    }
  });

  it("leaves a label out when every side is taken", () => {
    const tiny = { width: 30, height: 14 };
    expect(placeLabels([{ id: "a", x: 15, y: 7, text: "Estelle", priority: 1 }], [], tiny, opts)).toEqual([]);
  });

  it("keeps clear of blocked boxes", () => {
    const [label] = placeLabels([{ id: "a", x: 100, y: 100, text: "Tok", priority: 1 }], [], vp, {
      ...opts,
      blocked: [{ x0: 105, y0: 90, x1: 200, y1: 110 }],
    });
    expect(label.side).not.toBe("right");
  });
});

describe("readouts", () => {
  it("prints hemispheres, never signed degrees", () => {
    expect(formatLonLat([-115.338, 47.599])).toBe("47.599° N  115.338° W");
    expect(formatLonLat([151.9, -30.5667], 2)).toBe("30.57° S  151.90° E");
  });
});

describe("the World tab and region frames", () => {
  const drawn = ATLAS_SITES.filter((site) => atlasLayerForSite(site) !== "archive");
  const content = pointsBox(drawn.map((site) => projectLonLat(site.at)));
  const viewports = [
    { width: 1300, height: 850 },
    { width: 1000, height: 600 },
    { width: 1500, height: 820 },
    { width: 760, height: 500 },
    { width: 640, height: 900 },
  ];

  it("opens about 1.2x past the base fit on the panel sizes the page actually gets", () => {
    expect(WORLD_VIEW_ZOOM).toBe(1.2);
    for (const view of viewports.slice(0, 4)) {
      expect(relativeZoom(worldViewCamera(view, content), view), JSON.stringify(view)).toBeCloseTo(1.2, 6);
    }
  });

  it("keeps every drawn site on screen with room for its marker", () => {
    for (const view of viewports) {
      const cam = worldViewCamera(view, content);
      for (const site of drawn) {
        const [x, y] = toScreen(cam, view, projectLonLat(site.at));
        expect(x, `${site.id} in ${JSON.stringify(view)}`).toBeGreaterThanOrEqual(28 - 1e-6);
        expect(x, site.id).toBeLessThanOrEqual(view.width - 28 + 1e-6);
        expect(y, site.id).toBeGreaterThanOrEqual(28 - 1e-6);
        expect(y, site.id).toBeLessThanOrEqual(view.height - 28 + 1e-6);
      }
    }
  });

  it("never opens shallower than the base fit, and stays inside the zoom range", () => {
    for (const view of viewports) {
      const cam = worldViewCamera(view, content);
      expect(relativeZoom(cam, view)).toBeGreaterThanOrEqual(1);
      expect(clampCamera(cam, view)).toEqual(cam);
    }
  });

  it("centres on the plane along an axis that still shows all of it", () => {
    const wide = { width: 2400, height: 600 };
    const cam = worldViewCamera(wide, content);
    expect(cam.cx).toBe(PLANE_WIDTH / 2);
  });

  it("opens with the map lowered, so Antarctica runs off the bottom but its coast stays in view", () => {
    expect(WORLD_VIEW_DROP).toBe(0.08);
    expect(WORLD_VIEW_SOUTH_EDGE_LAT).toBe(-72);
    // Where the whole plane fits vertically, the plain frame would centre it; the
    // World frame instead sits north of centre by WORLD_VIEW_DROP of the view height.
    for (const view of [{ width: 1300, height: 850 }, { width: 1100, height: 700 }]) {
      const cam = worldViewCamera(view, content);
      expect((PLANE_HEIGHT / 2 - cam.cy) * cam.k, JSON.stringify(view)).toBeCloseTo(WORLD_VIEW_DROP * view.height, 6);
    }
    for (const view of viewports) {
      const cam = worldViewCamera(view, content);
      const half = view.height / (2 * cam.k);
      const plain =
        2 * half >= PLANE_HEIGHT ? PLANE_HEIGHT / 2 : Math.min(PLANE_HEIGHT - half, Math.max(half, (content.y0 + content.y1) / 2));
      const [, pole] = toScreen(cam, view, projectLonLat([0, -90]));
      const [, coast] = toScreen(cam, view, projectLonLat([0, -66]));
      const [, edge] = toScreen(cam, view, projectLonLat([0, WORLD_VIEW_SOUTH_EDGE_LAT]));
      // Only ever lowered (camera north), never raised.
      expect(cam.cy, JSON.stringify(view)).toBeLessThanOrEqual(plain + 1e-9);
      // Antarctica's coast is always on screen; lowering never pushes the edge latitude off it
      // (a wide view whose plain frame already crops past it is left as it was).
      expect(coast, JSON.stringify(view)).toBeLessThan(view.height - 12);
      if (cam.cy < plain - 1e-9) expect(edge, JSON.stringify(view)).toBeLessThanOrEqual(view.height + 1e-6);
      // On the panel sizes the page actually gets, the pole runs off the bottom.
      if (view.width > view.height) expect(pole, JSON.stringify(view)).toBeGreaterThan(view.height);
    }
  });

  it("leaves the region frames where they were", () => {
    const view = { width: 1300, height: 850 };
    for (const region of ATLAS_REGIONS) {
      const box = lonLatBox(region.bounds);
      const cam = fitBox(box, view, 36);
      expect(cam.cy, region.id).toBeCloseTo((box.y0 + box.y1) / 2, 9);
    }
  });

  it("frames West US wider than before, with the Montana/Idaho hub and Madero in view", () => {
    const west = ATLAS_REGION_BY_ID.get("western-us")!;
    expect(west.label).toBe("West US");
    const view = { width: 1300, height: 850 };
    const cam = fitBox(lonLatBox(west.bounds), view, 36);
    const before = fitBox(lonLatBox([[-125, 33], [-102, 51]]), view, 36);
    expect(relativeZoom(cam, view)).toBeLessThan(relativeZoom(before, view) * 0.7);
    for (const at of [[-115.338, 47.599], [-111.63, 46.18], [-101.247, 25.447]] as const) {
      const [x, y] = toScreen(cam, view, projectLonLat(at));
      expect(x > 36 && x < view.width - 36 && y > 36 && y < view.height - 36, String(at)).toBe(true);
    }
  });
});
