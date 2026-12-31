import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DoubleSide, Mesh, NotEqualStencilFunc, Quaternion, ReplaceStencilOp, ShaderLib, Texture, Vector3, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import manifest from "../../../assets/thompson-falls-v13.manifest.json";
import { detachActorLibrary } from "../../assets/loader/blenderAssets";
import { BLENDER_ACTORS, blenderActorPose, emptyBlenderPose, TRAILER } from "../motion/blenderActivity";
import { ACTOR_ROOTS, ACTOR_SHADOW, actorSunShadowMaterial, applyActorPose, buildActorRig, findNode } from "../motion/blenderSceneActivity";
import { sunDirection } from "../../world/environment/light/blenderLook";
import activitySource from "../motion/blenderSceneActivity.tsx?raw";
import { dayTime } from "../../../operations/production/model";

async function library(): Promise<{ scene: Object3D; library: Object3D }> {
  const file = readFileSync(new URL("../../../assets/thompson-falls-v13.glb", import.meta.url));
  const loader = new GLTFLoader();
  loader.register(() => ({ name: "test-texture-decode-stub", loadTexture: async () => new Texture() }));
  const { scene } = await loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), "");
  const found = detachActorLibrary(scene);
  if (!found) throw new Error("actor library missing");
  return { scene, library: found };
}

describe("Blender-authored actor library (replaces primitive box/cylinder actors)", () => {
  it("ships every rig in the one runtime GLB and never draws the library in place", async () => {
    const { scene, library: lib } = await library();
    expect(manifest.actors.roots).toEqual(expect.arrayContaining(["Actor_CarSedan", "Actor_CarPickup", "Actor_SemiTractor", "Actor_SemiTrailer", "Actor_Forklift", "Actor_WheelLoader", "Actor_Excavator", "Actor_Worker"]));
    for (const roots of Object.values(ACTOR_ROOTS)) for (const name of roots) expect(findNode(lib, name), name).not.toBeNull();
    let leaked = 0;
    scene.traverse(object => { if (/^Actor_/.test(String(object.userData.name ?? object.name))) leaked++; });
    expect(leaked).toBe(0);
    let triangles = 0;
    lib.traverse(object => { if (object instanceof Mesh) triangles += (object.geometry.index?.count ?? object.geometry.getAttribute("position").count) / 3; });
    expect(triangles).toBeGreaterThan(15_000); expect(triangles).toBeLessThan(40_000);
    // No primitive kit pieces are used for the reconstruction's actors any more.
    expect(activitySource).not.toMatch(/activityPieces|sceneKit\(\)|geometry\.box|"cylinder"|"dome"/);
  });
  it("rigs wheels, steering, forks, arms, tracks and gait from named pivots", async () => {
    const { library: lib } = await library();
    const rigs = BLENDER_ACTORS.map(actor => buildActorRig(lib, actor)!);
    expect(rigs.every(Boolean)).toBe(true);
    const by = (rig: string) => rigs.find(item => item.actor.rig === rig)!;
    expect(by("sedan").wheels).toHaveLength(4);
    expect(by("semi").wheels).toHaveLength(6); expect(by("semi").trailerWheels).toHaveLength(4);
    expect(by("forklift").wheels).toHaveLength(4); expect(by("loader").wheels).toHaveLength(4);
    for (const part of ["Mast", "MastInner", "Carriage", "Load", "LoadIngots"]) expect(by("forklift").parts.has(part), part).toBe(true);
    for (const part of ["House", "Boom", "Stick", "Bucket"]) expect(by("excavator").parts.has(part), part).toBe(true);
    for (const part of ["Arm", "Bucket", "Front"]) expect(by("loader").parts.has(part), part).toBe(true);
    for (const part of ["LegL", "LegR", "ArmL", "ArmR", "Torso"]) expect(by("worker").parts.has(part), part).toBe(true);
    const sedan = by("sedan"); expect(sedan.wheels[0].radius).toBeCloseTo(.315, 1);
    expect(by("semi").cargo.bags).not.toBeNull(); expect(by("semi").cargo.ingots).not.toBeNull();
  });
  it("turns wheels by distance driven, lifts forks, couples the trailer at the hitch and hides off-duty actors", async () => {
    const { library: lib } = await library();
    const sedan = buildActorRig(lib, BLENDER_ACTORS.find(actor => actor.rig === "sedan")!)!;
    const pose = { ...emptyBlenderPose(), visible: true, x: 10, y: 4, z: -70, angle: .4, odometer: .315 * 1.2 };
    applyActorPose(sedan, pose);
    const wheel = sedan.wheels.find(item => !item.front)!;
    expect(wheel.node.quaternion.angleTo(wheel.rest)).toBeCloseTo(pose.odometer / wheel.radius, 3);
    expect(sedan.roots[0].position.toArray()).toEqual([10, 4, -70]);
    expect(new Vector3(0, 0, 1).applyQuaternion(sedan.roots[0].quaternion).x).toBeCloseTo(Math.sin(.4), 6);
    applyActorPose(sedan, { ...pose, visible: false });
    expect(sedan.roots[0].visible).toBe(false);

    const fork = buildActorRig(lib, BLENDER_ACTORS.find(actor => actor.rig === "forklift")!)!;
    const carriage = fork.parts.get("Carriage")!, inner = fork.parts.get("MastInner")!;
    applyActorPose(fork, { ...emptyBlenderPose(), visible: true, mast: .5, loaded: true, cargo: "ingots" });
    expect(carriage.node.position.y - carriage.restPosition.y).toBeCloseTo(1.5, 6);
    expect(inner.node.position.y - inner.restPosition.y).toBeCloseTo(.75, 6);
    expect(fork.parts.get("LoadIngots")!.node.visible).toBe(true); expect(fork.parts.get("Load")!.node.visible).toBe(false);

    // The semi's trailer root is its kingpin: placed at the tractor hitch, 1.22 m up, yawing about it.
    const semiActor = BLENDER_ACTORS.find(actor => actor.rig === "semi")!, semi = buildActorRig(lib, semiActor)!;
    let at = dayTime("2025-10-01"), live = blenderActorPose(semiActor, at, false, false, emptyBlenderPose());
    for (let i = 0; i < 4000 && !(live.visible && live.traveling); i++) { at += 3_600_000 * 6; live = blenderActorPose(semiActor, at, false, false, emptyBlenderPose()); }
    expect(live.visible).toBe(true);
    applyActorPose(semi, live);
    semi.roots[0].updateMatrixWorld(true);
    const hitch = findNode(semi.roots[0], "Actor_SemiTractor_Hitch")!.getWorldPosition(new Vector3());
    expect(hitch.distanceTo(semi.roots[1].position)).toBeLessThan(.35);
    expect(semi.roots[1].position.y - live.y).toBeCloseTo(TRAILER.kingpinHeight, 1);
    const yaw = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), live.trailer.angle);
    expect(semi.roots[1].quaternion.angleTo(yaw)).toBeLessThan(.2);
  });
});

describe("V14 actor sun shadows (replacing blob-only shadows)", () => {
  it("flattens every actor mesh along the V11 sun onto the ground, only where the ground is lit, once per pixel", async () => {
    const material = actorSunShadowMaterial();
    expect([material.transparent, material.depthWrite, material.polygonOffset, material.stencilWrite]).toEqual([true, false, true, true]);
    expect([material.stencilFunc, material.stencilZPass, material.stencilRef]).toEqual([NotEqualStencilFunc, ReplaceStencilOp, 1]);
    expect(material.opacity).toBe(ACTOR_SHADOW.opacity);
    // Flattening reverses the winding of faces turned from the sun; a slope bias would darken the caster's feet.
    expect(material.side).toBe(DoubleSide); expect(material.polygonOffsetFactor).toBe(0);
    // The injection runs against three's own ShadowMaterial shader, so a renamed chunk fails here.
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: ShaderLib.shadow.vertexShader, fragmentShader: ShaderLib.shadow.fragmentShader };
    material.onBeforeCompile(shader as never, undefined as never);
    expect(shader.vertexShader).toContain("amWorld.xyz -= sunToward");
    expect(shader.vertexShader).toContain("vec4 worldPosition = amWorld;");
    expect(shader.vertexShader).not.toContain("#include <project_vertex>");
    expect(shader.vertexShader).not.toContain("#include <worldpos_vertex>");
    expect(shader.vertexShader).toContain("#include <shadowmap_vertex>");
    expect(shader.fragmentShader).toContain("opacity * getShadowMask()");
    expect(shader.uniforms).toHaveProperty("sunToward");
    expect((shader.uniforms.sunToward as { value: Vector3 }).value.toArray()).toEqual(sunDirection().toArray());

    const { library: lib } = await library();
    const semi = buildActorRig(lib, BLENDER_ACTORS.find(actor => actor.rig === "semi")!)!;
    expect(semi.sunShadows).toHaveLength(2);
    for (const [i, root] of semi.roots.entries()) {
      let sources = 0, copies = 0;
      root.traverse(object => { if (object instanceof Mesh) (object.userData.foundrySunShadow ? copies++ : sources++); });
      expect(copies).toBe(sources);
      expect(semi.sunShadows[i].meshes.every(mesh => mesh.receiveShadow && !mesh.castShadow && mesh.material === semi.sunShadows[i].material)).toBe(true);
    }
    const pose = { ...emptyBlenderPose(), visible: true, x: 20, y: 3.86, z: -76, angle: 1.2, trailer: { x: 14, y: 3.84 + TRAILER.kingpinHeight + .02, z: -79, angle: 1.1, pitch: 0 } };
    applyActorPose(semi, pose);
    expect(semi.sunShadows[0].uniforms.groundPoint.value.toArray().map(v => +v.toFixed(4))).toEqual([20, +(3.84 + ACTOR_SHADOW.lift).toFixed(4), -76]);
    expect(semi.sunShadows[1].uniforms.groundPoint.value.y).toBeCloseTo(3.84 + ACTOR_SHADOW.lift, 6);
    expect(semi.sunShadows[0].uniforms.groundNormal.value.y).toBeGreaterThan(.95);
    // A sloped approach tilts the plane with the terrain grid.
    const worker = buildActorRig(lib, BLENDER_ACTORS.find(actor => actor.rig === "worker")!)!;
    expect(worker.sunShadows).toHaveLength(1); expect(worker.shadows).toHaveLength(0);
  });
});
