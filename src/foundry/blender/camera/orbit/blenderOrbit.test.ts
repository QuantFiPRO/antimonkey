import { describe,expect,it } from "vitest";
import { PerspectiveCamera,Quaternion,Raycaster,Vector2,Vector3 } from "three";
import manifest from "../../../assets/thompson-falls-v13.manifest.json";
import { BLENDER_CAMERA,projectBlenderAnchor,setPhotoCamera,HERO_CAMERA } from "../blenderCamera";
import { clearsTerrain,DOLLY,dollyRadius,dollySettled,dollySpring,easeOrbit,isPhotoStation,northHeading,ORBIT,orbitPlanPose,orbitPoseBetween,orbitTerrainHeight,orbitUp,photoOrbitBase,planOrbit,spherical,stationPose } from "./blenderOrbit";
import cameraRigSourceEntry from "../../scene/BlenderFoundryScene.tsx?raw";
import cameraRigSourcePart1 from "../BlenderCameraRig.tsx?raw";
import experienceSourceEntry from "../../../ui/screens/FoundryExperience.tsx?raw";
import experienceSourcePart1 from "../../../ui/status/readouts/FoundryReadouts.tsx?raw";



const cameraRigSource = [cameraRigSourceEntry, cameraRigSourcePart1].join("\n");
const experienceSource = [experienceSourceEntry, experienceSourcePart1].join("\n");
const target = new Vector3(...HERO_CAMERA.target), photo = new Vector3(...HERO_CAMERA.position);
const frame = { target, radius: photo.distanceTo(target) }, base = photoOrbitBase();
const photoUp = new Vector3(0, 1, 0).applyQuaternion(new Quaternion(...(HERO_CAMERA.quaternion as [number, number, number, number])));
function cameraAt(station: number) {
  const pose = stationPose(frame, base, station), camera = new PerspectiveCamera(HERO_CAMERA.verticalFovDegrees, 1440 / 800, .5, 2400);
  camera.position.copy(pose.position); camera.up.copy(orbitUp(photoUp, base, pose.azimuth)); camera.lookAt(target); camera.updateMatrixWorld(true);
  return { camera, pose };
}

describe("controlled aerial orbit", () => {
  it("keeps the owner's photograph pose as station 0 and returns to it exactly", () => {
    const zero = stationPose(frame, base, 0);
    zero.position.toArray().forEach((value, i) => expect(value).toBeCloseTo(HERO_CAMERA.position[i], 6));
    expect(orbitUp(photoUp, base, base.azimuth).distanceTo(photoUp)).toBeLessThan(1e-6);
    // Reset is the exact manifest pose, roll included (setPhotoCamera with resetPose).
    const camera = new PerspectiveCamera();
    setPhotoCamera(camera, HERO_CAMERA, 1440, 800, true);
    expect(camera.quaternion.toArray()).toEqual(HERO_CAMERA.quaternion);
    expect(cameraRigSource).toContain("setPhotoCamera(view, photo, size.width, size.height, true)");
    expect(experienceSource).toContain("const resetView = useCallback(() => { setOrbit(0); resetCamera(value => value + 1); }, []);");
  });
  it("orbits in fixed 45° increments around the facility focus at the current zoom distance", () => {
    for (const station of [-4, -3, -2, -1, 1, 2, 3, 4]) {
      const pose = stationPose(frame, base, station), polar = spherical(pose.position, target);
      expect(polar.radius).toBeCloseTo(frame.radius, 6);
      expect(pose.azimuth - base.azimuth).toBeCloseTo(station * ORBIT.stepDegrees * Math.PI / 180, 9);
      expect(stationPose(frame, base, station)).toEqual(pose);
      // Never below the photograph's elevation; never free flight above the cap.
      expect(pose.elevation).toBeGreaterThanOrEqual(base.elevation - 1e-9);
      expect(pose.elevation).toBeLessThanOrEqual(ORBIT.maxElevationDegrees * Math.PI / 180 + 1e-9);
      expect(clearsTerrain(pose.position, target), `station ${station}`).toBe(true);
    }
    // A full turn comes back to the photograph azimuth.
    expect(Math.cos(stationPose(frame, base, 8).azimuth - base.azimuth)).toBeCloseTo(1, 9);
  });
  it("moves continuously between stations, including into and out of the photograph station", () => {
    for (const r of [frame.radius, frame.radius * .42, frame.radius * 1.4]) {
      const local = { target, radius: r };
      // Repeated clicks retarget from the current pose; a multi-station request is faster, never a jump.
      for (const [from, to] of [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 2], [2, 3], [-3, -4], [3, 4], [4, 8]]) {
        const start = stationPose(local, base, from), plan = planOrbit(local, base, start, to);
        let previous = orbitPlanPose(local, plan, 0);
        expect(previous.position.distanceTo(start.position), `${from}->${to} start`).toBeLessThan(1e-6);
        // 1.5 s at 60 fps: an eased move, never a jump. Cubic easing peaks at 3x the mean frame step;
        // the first and last frames must be near-still (a per-frame clamp produced 11-29 m jumps there).
        const steps: number[] = [];
        for (let frameIndex = 1; frameIndex <= 90; frameIndex++) {
          const pose = orbitPlanPose(local, plan, frameIndex / 90);
          steps.push(pose.position.distanceTo(previous.position));
          previous = pose;
        }
        const mean = steps.reduce((sum, step) => sum + step, 0) / steps.length;
        expect(Math.max(...steps), `${from}->${to} r=${r.toFixed(0)}`).toBeLessThan(mean * 3.3);
        expect(steps[0], `${from}->${to} first frame`).toBeLessThan(mean * .1);
        expect(steps[steps.length - 1], `${from}->${to} last frame`).toBeLessThan(mean * .1);
        expect(previous.position.distanceTo(stationPose(local, base, to).position), `${from}->${to} end`).toBeLessThan(1e-6);
      }
    }
  });
  it("never cuts through terrain or canopy between stations and decelerates into each stop", () => {
    for (const [from, to] of [[0, 1], [0, -1], [1, 2], [-1, -2], [2, 3], [-3, -4], [3, 4]]) {
      const start = stationPose(frame, base, from), plan = planOrbit(frame, base, start, to);
      // The photograph station is the owner's chosen pose; frames near either end inherit their
      // station. Through the middle of the move (eased 10-90 %) the camera clears terrain and
      // canopy (sampled-plan tolerance 3 m).
      for (let t = .3; t <= .7; t += .02) {
        const pose = orbitPlanPose(frame, plan, t);
        expect(pose.position.y - orbitTerrainHeight(pose.position.x, pose.position.z), `${from}->${to} t=${t.toFixed(2)}`).toBeGreaterThanOrEqual(ORBIT.cameraClearance - 3);
      }
      expect(orbitPoseBetween(frame, base, start, to, 1)).toEqual(stationPose(frame, base, to));
    }
    expect(easeOrbit(0)).toBe(0); expect(easeOrbit(1)).toBe(1);
    expect(easeOrbit(.02) - easeOrbit(0)).toBeLessThan(.001); expect(easeOrbit(1) - easeOrbit(.98)).toBeLessThan(.001);
    for (let t = 0; t < 1; t += .05) expect(easeOrbit(t + .05)).toBeGreaterThanOrEqual(easeOrbit(t));
    // A whole turn lands exactly on the photograph pose and its roll.
    expect(isPhotoStation(8) && isPhotoStation(-8) && !isPhotoStation(4)).toBe(true);
    expect(stationPose(frame, base, 8).elevation).toBe(base.elevation);
    expect(orbitUp(photoUp, base, base.azimuth + 2 * Math.PI).distanceTo(photoUp)).toBeLessThan(1e-6);
  });
  it("keeps picking and map-pinned overlays aligned with the orbiting camera", () => {
    for (const station of [0, 2, -3, 4]) {
      const { camera } = cameraAt(station);
      const anchor = new Vector3(...manifest.anchors.expansionRidge), screen = projectBlenderAnchor(anchor.toArray(), camera, 1440, 800);
      const ndc = anchor.clone().project(camera);
      expect(screen.left).toBeCloseTo((ndc.x + 1) * 720, 6); expect(screen.top).toBeCloseTo((1 - ndc.y) * 400, 6);
      // The click ray through the overlay's pixel passes through the anchored world point.
      const ray = new Raycaster(); ray.setFromCamera(new Vector2(screen.left / 720 - 1, 1 - screen.top / 400), camera);
      expect(ray.ray.distanceToPoint(anchor), `station ${station}`).toBeLessThan(.05);
    }
  });
  it("offers quiet edge controls and keyboard alternatives, with reduced motion jumping straight to the station", () => {
    expect(experienceSource).toContain('aria-label="Orbit the view left around the facility (Q)"');
    expect(experienceSource).toContain('aria-label="Orbit the view right around the facility (E)"');
    expect(experienceSource).toMatch(/key === "q" \|\| key === "\["/); expect(experienceSource).toMatch(/key === "e" \|\| key === "\]"/);
    expect(cameraRigSource).toContain("const t = reduced ? 1 : elapsed / ORBIT.durationMs;");
    expect(cameraRigSource).toContain("controller.enableRotate = false;");
    expect(cameraRigSource).not.toMatch(/autoRotate\s*=\s*true/);
  });
});

describe("V14 forward/back steps and compass", () => {
  const min = frame.radius * .42, max = frame.radius * 1.4;
  it("steps closer along the sight line and back without nearing the slope behind the camera", () => {
    expect(dollyRadius(frame.radius, 1, min, max, photo, target)).toBeCloseTo(frame.radius * DOLLY.factor, 6);
    // Forward clamps at the zoom limit.
    expect(dollyRadius(min * 1.05, 1, min, max, photo, target)).toBe(min);
    for (const station of [0, 1, 2, 3, 4, -1, -2, -3]) {
      const pose = stationPose(frame, base, station), away = pose.position.clone().sub(target).normalize();
      let radius = frame.radius;
      for (let k = 0; k < 4; k++) {
        const next = dollyRadius(radius, -1, min, max, target.clone().addScaledVector(away, radius), target);
        expect(next).toBeGreaterThanOrEqual(radius); expect(next).toBeLessThanOrEqual(max);
        const at = target.clone().addScaledVector(away, next);
        if (next > radius) expect(at.y - orbitTerrainHeight(at.x, at.z), `station ${station} step ${k}`).toBeGreaterThanOrEqual(DOLLY.minHeight - 1e-6);
        radius = next;
      }
    }
  });
  it("chains repeated presses from the pending destination and keeps the camera's speed", () => {
    expect(cameraRigSource).toContain("const base = dollying.current ? dollying.current.to : radius;");
    expect(cameraRigSource).toContain("dollying.current = { to, velocity: dollying.current?.velocity ?? 0 };");
    expect(cameraRigSource).toContain("const next = reduced ? { radius: pending.to, velocity: 0 } : dollySpring(");
    expect(cameraRigSource).toContain("stopInertia(controller);");
    // Critically damped: starts from rest, settles without overshoot well inside the orbit duration.
    let state = { radius: 400, velocity: 0 }, t = 0, overshoot = 0;
    const speeds: number[] = [];
    while (t < ORBIT.durationMs / 1000 && !dollySettled(state.radius, state.velocity, 312)) { state = dollySpring(state.radius, state.velocity, 312, 1 / 60); t += 1 / 60; overshoot = Math.max(overshoot, 312 - state.radius); speeds.push(Math.abs(state.velocity)); }
    expect(t).toBeLessThan(1.1); expect(overshoot).toBeLessThan(.05);
    // Starts from rest: the first frame moves at well under the peak speed.
    expect(speeds[0]).toBeLessThan(Math.max(...speeds) / 2);
    // A second press mid-flight keeps the motion going (no stop-and-restart).
    const mid = dollySpring(dollySpring(400, 0, 312, .2).radius, dollySpring(400, 0, 312, .2).velocity, 243, 1 / 60);
    expect(Math.abs(mid.velocity)).toBeGreaterThan(10);
  });
  it("relies on OrbitControls' private inertia fields, which this three.js still has", async () => {
    const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");
    const { PerspectiveCamera } = await import("three");
    const controller = new OrbitControls(new PerspectiveCamera(), { addEventListener() {}, removeEventListener() {}, style: {}, ownerDocument: { addEventListener() {}, removeEventListener() {} }, getRootNode() { return { addEventListener() {}, removeEventListener() {} }; } } as never) as unknown as Record<string, unknown>;
    for (const field of ["_sphericalDelta", "_panOffset", "_scale"]) expect(controller, field).toHaveProperty(field);
    expect(cameraRigSource).toContain("useEffect(() => { const controller = controls.current; if (controller) { stopInertia(controller); controller.enableDamping = !reduced; } }, [reduced]);");
  });
  it("reports where north lies on the dial: up when looking north, right when looking west", () => {
    expect(northHeading(new Vector3(0, -.3, -1))).toBeCloseTo(0, 6);
    expect(northHeading(new Vector3(-1, -.3, 0))).toBeCloseTo(90, 6);
    expect(Math.abs(northHeading(new Vector3(0, -.3, 1)))).toBeCloseTo(180, 6);
    // The photograph looks west-south-west: north sits behind the right shoulder.
    const heading = northHeading(target.clone().sub(photo));
    expect(heading).toBeGreaterThan(100); expect(heading).toBeLessThan(135);
  });
  it("keeps every station far enough from terrain for the raised near plane", () => {
    for (const station of [0, 1, 2, 3, 4, -1, -2, -3]) {
      for (const radius of [frame.radius, min]) {
        const at = stationPose({ target, radius }, base, station).position;
        expect(at.y - orbitTerrainHeight(at.x, at.z), `station ${station} r ${radius.toFixed(0)}`).toBeGreaterThan(BLENDER_CAMERA.near * 4);
      }
    }
  });
});
