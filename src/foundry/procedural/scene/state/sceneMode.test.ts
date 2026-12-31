import { describe,expect,it } from "vitest";
import { initialSceneMode,toggleInspection } from "./sceneMode";
import wrapper from "../../../ui/screens/FoundryScene.tsx?raw";
import experienceEntry from "../../../ui/screens/FoundryExperience.tsx?raw";
import experiencePart1 from "../../../ui/status/readouts/FoundryReadouts.tsx?raw";


const experience = [experienceEntry, experiencePart1].join("\n");
describe("Foundry environment and inspection transitions", () => {
  it("defaults to Blender and only uses the procedural branch on explicit rollback", () => {
    expect(initialSceneMode("")).toBe("blender");
    expect(initialSceneMode("?foundry=blender")).toBe("blender");
    expect(initialSceneMode("?foundry=unknown")).toBe("blender");
    expect(initialSceneMode("?foundry=procedural")).toBe("procedural");
    expect(wrapper).toContain('blenderStage("scene-module", () => measureStartupAsync("blender-scene-module", () => import("../../blender/scene/BlenderFoundryScene")))');
    expect(wrapper).toContain('lazy(() => measureStartupAsync("procedural-scene-module", () => import("../../procedural/scene/ProceduralFoundryScene")))');
    expect(wrapper).toContain('mode === "blender"');
    expect(wrapper).toContain('failBlenderReport(error)');
    expect(wrapper).toContain('setMode("procedural")');
    // A fallback is never captioned over the scene; the report stays in the console and storage.
    expect(experience).not.toContain("foundry-model-note");
    expect(experience).not.toContain("Illustrative site");
    expect(wrapper).not.toContain("prepareLandscape");
  });
  it("opens a building, closes the same building, replaces another, and clears on empty ground", () => {
    const hall = { kind: "zone", id: "smelting" } as const;
    const legacy = { kind: "zone", id: "legacy" } as const;
    expect(toggleInspection(null, hall)).toEqual(hall);
    expect(toggleInspection(hall, { ...hall })).toBeNull();
    expect(toggleInspection(hall, legacy)).toEqual(legacy);
    expect(toggleInspection(legacy, null)).toBeNull();
    expect(toggleInspection(null, null)).toBeNull();
    expect(toggleInspection({ ...legacy, objectId: "signed-building" }, { ...legacy, objectId: "front-link" })).toEqual({ ...legacy, objectId: "front-link" });
    expect(toggleInspection({ ...legacy, objectId: "signed-building" }, { ...legacy, objectId: "signed-building" })).toBeNull();
  });
  it("distinguishes a vessel from another selectable object and reconnects the loading veil during fallback", () => {
    expect(toggleInspection({ kind: "furnace", id: "F1" }, { kind: "furnace", id: "F2" })).toEqual({ kind: "furnace", id: "F2" });
    expect(experience).toContain("toggleInspection(previous, selection)");
    expect(experience).toContain("setSceneMode(mode); setProjection(null); setReady(false)");
    expect(experience).toContain('mode === "blender" ? projection?.capacity');
    expect(experience).toContain('sceneMode === "blender" ? projection?.commissioning');
  });
});
