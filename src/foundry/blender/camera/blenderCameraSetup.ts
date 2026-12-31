import manifest from "../../assets/thompson-falls-v13.manifest.json";
import { HERO_CAMERA, type PhotoCamera } from "./blenderCamera";
import { photoOrbitBase } from "./orbit/blenderOrbit";

export const photo: PhotoCamera = HERO_CAMERA;
export const anchors = manifest.anchors;
export const ORBIT_BASE = photoOrbitBase();
