import { PerspectiveCamera, Quaternion, Vector3, type Camera } from "three";

export interface PhotoCamera {
  source: string;
  position: readonly number[];
  quaternion: readonly number[];
  target: readonly number[];
  verticalFovDegrees: number;
  aspect: number;
}
export interface ScreenAnchor { left: number; top: number; visible: boolean }
export interface SceneProjection { capacity: ScreenAnchor; commissioning: ScreenAnchor }

/**
 * V15 opening view. The manifest pose was a V7 QA approximation of `frontAirialWithWater.png`
 * (9.7 deg elevation, ~430 m out) that showed too much of the upper slope. This one is fitted to
 * the photograph (USAC process building + upper-slope hut, 8.5 px RMS; see
 * references/thompson-falls/blender-v15/analysis/front-camera-fit.json): ~16.7 deg down, ~355 m
 * from the plant, re-aimed at the plant's centre and 1.14x tighter than the photo's field of view.
 * V16 (owner request: "about two zoom steps closer"): the same direction, roll and field of view,
 * moved along the sight line to 0.88 of that distance (~312 m), about two mouse-wheel steps of
 * the view's zoom (0.95 each). The whole expansion, roof included, stays in the opening frame.
 */
export const PHOTO_FIT_POSITION = [300.5661, 105.995, -199.4916] as const;
export const HERO_ZOOM = 0.88;
export const HERO_CAMERA: PhotoCamera = {
  source: "frontAirialWithWater.png / V15 photo-fitted camera (USAC process building, upper-slope hut), V16 0.88x closer",
  position: [263.7267, 93.7316, -182.0701],
  quaternion: [-0.056617, 0.837545, 0.136474, 0.526011],
  target: [-6.4288, 3.8, -54.3128],
  verticalFovDegrees: 16.6025,
  aspect: 1907 / 998,
};

/** Photo-calibrated pose lives in the exported manifest. Only framing and user
 * navigation bounds belong here. No automatic orbit or overhead conversion. */
/** Distance of the V15 photo-fitted pose from its target: the zoom limits stay anchored to it, so
 * moving the opening view closer (V16) leaves the reader's navigation range unchanged. */
export const PHOTO_FIT_DISTANCE = Math.hypot(PHOTO_FIT_POSITION[0] - HERO_CAMERA.target[0], PHOTO_FIT_POSITION[1] - HERO_CAMERA.target[1], PHOTO_FIT_POSITION[2] - HERO_CAMERA.target[2]);
export const BLENDER_CAMERA = {
  /** Depth precision at the plant (~430 m) scales with the near plane: 2.5 m resolves ~5 mm
   * where 0.5 m resolved ~2 cm. The camera stays well clear of the canopy: orbit stations at
   * least 55 m over bare ground, the photograph 45 m, forward/back steps at least 40 m. */
  near: 2.5,
  far: 2400,
  minDistanceRatio: 0.42,
  maxDistanceRatio: 1.4,
  panLimitMetres: 42,
  maximumVerticalFov: 54,
} as const;

/** Preserve the reference's horizontal composition on narrow panels; widening
 * the panel only reveals more surroundings. Resizing never resets user pan/zoom. */
export function photoVerticalFov(photo: PhotoCamera, width: number, height: number): number {
  if (!(width > 0 && height > 0)) return photo.verticalFovDegrees;
  const ratio = Math.max(1, photo.aspect / (width / height));
  return Math.min(BLENDER_CAMERA.maximumVerticalFov, 2 * Math.atan(Math.tan(photo.verticalFovDegrees * Math.PI / 360) * ratio) * 180 / Math.PI);
}

export function setPhotoCamera(camera: PerspectiveCamera, photo: PhotoCamera, width: number, height: number, resetPose: boolean) {
  camera.near = BLENDER_CAMERA.near;
  camera.far = BLENDER_CAMERA.far;
  camera.aspect = width > 0 && height > 0 ? width / height : photo.aspect;
  camera.fov = photoVerticalFov(photo, width, height);
  if (resetPose) {
    camera.position.fromArray(photo.position);
    camera.quaternion.copy(new Quaternion().fromArray(photo.quaternion));
    // Keep the photographed roll as well as its yaw/elevation when controls
    // subsequently use lookAt. Rotation is disabled; this up vector stays fixed.
    camera.up.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
  }
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
}

/** Keep the chosen viewing direction while limiting how far a pan can leave the
 * facility. Translate eye and target together; clamping must not rotate the view. */
export function clampPhotoPan(position: Vector3, target: Vector3, origin: Vector3, limit = BLENDER_CAMERA.panLimitMetres) {
  const offset = target.clone().sub(origin);
  if (offset.length() <= limit) return;
  const clamped = offset.clone().setLength(limit).add(origin);
  position.add(clamped.clone().sub(target));
  target.copy(clamped);
}

export function projectBlenderAnchor(point: readonly number[], camera: Camera, width: number, height: number): ScreenAnchor {
  const world = new Vector3().fromArray(point);
  const facing = world.clone().applyMatrix4(camera.matrixWorldInverse).z < 0;
  const projected = world.project(camera);
  return { left: (projected.x + 1) * width / 2, top: (1 - projected.y) * height / 2,
    visible: facing && projected.z >= -1 && projected.z <= 1 && Math.abs(projected.x) <= 1 && Math.abs(projected.y) <= 1 };
}
