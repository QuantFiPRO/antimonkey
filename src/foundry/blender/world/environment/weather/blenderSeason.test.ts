import { describe, expect, it } from "vitest";
import { Group, Mesh, MeshStandardMaterial, PlaneGeometry, ShaderLib, Texture } from "three";
import { SNOW, SNOW_SHADE, SNOW_SURFACES, SNOW_TRACKS, applySnowSeason, snowCover, snowShade, withSnow } from "./blenderSeason";
import { applyLookMaterials, roadMaterial } from "../light/blenderLook";
import { FOUNDRY_RANGE } from "../../../../../shared/data/foundryLedger";
import { dayTime } from "../../../../operations/production/model";
import { testTimeout } from "../../../../../shared/support/lib/testTimeout";

const day = (date: string) => dayTime(date);
const shaderOf = (lib: { vertexShader: string; fragmentShader: string }) => ({ uniforms: {} as Record<string, { value: unknown }>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader });

describe("seasonal snow on open ground", () => {
  const winters = [2025, 2026, 2027];
  it("is bare from late April to late October, open and shaded ground alike", () => {
    for (const date of ["2025-07-01", "2025-10-15", "2025-10-27", "2026-04-25", "2026-05-01", "2026-08-20", "2027-06-15", "2028-04-28", "2028-09-30"]) {
      expect(snowCover(day(date)), date).toBe(0);
      expect(snowShade(day(date)), date).toBe(0);
    }
  });
  it("lies full and persistent from early December through February", () => {
    for (const year of winters) for (const date of [`${year}-12-10`, `${year}-12-25`, `${year + 1}-01-15`, `${year + 1}-02-05`, `${year + 1}-02-18`]) {
      expect(snowCover(day(date)), date).toBe(1);
      expect(snowShade(day(date)), date).toBe(1);
    }
  });
  it("opens with light November dustings that come and go before the lasting cover builds", () => {
    for (const year of winters) {
      const november = Array.from({ length: 15 }, (_, k) => snowCover(day(`${year}-11-${String(k + 1).padStart(2, "0")}`)));
      expect(Math.max(...november), `${year}`).toBeGreaterThan(.1);
      expect(Math.max(...november), `${year}`).toBeLessThan(.4);
      // At least one dusting melts back off before the next one falls.
      const peak = november.indexOf(Math.max(...november));
      expect(november.some((cover, k) => Math.abs(k - peak) > 1 && cover < Math.max(...november) * .5), `${year}`).toBe(true);
      expect(snowCover(day(`${year}-11-10`)), `${year}`).toBeLessThan(.4);
      // Building through late November, nearly complete at the start of December.
      expect(snowCover(day(`${year}-11-26`)), `${year}`).toBeGreaterThan(.2);
      expect(snowCover(day(`${year}-12-01`)), `${year}`).toBeGreaterThan(.6);
    }
  });
  it("melts out patchily through March, shaded ground last, with traces into April", () => {
    for (const year of winters.map(year => year + 1)) {
      const march1 = snowCover(day(`${year}-03-01`)), march20 = snowCover(day(`${year}-03-20`));
      expect(march1).toBeGreaterThan(.8); expect(march1).toBeLessThan(1);
      expect(march20).toBeGreaterThan(.05); expect(march20).toBeLessThan(.5);
      expect(snowShade(day(`${year}-03-20`))).toBeGreaterThan(march20 + .3);
      // Open ground is clear by April 10; shaded, north-facing ground still holds a trace.
      expect(snowCover(day(`${year}-04-10`))).toBe(0);
      expect(snowShade(day(`${year}-04-10`))).toBeGreaterThan(0);
      expect(snowShade(day(`${year}-04-10`))).toBeLessThan(.3);
      expect(snowShade(day(`${year}-04-22`))).toBe(0);
    }
  });
  it("is deterministic from the date, varies a little winter to winter, and never pops", () => {
    expect(snowCover(day("2026-11-14"))).toBe(snowCover(day("2026-11-14")));
    const starts = winters.map(year => snowCover(day(`${year}-11-28`)));
    expect(new Set(starts.map(value => value.toFixed(3))).size).toBeGreaterThan(1);
    // Hour to hour the cover moves gently (the scene re-evaluates once per hour of history);
    // shaded ground always holds at least what open ground does.
    let previous = snowCover(dayTime(FOUNDRY_RANGE.start)), previousShade = snowShade(dayTime(FOUNDRY_RANGE.start));
    for (let at = dayTime(FOUNDRY_RANGE.start); at <= dayTime(FOUNDRY_RANGE.end); at += 3_600_000) {
      const cover = snowCover(at), shade = snowShade(at);
      expect(Math.abs(cover - previous)).toBeLessThan(.012);
      expect(Math.abs(shade - previousShade)).toBeLessThan(.012);
      expect(shade).toBeGreaterThanOrEqual(cover);
      previous = cover; previousShade = shade;
    }
  }, testTimeout(20_000));
  it("writes both season uniforms from one call", () => {
    applySnowSeason(day("2027-03-20"));
    expect(SNOW.value).toBe(snowCover(day("2027-03-20")));
    expect(SNOW_SHADE.value).toBe(snowShade(day("2027-03-20")));
    applySnowSeason(day("2027-07-20"));
    expect(SNOW.value).toBe(0); expect(SNOW_SHADE.value).toBe(0);
  });
  it("edits only the colour of ground materials, after any edit they already carry", () => {
    const terrain = withSnow(new MeshStandardMaterial({ name: "Terrain_VertexColor_PBR" }), 1, "ground");
    const shader = shaderOf(ShaderLib.standard);
    terrain.onBeforeCompile(shader as never, undefined as never);
    expect(shader.vertexShader).toContain("vAmSnowUp = amSnowNormal.y;");
    expect(shader.vertexShader).toContain("vAmSnowNorth = -amSnowNormal.z;");
    expect(shader.fragmentShader).toContain("diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( 0.80, 0.82, 0.86 ), vec3( 0.86, 0.88, 0.91 ), amBerm ), amMask * 0.94 );");
    expect(shader.fragmentShader).toContain("texture2D( aoMap, vAoMapUv )");
    expect(shader.fragmentShader).toContain("texture2D( foundrySnowTracks,");
    expect(shader.uniforms.foundrySnow).toBe(SNOW);
    expect(shader.uniforms.foundrySnowShade).toBe(SNOW_SHADE);
    expect(shader.uniforms.foundrySnowTracks).toBe(SNOW_TRACKS);
    // The first ground material installs the site's tracks (the near-ground grid) once.
    expect((SNOW_TRACKS.value.image as { width: number }).width).toBe(1024);
    // Everything the season adds sits behind one uniform-only branch: with both values at 0
    // (summer) the colour is exactly the material's own.
    const added = shader.fragmentShader.split("#include <color_fragment>")[1].split("#include <")[0].trim();
    expect(added.startsWith("if ( max( foundrySnow, foundrySnowShade ) * foundrySnowScale > 0.001 ) {")).toBe(true);
    expect(added.endsWith("}")).toBe(true);
    // Distant ridges follow the lingering season but carry no tracks.
    const ridge = withSnow(new MeshStandardMaterial({ name: "V7_Baked_DistantForestGround" }), .34, "ridge");
    const ridgeShader = shaderOf(ShaderLib.standard);
    ridge.onBeforeCompile(ridgeShader as never, undefined as never);
    expect(ridgeShader.fragmentShader).not.toContain("texture2D( foundrySnowTracks,");
    expect(ridgeShader.fragmentShader).toContain("amShade = max( amShade, 0.85 );");
    // Roads keep their occlusion projection and gain the (lighter) cover; their program key says both.
    const road = withSnow(roadMaterial(new MeshStandardMaterial({ name: "V10_PBR_WornGravelRoad" }), new Texture()), SNOW_SURFACES.V10_PBR_WornGravelRoad.scale, "ground");
    const roadShader = shaderOf(ShaderLib.standard);
    road.onBeforeCompile(roadShader as never, undefined as never);
    expect(roadShader.fragmentShader).toContain("float amGroundAo");
    expect(roadShader.fragmentShader).toContain("float amCover = amSeason * foundrySnowScale;");
    expect(road.customProgramCacheKey()).toBe("foundry-road-v13|foundry-snow-ground");
    expect((roadShader.uniforms.foundrySnowScale as { value: number }).value).toBeLessThan(SNOW_SURFACES.Legacy_IndustrialYard_Graded.scale);
  });
  it("never lets two differently edited materials share a program", () => {
    const tinted = new MeshStandardMaterial(), shaded = new MeshStandardMaterial();
    tinted.onBeforeCompile = shader => { shader.fragmentShader += "// tint"; };
    shaded.onBeforeCompile = shader => { shader.fragmentShader += "// shade"; };
    withSnow(tinted, 1, "ground"); withSnow(shaded, 1, "ground");
    expect(tinted.customProgramCacheKey()).not.toBe(shaded.customProgramCacheKey());
    // Two untouched ground materials share one (identical) program.
    const a = withSnow(new MeshStandardMaterial(), 1, "ground"), b = withSnow(new MeshStandardMaterial(), .5, "ground");
    expect(a.customProgramCacheKey()).toBe(b.customProgramCacheKey());
    expect(withSnow(new MeshStandardMaterial(), .3, "ridge").customProgramCacheKey()).not.toBe(a.customProgramCacheKey());
  });
  it("covers terrain, yard, bank, roads and distant ridges, never roofs, walls or trees", () => {
    const root = new Group();
    const named = (mesh: string, material: string) => { const item = new Mesh(new PlaneGeometry(), new MeshStandardMaterial({ name: material })); item.name = mesh; root.add(item); return item; };
    const terrain = named("Terrain_Valley_GradedBanks", "Terrain_VertexColor_PBR");
    const ridge = named("Terrain_Distant_Montana_Ridges", "V7_Baked_DistantForestGround");
    const roof = named("Legacy_Green_West_Roof", "PBR_Weathered_GalvanizedRoof");
    const walls = named("Legacy_Red_Frontage_Walls", "PBR_Red_LegacySheet");
    const report = applyLookMaterials(root);
    expect(report.snowMaterials).toBe(2);
    expect((terrain.material).userData.foundrySnow.foundrySnowScale.value).toBe(1);
    expect((ridge.material).userData.foundrySnow.foundrySnowScale.value).toBe(SNOW_SURFACES.V7_Baked_DistantForestGround.scale);
    for (const mesh of [roof, walls]) expect((mesh.material).userData.foundrySnow).toBeUndefined();
    // The trodden yard holds less than open ground, the plowed roads less still.
    expect(SNOW_SURFACES.Legacy_IndustrialYard_Graded.scale).toBeLessThan(1);
    expect(SNOW_SURFACES.V10_PBR_WornGravelRoad.scale).toBeLessThan(SNOW_SURFACES.Legacy_IndustrialYard_Graded.scale);
  });
});
