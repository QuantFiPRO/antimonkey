import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { BLENDER_CAMERA, clampPhotoPan, photoVerticalFov, projectBlenderAnchor, setPhotoCamera } from "./blenderCamera";
import manifest from "../../assets/thompson-falls-v13.manifest.json";

describe("photograph-calibrated Foundry camera", () => {
  it("uses the supplied front aerial camera, never the old overhead or hero", () => {
    expect(manifest.camera.source).toContain("frontAirialWithWater");
    expect(manifest.camera.source).toContain("V7_QA_Camera_Oblique");
    const camera = new PerspectiveCamera();
    setPhotoCamera(camera, manifest.camera, 1907, 998, true);
    expect(camera.position.toArray()).toEqual(manifest.camera.position);
    expect(camera.quaternion.toArray()).toEqual(manifest.camera.quaternion);
    const forward = camera.getWorldDirection(new Vector3());
    expect(forward.y).toBeLessThan(-0.1);
    expect(forward.y).toBeGreaterThan(-0.75);
    expect(camera.position.y).toBeGreaterThan(50);
  });
  it("projects the selected photograph target into the same camera as the overlays", () => {
    const camera = new PerspectiveCamera();
    setPhotoCamera(camera, manifest.camera, 1440, 800, true);
    const center = projectBlenderAnchor(manifest.camera.target, camera, 1440, 800);
    expect(center.visible).toBe(true);
    expect(center.left).toBeCloseTo(720, 2);
    expect(center.top).toBeCloseTo(400, 2);
    expect(projectBlenderAnchor(manifest.anchors.capacity, camera, 1440, 800).visible).toBe(true);
    const behind = camera.position.clone().sub(camera.getWorldDirection(new Vector3()).multiplyScalar(20));
    expect(projectBlenderAnchor(behind.toArray(), camera, 1440, 800).visible).toBe(false);
  });
  it("resizes projection while preserving a user's camera position and rotation", () => {
    const camera = new PerspectiveCamera();
    setPhotoCamera(camera, manifest.camera, 1907, 998, true);
    camera.position.add(new Vector3(10, 2, -6));
    const position = camera.position.clone(), rotation = camera.quaternion.clone();
    setPhotoCamera(camera, manifest.camera, 600, 900, false);
    expect(camera.position.equals(position)).toBe(true);
    expect(camera.quaternion.equals(rotation)).toBe(true);
    expect(camera.aspect).toBeCloseTo(2 / 3);
    expect(camera.fov).toBeGreaterThan(manifest.camera.verticalFovDegrees);
    expect(camera.fov).toBeLessThanOrEqual(BLENDER_CAMERA.maximumVerticalFov);
    expect(photoVerticalFov(manifest.camera, 0, 0)).toBe(manifest.camera.verticalFovDegrees);
  });
  it("clamps pan without changing the eye-target direction", () => {
    const origin = new Vector3(...manifest.camera.target);
    const target = origin.clone().add(new Vector3(100, 10, -15));
    const position = new Vector3(...manifest.camera.position).add(target.clone().sub(origin));
    const direction = position.clone().sub(target);
    clampPhotoPan(position, target, origin);
    expect(target.distanceTo(origin)).toBeCloseTo(BLENDER_CAMERA.panLimitMetres, 5);
    expect(position.clone().sub(target).distanceTo(direction)).toBeLessThan(1e-8);
  });
});
