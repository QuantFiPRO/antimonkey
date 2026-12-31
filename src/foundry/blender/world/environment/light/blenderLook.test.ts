import { describe, expect, it } from "vitest";
import { AgXToneMapping, Box3, DirectionalLight, HalfFloatType, Group, Mesh, MeshStandardMaterial, PCFShadowMap, PlaneGeometry, Texture, Vector3 } from "three";
import manifest from "../../../../assets/thompson-falls-v13.manifest.json";
import { afternoonSky, agxDisplay, ALBEDO_BALANCE, applyLookMaterials, bandRadiance, claddingVariation, equirectTexture, fitSunShadow, FOLIAGE_ALBEDO, foliageMaterial, GROUND_OVERLAYS, groundOcclusionUv, horizonFogColor, LIGHT_BALANCE, LOOK, planarUvError, ROAD_OFFSET, roadMaterial, SUN, sunDirection, WATER_REFLECTION } from "./blenderLook";
import { BLENDER_CAMERA } from "../../../camera/blenderCamera";
import { Color, SRGBColorSpace } from "three";
import { configureRenderer } from "../../../scene/BlenderFoundryScene";
import sceneSource from "../../../scene/BlenderFoundryScene.tsx?raw";
import lookSource from "./blenderLook.ts?raw";

describe("V13 look: the authored V11 light, not a studio rig", () => {
  it("uses Blender's AgX view transform and exposure", () => {
    expect(manifest.lighting.viewTransform).toBe("AgX");
    expect(LOOK.toneMapping).toBe(AgXToneMapping);
    expect(LOOK.exposure).toBe(1);
    // AgX maps scene middle grey near display middle grey; highlights roll off instead of clipping.
    expect(agxDisplay([.18, .18, .18])[1]).toBeGreaterThan(.38); expect(agxDisplay([.18, .18, .18])[1]).toBeLessThan(.6);
    expect(agxDisplay([16, 16, 16])[1]).toBeLessThan(1);
  });
  it("places the V11 sun south-south-east, away from the photograph camera (V12 front-lit the view)", () => {
    const sun = sunDirection(), camera = new Vector3(...manifest.camera.position).sub(new Vector3(...manifest.camera.target));
    expect(manifest.lighting.sun.strength).toBe(2);
    expect(Math.asin(sun.y) * 180 / Math.PI).toBeCloseTo(41.5, 0);
    expect(sun.z).toBeGreaterThan(.6);
    expect(new Vector3(sun.x, 0, sun.z).normalize().dot(new Vector3(camera.x, 0, camera.z).normalize())).toBeLessThan(0);
  });
  it("lights with the baked site probe; no ambient, hemisphere or RoomEnvironment fill remains", () => {
    const probe = equirectTexture(manifest.lighting.probe);
    expect([probe.image.width, probe.image.height, probe.type]).toEqual([64, 32, HalfFloatType]);
    const sky = bandRadiance(manifest.lighting.probe, 16, 32), ground = bandRadiance(manifest.lighting.probe, 0, 16);
    expect(sky[2]).toBeGreaterThan(ground[2] * 3);
    const code = (source: string) => source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    for (const source of [sceneSource, lookSource]) expect(code(source)).not.toMatch(/RoomEnvironment|<ambientLight|<hemisphereLight|AmbientLight\(|HemisphereLight\(/);
    expect(sceneSource).not.toContain("SceneEnvironment");
  });
  it("hazes the distance with the horizon sky's display colour, encoded once", () => {
    // V17: the afternoon sky (tinted probe/sky) and a share of sunlit haze, still one display-space colour.
    const sky = afternoonSky(manifest.lighting.sky), display = agxDisplay(bandRadiance(sky, sky.height / 2, sky.height / 2 + 2), LOOK.exposure * .8);
    const { color, mix } = LIGHT_BALANCE.haze, expected = display.map((value, i) => value + (color[i] - value) * mix);
    const fog = horizonFogColor().getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace);
    expect(fog.r).toBeCloseTo(expected[0], 5); expect(fog.g).toBeCloseTo(expected[1], 5); expect(fog.b).toBeCloseTo(expected[2], 5);
    expect(new Color().copy(horizonFogColor()).getHexString()).not.toBe("ffffff");
    // Warm haze, not blue-grey: red above blue.
    expect(fog.r).toBeGreaterThan(fog.b);
  });
  it("V17: warms the light toward the late-afternoon aerial without darkening it or adding fill lights", () => {
    const luminance = (c: Color) => .2126 * c.r + .7152 * c.g + .0722 * c.b;
    // A warm sun (red > green > blue) whose luminance is at least V11's white 2.0 W/m² sun.
    expect(SUN.color.r).toBeGreaterThan(SUN.color.g); expect(SUN.color.g).toBeGreaterThan(SUN.color.b);
    expect(luminance(SUN.color) * SUN.strength).toBeGreaterThanOrEqual(manifest.lighting.sun.strength);
    expect(luminance(SUN.color) * SUN.strength).toBeLessThan(manifest.lighting.sun.strength * 1.15);
    // The sky fill is the baked probe, warmed and a little lower: key-to-fill rises, the blue cast drops.
    const probe = bandRadiance(manifest.lighting.probe, 16, 32), warm = bandRadiance(afternoonSky(manifest.lighting.probe), 16, 32);
    expect(warm[2] / warm[0]).toBeLessThan(probe[2] / probe[0]);
    expect(LIGHT_BALANCE.skyIntensity).toBeGreaterThanOrEqual(.8); expect(LIGHT_BALANCE.skyIntensity).toBeLessThanOrEqual(1);
    // Albedo: dirt, gravel and field warmer (red up, blue down); cladding toward teal (blue up, red down).
    for (const name of ["Terrain_VertexColor_PBR", "V10_PBR_WornGravelRoad"]) { const [r, , b] = ALBEDO_BALANCE[name]; expect(r).toBeGreaterThan(1); expect(b).toBeLessThan(1); }
    const [cr, , cb] = ALBEDO_BALANCE.V7_PBR_Weathered_Mint_Cladding; expect(cr).toBeLessThan(1); expect(cb).toBeGreaterThan(1);
    // No multiplier darkens a surface by more than a fifth: this is colour balance, not a darker scene.
    for (const tint of Object.values(ALBEDO_BALANCE)) expect(.2126 * tint[0] + .7152 * tint[1] + .0722 * tint[2]).toBeGreaterThan(.9);
    expect(FOLIAGE_ALBEDO.canopy![1]).toBeGreaterThan(1);
  });
  it("V17: tints each authored material once and paints the cladding building by building", () => {
    const root = new Group(), clad = new MeshStandardMaterial({ name: "V7_PBR_Weathered_Mint_Cladding" }), road = new MeshStandardMaterial({ name: "V10_PBR_WornGravelRoad" });
    const buildingA = new Group(), buildingB = new Group(), rootA = new Group();
    rootA.name = "05_Legacy_ROOT"; buildingA.name = "Legacy_USAC_Building"; buildingB.name = "Legacy_FeedStore";
    const walls = [new Mesh(new PlaneGeometry(), clad), new Mesh(new PlaneGeometry(), clad), new Mesh(new PlaneGeometry(), clad)];
    buildingA.add(walls[0], walls[1]); buildingB.add(walls[2]); rootA.add(buildingA, buildingB);
    const r1 = new Mesh(new PlaneGeometry(), road), r2 = new Mesh(new PlaneGeometry(), road);
    root.add(rootA, r1, r2);
    const report = applyLookMaterials(root);
    expect(report.claddingVariants).toBe(2);
    expect(walls[0].material).toBe(walls[1].material); expect(walls[0].material).not.toBe(walls[2].material);
    expect((walls[0].material).color.equals((walls[2].material).color)).toBe(false);
    // The shared road material was balanced once (both meshes share one replacement).
    expect(r1.material).toBe(r2.material);
    expect(road.color.r).toBeCloseTo(ALBEDO_BALANCE.V10_PBR_WornGravelRoad[0], 6);
    expect(claddingVariation("Legacy_USAC_Building")).toEqual(claddingVariation("Legacy_USAC_Building"));
  });
  it("fits a static high-resolution sun shadow to the facility", () => {
    const light = new DirectionalLight(), { texelMetres } = fitSunShadow(light);
    expect(texelMetres).toBeLessThan(.1);
    expect(light.shadow.autoUpdate).toBe(false);
    light.shadow.updateMatrices(light);
    const corners = [LOOK.shadowBounds.min, LOOK.shadowBounds.max, new Vector3(LOOK.shadowBounds.min.x, 0, LOOK.shadowBounds.max.z)];
    for (const corner of corners) {
      const p = corner.clone().project(light.shadow.camera);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(1.0001); expect(Math.abs(p.y)).toBeLessThanOrEqual(1.0001);
    }
    const gl = { shadowMap: { enabled: false, type: 0, autoUpdate: true, needsUpdate: false }, toneMapping: 0, toneMappingExposure: 0 };
    configureRenderer(gl as never);
    expect(gl).toMatchObject({ toneMapping: AgXToneMapping, toneMappingExposure: 1, shadowMap: { enabled: true, type: PCFShadowMap, autoUpdate: false, needsUpdate: true } });
  });
  it("shades conifer crowns by height, stand density and crown normals; alpha edges use coverage", () => {
    const source = new MeshStandardMaterial({ name: "V8_OriginalConifer_Impostor_MASK", alphaTest: .45 });
    const material = foliageMaterial(source, "canopy", { base: 0, height: 15, radius: 3.5 });
    expect(material.alphaToCoverage).toBe(true);
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: "#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>", fragmentShader: "#include <common>\n#include <normal_fragment_begin>\n#include <aomap_fragment>" };
    material.onBeforeCompile(shader as never, undefined as never);
    expect(shader.vertexShader).toContain("attribute float instanceForest;");
    expect(shader.vertexShader).toContain("objectNormal = normalize( vec3( position.x, amRadial * 0.55");
    expect(shader.fragmentShader).toContain("reflectedLight.indirectDiffuse *= sky;");
    expect(shader.fragmentShader).toContain("reflectedLight.directDiffuse *= sun;");
    expect(shader.uniforms).toHaveProperty("foliageCrown");
    expect(material.customProgramCacheKey()).toBe(foliageMaterial(source, "canopy", { base: 1, height: 14, radius: 3 }).customProgramCacheKey());
  });
  it("projects baked ground occlusion onto roads through world XZ and damps the pond's sky mirror", () => {
    expect(groundOcclusionUv(-184, -168)).toEqual([0, 0]); expect(groundOcclusionUv(160, 120)).toEqual([1, 1]);
    const ao = new Texture(), root = new Group();
    const ground = new Mesh(new PlaneGeometry(), new MeshStandardMaterial({ name: "Terrain_VertexColor_PBR", aoMap: ao }));
    const road = new Mesh(new PlaneGeometry(), new MeshStandardMaterial({ name: "V10_PBR_WornGravelRoad" }));
    const water = new Mesh(new PlaneGeometry(), new MeshStandardMaterial({ name: "Basin_Water" }));
    const bank = new Mesh(new PlaneGeometry(), new MeshStandardMaterial({ name: "CutBank_Rock" }));
    root.add(ground, road, water, bank);
    const report = applyLookMaterials(root);
    expect(report).toMatchObject({ groundOcclusion: true, roadMaterials: 1 });
    expect((bank.material).aoMap).toBe(ao);
    expect((water.material).envMapIntensity).toBe(WATER_REFLECTION);
    expect((road.material).customProgramCacheKey()).toBe("foundry-road-v13|foundry-snow-ground");
    expect(new Box3().setFromObject(root).isEmpty()).toBe(false);
  });
});

describe("V14 ground: no layer fights the terrain", () => {
  /** A planar-ground patch whose UVs were exported from its own origin, as V13's graded yard was. */
  function localMappedYard(origin: Vector3, material: MeshStandardMaterial) {
    const geometry = new PlaneGeometry(20, 12, 4, 3).rotateX(-Math.PI / 2);
    const position = geometry.getAttribute("position"), uv = geometry.getAttribute("uv");
    for (let i = 0; i < position.count; i++) {
      const [u, v] = groundOcclusionUv(position.getX(i), position.getZ(i));
      uv.setXY(i, u, v);
    }
    const yard = new Mesh(geometry, material);
    yard.name = "Legacy_IndustrialYard_Graded"; yard.position.copy(origin);
    return yard;
  }
  it("re-maps a locally mapped yard through world XZ and biases only its own copy of the terrain material", () => {
    const ao = new Texture(), root = new Group();
    const terrainMaterial = new MeshStandardMaterial({ name: "Terrain_VertexColor_PBR", aoMap: ao });
    const terrain = new Mesh(new PlaneGeometry(40, 40).rotateX(-Math.PI / 2), terrainMaterial);
    const tuv = terrain.geometry.getAttribute("uv"), tpos = terrain.geometry.getAttribute("position");
    for (let i = 0; i < tpos.count; i++) tuv.setXY(i, ...groundOcclusionUv(tpos.getX(i), tpos.getZ(i)));
    const yard = localMappedYard(new Vector3(-25, 6.634, -48.5), terrainMaterial);
    root.add(terrain, yard);
    expect(planarUvError(yard)).toBeGreaterThan(.05);
    const report = applyLookMaterials(root);
    expect(report.planarUvRepairs).toBe(1);
    expect(planarUvError(yard)).toBeLessThan(1e-6);
    expect(planarUvError(terrain)).toBeLessThan(1e-6);
    const biased = yard.material;
    expect(biased).not.toBe(terrainMaterial);
    expect(biased.aoMap).toBe(ao);
    expect([biased.polygonOffset, biased.polygonOffsetFactor, biased.polygonOffsetUnits]).toEqual([true, GROUND_OVERLAYS.Legacy_IndustrialYard_Graded.factor, GROUND_OVERLAYS.Legacy_IndustrialYard_Graded.units]);
    expect(terrain.material).toBe(terrainMaterial);
    expect(terrainMaterial.polygonOffset).toBe(false);
  });
  it("gives a yard with shared geometry its own UVs instead of rewriting the other user's", () => {
    const material = new MeshStandardMaterial({ name: "Terrain_VertexColor_PBR" });
    const yard = localMappedYard(new Vector3(-25, 6.6, -48.5), material);
    const twin = new Mesh(yard.geometry, material);
    const root = new Group(); root.add(yard, twin);
    const before = Array.from(twin.geometry.getAttribute("uv").array);
    applyLookMaterials(root);
    expect(yard.geometry).not.toBe(twin.geometry);
    expect(Array.from(twin.geometry.getAttribute("uv").array)).toEqual(before);
  });
  it("keeps roads in front of terrain and yard alike, and raises the near plane for depth precision", () => {
    const road = roadMaterial(new MeshStandardMaterial({ name: "V10_PBR_WornGravelRoad" }), new Texture());
    expect(road.polygonOffset).toBe(true);
    // Constant biases only: a slope factor would let the ground overdraw the feet of what stands on it.
    for (const bias of [ROAD_OFFSET, ...Object.values(GROUND_OVERLAYS)]) expect(bias.factor).toBe(0);
    expect(road.polygonOffsetUnits).toBeLessThan(GROUND_OVERLAYS.Legacy_IndustrialYard_Graded.units);
    expect(ROAD_OFFSET).toEqual({ factor: road.polygonOffsetFactor, units: road.polygonOffsetUnits });
    // 24-bit depth resolution at the plant (~433 m from the photograph camera): z^2 / (near * 2^24).
    const resolution = (near: number) => 433 ** 2 / (near * 2 ** 24);
    expect(resolution(BLENDER_CAMERA.near)).toBeLessThan(.006);
    expect(resolution(.5) / resolution(BLENDER_CAMERA.near)).toBeGreaterThanOrEqual(5);
  });
});
