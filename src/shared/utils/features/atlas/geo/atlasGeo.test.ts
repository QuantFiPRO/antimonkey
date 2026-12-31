import { vp,close } from "./atlasGeoTestFixtures";
import { describe,expect,it } from "vitest";
import { ATLAS_REGIONS,ATLAS_SITES,isHomeSite } from "../../../../data/atlas/atlas";
import {
PLANE_HEIGHT,
PLANE_WIDTH,
MAX_ZOOM,
WORLD_FILL,
MIN_ZOOM,
arcPath,
baseZoom,
cameraRevealing,
clampCamera,
clusterByDistance,
fitBox,
flightPath,
invertPoint,
lonLatBox,
projectLonLat,
relativeZoom,
spiderOffsets,
toPlane,
toScreen,
worldCamera,
zoomAround,
type Camera,
} from "./atlasGeo";




describe("the Atlas plane", () => {
  it("fits the whole sphere into the plane", () => {
    const [x, y] = projectLonLat([0, 0]);
    expect(close(x, PLANE_WIDTH / 2, 1e-3) && close(y, PLANE_HEIGHT / 2, 1e-3)).toBe(true);
    for (const site of ATLAS_SITES) {
      const [px, py] = projectLonLat(site.at);
      expect(px >= 0 && px <= PLANE_WIDTH && py >= 0 && py <= PLANE_HEIGHT, site.id).toBe(true);
    }
  });

  it("inverts a projected point back to where it came from", () => {
    const back = invertPoint(projectLonLat([-115.338, 47.599]))!;
    expect(close(back[0], -115.338, 1e-6) && close(back[1], 47.599, 1e-6)).toBe(true);
    expect(invertPoint([-50, -50])).toBeNull();
  });

  it("frames each region around every site in it", () => {
    for (const region of ATLAS_REGIONS) {
      const box = lonLatBox(region.bounds);
      for (const site of ATLAS_SITES.filter((s) => s.region === region.id)) {
        const [x, y] = projectLonLat(site.at);
        expect(x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1, `${site.id} in ${region.id}`).toBe(true);
      }
    }
  });
});

describe("the camera", () => {
  it("pans the least distance that brings a point inside the margin, and leaves a visible one alone", () => {
    const cam: Camera = { cx: PLANE_WIDTH / 2, cy: PLANE_HEIGHT / 2, k: baseZoom(vp) * 6 };
    const inside = toPlane(cam, vp, [400, 300]);
    expect(cameraRevealing(cam, vp, inside, 48)).toBe(cam);
    // A point 30 px past the right edge (the rail just opened over it) ends exactly 48 px inside.
    const past = toPlane(cam, vp, [vp.width + 30, 300]);
    const moved = cameraRevealing(cam, vp, past, 48);
    const [sx, sy] = toScreen(moved, vp, past);
    expect(close(sx, vp.width - 48, 1e-6) && close(sy, 300, 1e-6)).toBe(true);
    expect(moved.k).toBe(cam.k);
    const corner = toPlane(cam, vp, [-10, -20]);
    const [cx, cy] = toScreen(cameraRevealing(cam, vp, corner, 48), vp, corner);
    expect(close(cx, 48, 1e-6) && close(cy, 48, 1e-6)).toBe(true);
  });

  it("opens on the whole world at relative zoom 1", () => {
    const cam = worldCamera(vp);
    expect(relativeZoom(cam, vp)).toBe(1);
    expect(toScreen(cam, vp, [PLANE_WIDTH / 2, PLANE_HEIGHT / 2])).toEqual([vp.width / 2, vp.height / 2]);
  });

  it("opens the world with a little air around the globe", () => {
    const tall = { width: 1200, height: 800 };
    const cam = worldCamera(tall);
    const [, y0] = toScreen(cam, tall, [0, 0]);
    const [, y1] = toScreen(cam, tall, [PLANE_WIDTH, PLANE_HEIGHT]);
    expect(WORLD_FILL).toBeLessThan(1);
    expect(y1 - y0).toBeGreaterThan(tall.height * 0.65);
    expect(y1 - y0).toBeLessThan(tall.height);
    for (const site of ATLAS_SITES.filter(isHomeSite)) {
      const [x, y] = toScreen(cam, tall, projectLonLat(site.at));
      expect(x, site.id).toBeGreaterThan(12);
      expect(x, site.id).toBeLessThan(tall.width - 12);
      expect(y, site.id).toBeGreaterThan(12);
      expect(y, site.id).toBeLessThan(tall.height - 12);
    }
  });

  it("maps screen and plane back and forth exactly", () => {
    const cam: Camera = { cx: 300, cy: 140, k: 3.7 };
    const [x, y] = toPlane(cam, vp, toScreen(cam, vp, [212.5, 97.25]));
    expect(close(x, 212.5) && close(y, 97.25)).toBe(true);
  });

  it("keeps the point under the pointer still while zooming", () => {
    const cam = worldCamera(vp);
    const anchor = [610, 220] as const;
    const before = toPlane(cam, vp, anchor);
    const zoomed = zoomAround(cam, vp, anchor, 3);
    const after = toPlane(zoomed, vp, anchor);
    expect(close(before[0], after[0]) && close(before[1], after[1])).toBe(true);
    expect(relativeZoom(zoomed, vp)).toBeCloseTo(3, 9);
  });

  it("clamps zoom to its range and the centre to the map", () => {
    const base = baseZoom(vp);
    expect(clampCamera({ cx: -50, cy: 9999, k: base * 1000 }, vp)).toEqual({ cx: 0, cy: PLANE_HEIGHT, k: base * MAX_ZOOM });
    expect(clampCamera({ cx: 10, cy: 10, k: 0 }, vp).k).toBe(base * MIN_ZOOM);
  });

  it("fits a box inside the viewport with its padding", () => {
    const box = lonLatBox(ATLAS_REGIONS[0].bounds);
    const cam = fitBox(box, vp, 36);
    const [x0, y0] = toScreen(cam, vp, [box.x0, box.y0]);
    const [x1, y1] = toScreen(cam, vp, [box.x1, box.y1]);
    expect(x0).toBeGreaterThanOrEqual(36 - 1e-6);
    expect(y0).toBeGreaterThanOrEqual(36 - 1e-6);
    expect(x1).toBeLessThanOrEqual(vp.width - 36 + 1e-6);
    expect(y1).toBeLessThanOrEqual(vp.height - 36 + 1e-6);
    // One side of the box meets its padding: the fit is as tight as allowed.
    expect(Math.min(x0 - 36, y0 - 36, vp.width - 36 - x1, vp.height - 36 - y1)).toBeCloseTo(0, 6);
  });

  it("flies from start to end, pulling out on a long move", () => {
    const from = { cx: 150, cy: 120, k: baseZoom(vp) * 12 };
    const to = { cx: 850, cy: 380, k: baseZoom(vp) * 10 };
    const path = flightPath(from, to, vp);
    expect(path.at(0)).toEqual(from);
    expect(path.at(1)).toEqual(to);
    expect(path.at(0.5).k).toBeLessThan(Math.min(from.k, to.k));
    expect(path.duration).toBeGreaterThanOrEqual(320);
    expect(path.duration).toBeLessThanOrEqual(1400);
  });

  it("zooms in place when the centre does not move", () => {
    const from = { cx: 400, cy: 200, k: 1 };
    const to = { cx: 400, cy: 200, k: 8 };
    const mid = flightPath(from, to, vp).at(0.5);
    expect(mid.cx).toBe(400);
    expect(mid.k).toBeCloseTo(Math.sqrt(8), 6);
  });
});

describe("marker layout", () => {
  it("matches exhaustive distance components across cell boundaries and negative coordinates", () => {
    let seed = 572;
    const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const points = Array.from({ length: 350 }, (_, i) => ({ id: `${i}`, x: random() * 1000 - 500, y: random() * 800 - 400 }));
    for (const threshold of [1, 16, 50]) {
      const visited = new Set<number>();
      const expected: string[][] = [];
      for (let first = 0; first < points.length; first++) {
        if (visited.has(first)) continue;
        const component = new Set<number>([first]);
        const pending = [first];
        visited.add(first);
        while (pending.length) {
          const i = pending.pop()!;
          for (let j = 0; j < points.length; j++) {
            if (visited.has(j)) continue;
            if (Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y) < threshold) {
              visited.add(j); component.add(j); pending.push(j);
            }
          }
        }
        expected.push(points.filter((_, index) => component.has(index)).map(point => point.id));
      }
      expect(clusterByDistance(points, threshold)).toEqual(expected);
    }
    expect(clusterByDistance([{ id: "a", x: -16, y: 0 }, { id: "b", x: 0, y: 0 }], 16)).toEqual([["a"], ["b"]]);
  });

  it("chains neighbours into one group, in input order", () => {
    const groups = clusterByDistance(
      [
        { id: "a", x: 0, y: 0 },
        { id: "far", x: 200, y: 0 },
        { id: "b", x: 12, y: 0 },
        { id: "c", x: 24, y: 0 },
      ],
      16,
    );
    expect(groups).toEqual([["a", "b", "c"], ["far"]]);
  });

  it("fans a group out with room between every marker", () => {
    expect(spiderOffsets(1)).toEqual([[0, 0]]);
    const pair = spiderOffsets(2);
    expect(close(pair[0][1], 0) && close(pair[1][1], 0)).toBe(true);
    for (const n of [2, 3, 4, 5, 6]) {
      const ring = spiderOffsets(n, 20);
      expect(ring).toHaveLength(n);
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          expect(Math.hypot(ring[i][0] - ring[j][0], ring[i][1] - ring[j][1]), `${n}: ${i}-${j}`).toBeGreaterThan(15);
        }
      }
    }
  });

  it("bows a flow to the left of its direction of travel", () => {
    // Travelling east (y down), left is up: the control point sits above the chord.
    const d = arcPath([0, 100], [100, 100]);
    const control = d.match(/Q(-?[\d.]+) (-?[\d.]+)/)!;
    expect(Number(control[2])).toBeLessThan(100);
  });
});
