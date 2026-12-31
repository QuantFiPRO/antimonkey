import { useEffect,useLayoutEffect,useRef } from "react";
import { useFrame,useThree } from "@react-three/fiber";
import { MOUSE,PerspectiveCamera,TOUCH,Vector3 } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { SceneProps } from "../../ui/screens/FoundryScene";
import type { BlenderAsset } from "../assets/loader/blenderAssets";
import { SelectionGesture } from "../scene/blenderScene";
import { BLENDER_CAMERA,PHOTO_FIT_DISTANCE,clampPhotoPan,projectBlenderAnchor,setPhotoCamera,type SceneProjection } from "./blenderCamera";
import {
dollyRadius,
dollySettled,
dollySpring,
isPhotoStation,
northHeading,
ORBIT,
orbitPlanPose,
orbitUp,
planOrbit,
spherical,
stationPose,
type OrbitPlan,
} from "./orbit/blenderOrbit";
import { applyTreeLods,chooseTreeLods,FOREST_LOD } from "../world/environment/vegetation/forest/blenderForest";
import type { BlenderProps } from "../scene/BlenderFoundryScene";
import { photo, ORBIT_BASE, anchors } from "./blenderCameraSetup";

/** OrbitControls keeps pan inertia in private deltas; a scripted move starts from rest. */
export function stopInertia(controller: OrbitControls) {
  const internals = controller as unknown as { _sphericalDelta?: { set: (a: number, b: number, c: number) => void }; _panOffset?: Vector3; _scale?: number };
  internals._sphericalDelta?.set(0, 0, 0); internals._panOffset?.set(0, 0, 0);
  if (internals._scale !== undefined) internals._scale = 1;
}
/** Pan inertia: short, so a drag settles within about half a second. */
export const PAN_DAMPING = .14;

/** Pan/zoom (OrbitControls, rotation disabled) + the controlled station orbit and forward/back steps. */
export function CameraRig({ reset = 0, orbit = 0, dolly, reduced, onProjection, onHeading, gesture, asset }: { reset?: number; orbit?: number; dolly?: SceneProps["dolly"]; reduced: boolean; onProjection?: BlenderProps["onProjection"]; onHeading?: SceneProps["onHeading"]; gesture: SelectionGesture; asset: BlenderAsset }) {
  const { camera, gl, size, invalidate } = useThree();
  const controls = useRef<OrbitControls | null>(null);
  const photoUp = useRef(new Vector3(0, 1, 0));
  // Camera transitions are UI motion, timed by accumulated frame deltas (clamped so an idle
  // demand-loop gap cannot skip the ease); historical activity never uses this timing.
  const animation = useRef<{ plan: OrbitPlan; to: number; elapsed: number } | null>(null);
  const dollying = useRef<{ to: number; velocity: number } | null>(null);
  const dollySeq = useRef(dolly?.seq ?? 0);
  const station = useRef(0);
  const lastProjection = useRef("");
  const lastHeading = useRef(Infinity);
  const lod = useRef({ position: new Vector3(Infinity, 0, 0), direction: new Vector3(), since: 0 });
  const callback = useRef(onProjection);
  callback.current = onProjection;
  const headingCallback = useRef(onHeading);
  headingCallback.current = onHeading;
  useLayoutEffect(() => {
    const view = camera as PerspectiveCamera;
    setPhotoCamera(view, photo, size.width, size.height, true);
    photoUp.current.copy(view.up);
    const controller = new OrbitControls(view, gl.domElement);
    controls.current = controller;
    controller.target.fromArray(photo.target);
    controller.enableRotate = false;
    controller.enableDamping = !reduced;
    controller.dampingFactor = PAN_DAMPING;
    controller.enablePan = true;
    controller.enableZoom = true;
    controller.screenSpacePanning = true;
    controller.mouseButtons.LEFT = MOUSE.PAN;
    controller.mouseButtons.RIGHT = MOUSE.PAN;
    controller.touches.ONE = TOUCH.PAN;
    controller.touches.TWO = TOUCH.DOLLY_PAN;
    // Zoom limits from the photo-fitted distance (V16 opens closer; the range is unchanged).
    controller.minDistance = PHOTO_FIT_DISTANCE * BLENDER_CAMERA.minDistanceRatio;
    controller.maxDistance = PHOTO_FIT_DISTANCE * BLENDER_CAMERA.maxDistanceRatio;
    const origin = controller.target.clone();
    const changed = () => { clampPhotoPan(view.position, controller.target, origin); view.updateMatrixWorld(true); invalidate(); };
    const down = (event: PointerEvent) => gesture.begin(event.clientX, event.clientY);
    const move = (event: PointerEvent) => gesture.move(event.clientX, event.clientY);
    gl.domElement.addEventListener("pointerdown", down, true);
    gl.domElement.addEventListener("pointermove", move, true);
    controller.addEventListener("change", changed);
    controller.update();
    // Reset restores the chosen photograph pose exactly, including its roll and station 0.
    station.current = 0; animation.current = null; dollying.current = null; lastHeading.current = Infinity;
    invalidate();
    return () => {
      controller.removeEventListener("change", changed);
      gl.domElement.removeEventListener("pointerdown", down, true);
      gl.domElement.removeEventListener("pointermove", move, true);
      controller.dispose(); controls.current = null;
    };
    // Panel resize has a separate effect, so it cannot reset a user's exploration.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, gl, invalidate, reset, gesture]);
  useEffect(() => { const controller = controls.current; if (controller) { stopInertia(controller); controller.enableDamping = !reduced; } }, [reduced]);
  useLayoutEffect(() => {
    setPhotoCamera(camera as PerspectiveCamera, photo, size.width, size.height, false);
    // A resize changes the field of view: re-choose tree LOD for what is now in the frustum.
    lod.current.position.set(Infinity, 0, 0);
    invalidate();
  }, [camera, size, invalidate]);
  // A new station index starts an eased orbit from wherever the camera is now.
  useEffect(() => {
    const controller = controls.current;
    if (!controller || orbit === station.current) return;
    const view = camera as PerspectiveCamera, current = spherical(view.position, controller.target);
    const from = { position: view.position.clone(), azimuth: unwrap(current.azimuth, ORBIT_BASE.azimuth + station.current * ORBIT.stepDegrees * Math.PI / 180), elevation: current.elevation };
    stopInertia(controller);
    animation.current = { plan: planOrbit({ target: controller.target, radius: current.radius }, ORBIT_BASE, from, orbit), to: orbit, elapsed: 0 };
    station.current = orbit;
    invalidate();
  }, [orbit, camera, invalidate]);
  // A new forward/back request eases the distance to the focus by one step, along the sight line.
  useEffect(() => {
    const controller = controls.current;
    if (!controller || !dolly || dolly.seq === dollySeq.current) return;
    dollySeq.current = dolly.seq;
    stopInertia(controller);
    const view = camera as PerspectiveCamera, radius = view.position.distanceTo(controller.target);
    // Repeated presses chain from the pending destination and keep the camera's speed.
    const base = dollying.current ? dollying.current.to : radius;
    const to = dollyRadius(base, dolly.direction, controller.minDistance, controller.maxDistance, view.position, controller.target);
    dollying.current = { to, velocity: dollying.current?.velocity ?? 0 };
    invalidate();
  }, [dolly, camera, invalidate]);
  useFrame((_, delta) => {
    const controller = controls.current, view = camera as PerspectiveCamera, step = Math.min(delta, 1 / 30) * 1000;
    lod.current.since += step;
    // Pan inertia settles between scripted moves; each step that moved the camera asks for another frame.
    if (controller && !animation.current && !dollying.current && controller.enableDamping && controller.update()) invalidate();
    if (controller && animation.current) {
      animation.current.elapsed += step;
      const { plan, to, elapsed } = animation.current, frame = { target: controller.target, radius: view.position.distanceTo(controller.target) };
      const t = reduced ? 1 : elapsed / ORBIT.durationMs;
      const pose = t >= 1 ? stationPose(frame, ORBIT_BASE, to) : orbitPlanPose(frame, plan, t);
      view.position.copy(pose.position);
      view.up.copy(orbitUp(photoUp.current, ORBIT_BASE, pose.azimuth));
      view.lookAt(controller.target);
      if (t >= 1 && isPhotoStation(to) && Math.abs(frame.radius - photoRadius) < 1e-3 && controller.target.distanceTo(photoTarget) < 1e-6) setPhotoCamera(view, photo, size.width, size.height, true);
      view.updateMatrixWorld(true);
      if (t >= 1) animation.current = null;
      invalidate();
    }
    if (controller && dollying.current) {
      const pending = dollying.current, radius = view.position.distanceTo(controller.target);
      const next = reduced ? { radius: pending.to, velocity: 0 } : dollySpring(radius, pending.velocity, pending.to, step / 1000);
      pending.velocity = next.velocity;
      const settled = reduced || dollySettled(next.radius, next.velocity, pending.to);
      _away.copy(view.position).sub(controller.target).normalize();
      view.position.copy(controller.target).addScaledVector(_away, settled ? pending.to : Math.min(controller.maxDistance, Math.max(controller.minDistance, next.radius)));
      view.updateMatrixWorld(true);
      if (settled) { dollying.current = null; controller.update(); }
      invalidate();
    }
    const position = view.position, direction = view.getWorldDirection(_direction);
    // The view control's compass: only a visible change (a quarter degree) is reported.
    const heading = northHeading(direction);
    if (headingCallback.current && Math.abs(heading - lastHeading.current) > .25) { lastHeading.current = heading; headingCallback.current(heading); }
    // Forest LOD follows the live camera (orbit, pan or zoom), not a per-frame rebuild; while an
    // orbit or step animates it refreshes at most every 160 ms, then once more when the camera settles.
    const moved = position.distanceTo(lod.current.position) > FOREST_LOD.refreshMetres || direction.angleTo(lod.current.direction) > FOREST_LOD.refreshRadians;
    if (moved && ((!animation.current && !dollying.current) || lod.current.since > 160)) {
      lod.current.position.copy(position); lod.current.direction.copy(direction); lod.current.since = 0;
      view.updateMatrixWorld(true);
      applyTreeLods(asset.forest, chooseTreeLods(asset.forest.trees, view));
      invalidate();
    }
    if (!callback.current) return;
    const projection: SceneProjection = {
      capacity: projectBlenderAnchor(anchors.capacity, camera, size.width, size.height),
      commissioning: projectBlenderAnchor(anchors.commissioning, camera, size.width, size.height),
    };
    const signature = Object.values(projection).map(point => `${point.left.toFixed(1)},${point.top.toFixed(1)},${point.visible}`).join("|");
    if (signature !== lastProjection.current) { lastProjection.current = signature; callback.current(projection); }
  });
  return null;
}
const photoTarget = new Vector3(...photo.target);
const photoRadius = new Vector3(...photo.position).distanceTo(photoTarget);
const _direction = new Vector3(), _away = new Vector3();
/** Keep an azimuth on the same turn as a reference so eased orbits take the short way. */
function unwrap(angle: number, reference: number) {
  let value = angle;
  while (value - reference > Math.PI) value -= 2 * Math.PI;
  while (value - reference < -Math.PI) value += 2 * Math.PI;
  return value;
}
