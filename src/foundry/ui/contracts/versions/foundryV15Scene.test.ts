import { describe,expect,it } from "vitest";
import { Group,InstancedMesh,BoxGeometry,MeshBasicMaterial,Matrix4,Vector3 } from "three";
import hostSource from "../../../../shared/components/views/editorial/foundry/Foundry.tsx?raw";
import experienceSourceEntry from "../../screens/FoundryExperience.tsx?raw";
import experienceSourcePart1 from "../../status/readouts/FoundryReadouts.tsx?raw";
import sceneSourceEntry from "../../../blender/scene/BlenderFoundryScene.tsx?raw";
import sceneSourcePart1 from "../../../blender/camera/BlenderCameraRig.tsx?raw";
import cameraSetupSource from "../../../blender/camera/blenderCameraSetup.ts?raw";
import assetSource from "../../../blender/assets/loader/blenderAssets.ts?raw";
import orbCss from "../../../../shared/styles/shell/motion/loading-orb.css?raw";
import { showVegetation } from "../../../blender/world/environment/vegetation/forest/blenderForest";
import { HERO_CAMERA } from "../../../blender/camera/blenderCamera";
import { photoOrbitBase } from "../../../blender/camera/orbit/blenderOrbit";
import { PHOTO_BEARING } from "../../controls/navigation/FoundryNavigator";
import { SHADER_TIMEOUT_MS } from "../../../blender/scene/BlenderFoundryScene";



const sceneSource = [sceneSourceEntry, sceneSourcePart1].join("\n");
const experienceSource = [experienceSourceEntry, experienceSourcePart1].join("\n");
describe("V15 loading continuity", () => {
  it("keeps one boot orb mounted from first paint to the first complete frame", () => {
    // No Suspense fallback orb and no pre-mount orb: the boot orb is outside Suspense.
    expect(hostSource).toContain("<Suspense fallback={null}>");
    expect(hostSource.match(/<PageLoader/g)).toHaveLength(1);
    expect(hostSource).toContain("<FoundryExperience onReady={ready} />");
    // The page's own veil shows an orb only when not hosted, or for a later re-veil.
    expect(experienceSource).toContain("{(booted.current || !onReady) && <PageLoader label=\"Loading Foundry\" />}");
    expect(experienceSource).toContain("hostReady.current?.()");
    // It sits above the isolated page (and its veil) and fades with the veil.
    expect(orbCss).toMatch(/\.foundry-boot \{[^}]*z-index: 20/);
    expect(orbCss).toMatch(/\.foundry-boot\.is-fading \{ opacity: 0; \}/);
    expect(SHADER_TIMEOUT_MS).toBe(45_000);
  });
});

describe("V15 scene wiring", () => {
  it("opens on the photo-fitted camera and keeps station 0, reset and the dial on it", () => {
    expect(cameraSetupSource).toContain("const photo: PhotoCamera = HERO_CAMERA;");
    const base = photoOrbitBase(), position = new Vector3(...HERO_CAMERA.position), target = new Vector3(...HERO_CAMERA.target);
    const offset = position.clone().sub(target);
    expect(base.elevation * 180 / Math.PI).toBeGreaterThan(14); expect(base.elevation * 180 / Math.PI).toBeLessThan(19);
    expect(offset.length()).toBeGreaterThan(300); expect(offset.length()).toBeLessThan(400);
    expect(Math.atan2(offset.x, -offset.z) * 180 / Math.PI).toBeCloseTo(PHOTO_BEARING, 0);
    // The target lies on the camera's sight line (orbit pivot = what the photo frames).
    const forward = new Vector3(0, 0, -1).applyQuaternion({ x: HERO_CAMERA.quaternion[0], y: HERO_CAMERA.quaternion[1], z: HERO_CAMERA.quaternion[2], w: HERO_CAMERA.quaternion[3] } as never);
    expect(forward.angleTo(target.clone().sub(position).normalize())).toBeLessThan(1e-3);
  });
  it("applies the site layout before indexing and repairs occlusion after the look pass", () => {
    const layout = assetSource.indexOf("applySiteLayout(scene!)"), index = assetSource.indexOf("indexBlenderObject(index, object)"), repair = assetSource.indexOf("repairOcclusionTexture(");
    expect(layout).toBeGreaterThan(0); expect(layout).toBeLessThan(index); expect(repair).toBeGreaterThan(assetSource.indexOf("applyLookMaterials(scene)"));
    expect(sceneSource).toContain("applySnowSeason(props.clock.at)");
    expect(sceneSource).toContain("showVegetation(asset.forest, vegetation)");
  });
  it("hides and restores every tree, the landmark and the shrubs with one toggle", () => {
    const root = new Group(), shrub = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 1);
    shrub.setMatrixAt(0, new Matrix4());
    showVegetation({ root, shrubs: [shrub] }, false);
    expect(root.visible).toBe(false); expect(shrub.visible).toBe(false);
    showVegetation({ root, shrubs: [shrub] }, true);
    expect(root.visible).toBe(true); expect(shrub.visible).toBe(true);
  });
});
