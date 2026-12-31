import { describe, expect, it, vi } from "vitest";
import { Box3, BoxGeometry, Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D, Ray, Raycaster, Texture, Vector3 } from "three";
import { constructionAt } from "../../operations/construction/construction";
import { dayTime } from "../../operations/production/model";
import { applyConstruction, authoredShadowCaster, cutawayScopes, NO_CUTAWAY, blenderToGltf, CompleteFrameGate, disposeBlenderScene, EXPANSION_V11, indexBlenderObject, phaseVisible, pickBlenderSelection, selectionFromNode, SelectionGesture, validateExpansionRoot, visibleBuildingBounds, withAllConstructionVisible, type BlenderSceneIndex } from "./blenderScene";

const emptyIndex = (): BlenderSceneIndex => ({ objects: [], roofs: [], zones: new Map(), materials: new Set(), pickBlockers: [], bounds: new Box3() });

describe("V11 runtime scene contract", () => {
  it("converts source metadata once and rejects a double-corrected expansion root", () => {
    expect(blenderToGltf([-100.9, -5.8, 3.8])).toEqual([-100.9, 3.8, 5.8]);
    const scene = new Group(), root = new Group();
    root.name = "EXPANSION_51x36_5m_APPROX";
    root.position.set(...EXPANSION_V11.position); root.rotation.y = EXPANSION_V11.yaw;
    scene.add(root);
    expect(() => validateExpansionRoot(scene)).not.toThrow();
    scene.position.set(...EXPANSION_V11.position);
    expect(() => validateExpansionRoot(scene)).toThrow("origin");
    scene.position.set(0, 0, 0); root.scale.setScalar(0.01);
    expect(() => validateExpansionRoot(scene)).toThrow("metres");
  });
  it("reconstructs authored pieces deterministically across forward and backward seeks", () => {
    const nodes = ["foundation", "steel", "enclosure", "roof", "equipment", "temporary", "reinforcement"].map(phase => {
      const node = new Object3D(); node.position.set(...EXPANSION_V11.position); node.userData.foundryPhase = phase;
      node.userData.foundryRoof = phase === "roof"; if (phase === "roof") node.userData.foundryRoofScope = "expansion"; node.rotation.y = EXPANSION_V11.yaw; node.updateMatrix(); return node;
    });
    const original = nodes.map(node => node.matrix.toArray());
    const snapshot = (date: string, cutaway = false) => { applyConstruction({ objects: nodes }, constructionAt(dayTime(date)), cutawayScopes(cutaway, false)); return nodes.map(node => node.visible); };
    const november = snapshot("2025-11-15");
    expect(snapshot("2026-06-01")).toEqual([true, true, true, true, true, false, false]);
    expect(snapshot("2025-04-01")).toEqual([false, false, false, false, false, false, false]);
    expect(snapshot("2025-11-15")).toEqual(november);
    expect(nodes.map(node => node.matrix.toArray())).toEqual(original);
    expect(snapshot("2026-06-01", true)).toEqual([true, true, true, false, true, false, false]);
  });
  it("reveals completed bays in order and never shrinks or teleports geometry", () => {
    const state = { ...constructionAt(dayTime("2025-10-20")), slab: 0.5 };
    expect(phaseVisible({ foundryPhase: "foundation", foundryRevealIndex: 0, foundryRevealCount: 4 }, state, NO_CUTAWAY)).toBe(true);
    expect(phaseVisible({ foundryPhase: "foundation", foundryRevealIndex: 2, foundryRevealCount: 4 }, state, NO_CUTAWAY)).toBe(false);
    expect(phaseVisible({ foundryPhase: "equipment", foundryIllustrativeReplacement: true }, constructionAt(dayTime("2026-08-01")), NO_CUTAWAY)).toBe(false);
  });
  it("picks real semantic children and clears empty terrain", () => {
    const building = new Group(), wall = new Mesh(); building.name = "USAC"; building.userData.foundryZone = "legacy"; building.add(wall);
    expect(selectionFromNode(wall)).toEqual({ kind: "zone", id: "legacy", objectId: "USAC" });
    const adjacent = new Group(); adjacent.name = "FrontLink"; adjacent.userData.foundryZone = "legacy";
    expect(selectionFromNode(adjacent)).toEqual({ kind: "zone", id: "legacy", objectId: "FrontLink" });
    const roof = new Mesh(); building.add(roof);
    expect(selectionFromNode(roof)).toEqual(selectionFromNode(wall));
    expect(selectionFromNode(new Mesh())).toBe(null);
    expect(selectionFromNode(null)).toBe(null);
    const gesture = new SelectionGesture();
    gesture.begin(10, 10); gesture.move(80, 50); gesture.move(10, 10);
    expect(gesture.accepts(0)).toBe(false);
    gesture.begin(10, 10); gesture.move(12, 11);
    expect(gesture.accepts(2)).toBe(true);
    expect(gesture.accepts(8)).toBe(false);
  });
  it("compiles future phase materials without leaking a future phase into a frame", async () => {
    const node = new Object3D(); node.visible = false;
    const pending = withAllConstructionVisible([node], () => { expect(node.visible).toBe(true); return Promise.resolve(); });
    expect(node.visible).toBe(false); await pending;
    expect(() => withAllConstructionVisible([node], () => { throw new Error("shader"); })).toThrow("shader");
    expect(node.visible).toBe(false);
    const gate = new CompleteFrameGate();
    expect(gate.beforeFrame()).toEqual({ draw: false, requestFrame: false, reveal: false });
    gate.compilationFinished();
    expect(gate.beforeFrame()).toEqual({ draw: true, requestFrame: true, reveal: false });
    expect(gate.beforeFrame()).toEqual({ draw: true, requestFrame: false, reveal: true });
    expect(gate.beforeFrame().reveal).toBe(false);
  });
  it("blocks click-through on foreground terrain without adding terrain or forest hover raycasts", () => {
    const scene = new Group(), index = emptyIndex();
    const terrain = new Mesh(new BoxGeometry(4, 4, 1), new MeshStandardMaterial()); terrain.position.z = -5;
    const building = new Mesh(new BoxGeometry(), new MeshStandardMaterial()); building.name = "USAC"; building.userData.foundryZone = "legacy"; building.position.z = -10;
    const forest = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), 10); forest.position.z = -3;
    scene.add(terrain, building, forest); scene.updateMatrixWorld(true); scene.traverse(node => indexBlenderObject(index, node));
    expect(index.pickBlockers).toEqual([terrain]);
    const ray = new Ray(new Vector3(), new Vector3(0, 0, -1));
    const hover = new Raycaster(ray.origin, ray.direction);
    expect(hover.intersectObjects([terrain, forest], false)).toEqual([]);
    const hits = [{ object: building, distance: 9.5 }];
    expect(pickBlenderSelection(hits, ray, index.pickBlockers)).toBe(null);
    terrain.visible = false;
    expect(pickBlenderSelection(hits, ray, index.pickBlockers)).toEqual(selectionFromNode(building));
    terrain.visible = true; terrain.position.z = -15; terrain.updateMatrix(); scene.updateMatrixWorld(true);
    expect(pickBlenderSelection(hits, ray, index.pickBlockers)).toEqual(selectionFromNode(building));
    disposeBlenderScene(scene);
  });
  it("chooses the nearest visible semantic hit independently of hit-list ordering", () => {
    const near = new Mesh(), far = new Mesh();
    near.name = "Near"; near.userData.foundryZone = "legacy";
    far.name = "Far"; far.userData.foundryZone = "support";
    const hits = [{ object: far, distance: 20 }, { object: near, distance: 10 }];
    const ray = new Ray(new Vector3(), new Vector3(0, 0, -1));
    expect(pickBlenderSelection(hits, ray, [])).toEqual(selectionFromNode(near));
    near.visible = false;
    expect(pickBlenderSelection(hits, ray, [])).toEqual(selectionFromNode(far));
  });
  it("shrinks or removes the selection outline on cutaway and backwards construction seeking", () => {
    const scene = new Group(), building = new Group(), index = emptyIndex();
    building.name = "EXPANSION_51x36_5m_APPROX"; building.userData.foundryZone = "smelting";
    const slab = new Mesh(new BoxGeometry(51, .4, 36.5)), walls = new Mesh(new BoxGeometry(51, 8, 36.5)), roof = new Mesh(new BoxGeometry(52, .4, 37.5));
    slab.position.y = 4; walls.position.y = 8.2; roof.position.y = 13;
    slab.userData.foundryPhase = "foundation"; walls.userData.foundryPhase = "enclosure";
    roof.userData.foundryPhase = "roof"; roof.userData.foundryRoof = true; roof.userData.foundryRoofScope = "expansion";
    building.add(slab, walls, roof); scene.add(building); scene.updateMatrixWorld(true); scene.traverse(node => indexBlenderObject(index, node));
    const selection = selectionFromNode(slab);
    applyConstruction(index, constructionAt(dayTime("2026-06-01")), NO_CUTAWAY);
    expect(visibleBuildingBounds(index, selection)?.max.y).toBeCloseTo(13.2);
    applyConstruction(index, constructionAt(dayTime("2026-06-01")), cutawayScopes(true, false));
    expect(visibleBuildingBounds(index, selection)?.max.y).toBeCloseTo(12.2);
    applyConstruction(index, constructionAt(dayTime("2025-12-01")), NO_CUTAWAY);
    expect(visibleBuildingBounds(index, selection)?.max.y).toBeCloseTo(4.2);
    applyConstruction(index, constructionAt(dayTime("2025-04-01")), NO_CUTAWAY);
    expect(visibleBuildingBounds(index, selection)).toBe(null);
    disposeBlenderScene(scene);
  });
  it("inherits authored shadow exclusions for multi-material primitives and keeps forest excluded", () => {
    const group = new Group(), child = new Mesh(), forest = new Mesh(), index = emptyIndex();
    group.userData.foundryZone = "raw-yard"; group.userData.foundryCastShadow = false; group.add(child);
    expect(authoredShadowCaster(child)).toBe(false);
    indexBlenderObject(index, child); expect(child.castShadow).toBe(false);
    child.userData.foundryCastShadow = true; indexBlenderObject(index, child); expect(child.castShadow).toBe(true);
    forest.userData.foundryCastShadow = true; indexBlenderObject(index, forest); expect(forest.castShadow).toBe(false);
  });
  it("disposes shared GPU resources once when switching to fallback or leaving", () => {
    const geometry = new BoxGeometry(), material = new MeshStandardMaterial(), texture = new Texture();
    material.map = texture;
    const scene = new Group(), instances = new InstancedMesh(geometry, material, 4);
    scene.add(new Mesh(geometry, material), new Mesh(geometry, material), instances);
    const geometryDispose = vi.spyOn(geometry, "dispose"), materialDispose = vi.spyOn(material, "dispose"), textureDispose = vi.spyOn(texture, "dispose");
    const instancesDispose = vi.spyOn(instances, "dispose");
    disposeBlenderScene(scene);
    expect(geometryDispose).toHaveBeenCalledOnce(); expect(materialDispose).toHaveBeenCalledOnce(); expect(textureDispose).toHaveBeenCalledOnce();
    expect(instancesDispose).toHaveBeenCalledOnce();
  });
});
