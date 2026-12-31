import { memo, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  BufferGeometry, Color, CylinderGeometry, DataTexture, Float32BufferAttribute, IcosahedronGeometry, LinearFilter, MeshStandardMaterial, Object3D, RGBAFormat, RGFormat,
  UnsignedByteType, type InstancedMesh,
} from "three";
import { TERRAIN, VALLEY_Y, creekZ } from "../layout/layout";
import { inMineWorks, mineCutDepth } from "../../../operations/construction/earthworks";
import { unpackGeometry, type LandscapeData } from "../../landscape/worker/landscapePreparation";
import {
  CROWN_VARIANTS, GROUND_GLSL, crownGeometries, liveShadowCoverage,
  type Boulder, type CrownKind, type Shrub, type Tree,
} from "../../landscape/landscape";

/** The creek: a ribbon of water a little below the valley floor, in its carved channel. */
function buildCreek() {
  const geometry = new BufferGeometry(), positions: number[] = [], indices: number[] = [];
  for (let x = -TERRAIN.width / 2, i = 0; x <= TERRAIN.width / 2; x += 2, i++) {
    const z = creekZ(x), half = 1.9 + 0.5 * Math.sin(x * 0.13), y = VALLEY_Y - 0.8;
    positions.push(x, y, z - half, x, y, z + half);
    if (i > 0) { const a = (i - 1) * 2; indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  }
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** A data texture sampled smoothly in world space. */
function dataTexture(data: Uint8Array, width: number, height: number, format: typeof RGFormat | typeof RGBAFormat) {
  const texture = new DataTexture(data, width, height, format, UnsignedByteType);
  texture.magFilter = LinearFilter; texture.minFilter = LinearFilter; texture.needsUpdate = true;
  return texture;
}
/** The terrain's material: natural vertex colours, the site map's earthworks, hillshade and canopy shade, all in world space. */
function groundMaterial(canopy: DataTexture, site: DataTexture) {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  material.onBeforeCompile = shader => {
    shader.uniforms.amCanopy = { value: canopy };
    shader.uniforms.amSite = { value: site };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aGround;\nvarying vec4 vAmGround;\nvarying vec3 vAmWorld;\nvarying vec3 vAmNormalW;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAmGround = aGround;\nvAmWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvAmNormalW = normalize(mat3(modelMatrix) * objectNormal);");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${GROUND_GLSL}`)
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = amGroundDetail(diffuseColor.rgb, vAmWorld, vAmGround);");
  };
  material.customProgramCacheKey = () => "foundry-ground";
  return material;
}

type Plant = Tree | Shrub;
/** One crown variant's instances. Those the live shadow map reaches cast and take live shadows; the rest rely on the baked ones. */
function Crowns({ geometry, material, items, live }: { geometry: BufferGeometry; material: MeshStandardMaterial; items: readonly Plant[]; live: boolean }) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const object = new Object3D(), color = new Color();
    items.forEach((item, index) => {
      object.position.set(item.x, item.y, item.z);
      object.rotation.set(Math.sin(item.rotation * 3) * .025, item.rotation, Math.cos(item.rotation * 2) * .025);
      object.scale.set(item.radius * (1 + .12 * Math.sin(item.rotation * 5)), item.height, item.radius * (1 + .1 * Math.cos(item.rotation * 3))); object.updateMatrix();
      mesh.setMatrixAt(index, object.matrix); mesh.setColorAt(index, color.setRGB(item.color[0], item.color[1], item.color[2]));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items]);
  return <instancedMesh ref={ref} args={[geometry, material, items.length]} castShadow={live} receiveShadow={live} />;
}
/** Boulders and outcrops: one draw for all of them. */
function Boulders({ items, material }: { items: readonly Boulder[]; material: MeshStandardMaterial }) {
  const ref = useRef<InstancedMesh>(null);
  const geometry = useMemo(() => new IcosahedronGeometry(0.5, 1), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const object = new Object3D(), color = new Color();
    items.forEach((item, index) => {
      object.position.set(item.x, item.y + item.height * 0.18, item.z); object.rotation.set(0, item.rotation, 0); object.scale.set(item.size, item.height, item.size * 0.8); object.updateMatrix();
      mesh.setMatrixAt(index, object.matrix); mesh.setColorAt(index, color.setRGB(item.color[0], item.color[1], item.color[2]));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items]);
  return <instancedMesh ref={ref} args={[geometry, material, items.length]} castShadow receiveShadow />;
}

const KINDS: readonly CrownKind[] = ["fir", "pine", "broadleaf", "shrub"];
/** Narrow visible trunks anchor open pine crowns to the steep ground, in one draw. */
function Trunks({ trees }: { trees: readonly Tree[] }) {
  const mesh = useRef<InstancedMesh>(null);
  const geometry = useMemo(() => new CylinderGeometry(.65, 1, 1, 6), []);
  const material = useMemo(() => new MeshStandardMaterial({ color: "#625a46", roughness: 1 }), []);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const object = new Object3D();
    trees.forEach((tree, i) => {
      const height = tree.height * .7;
      object.position.set(tree.x, tree.y + height / 2, tree.z); object.scale.set(tree.radius * .085, height, tree.radius * .085); object.updateMatrix(); mesh.current!.setMatrixAt(i, object.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true; mesh.current.computeBoundingSphere();
  }, [trees]);
  return <instancedMesh ref={mesh} args={[geometry, material, trees.length]} receiveShadow />;
}

/**
 * The valley round the plant: graded terrain, creek, rocks, and every tree and
 * shrub, from the pure landscape model. Built once per scene; everything is static.
 */
export const Landscape = memo(function Landscape({ prepared, disturbed = false }: { prepared: LandscapeData; disturbed?: boolean }) {
  const land = useMemo(() => {
    const { trees, shrubs, boulders, canopy: map, site } = prepared;
    const canopy = dataTexture(map.data, map.width, map.height, RGFormat), siteTexture = dataTexture(site.data, site.width, site.height, RGBAFormat);
    const crowns = Object.fromEntries(KINDS.map(kind => [kind, crownGeometries(kind)])) as Record<CrownKind, BufferGeometry[]>;
    const groups: { key: string; geometry: BufferGeometry; live: boolean; items: readonly Plant[] }[] = [];
    for (const kind of KINDS) {
      const plants: readonly Plant[] = kind === "shrub" ? shrubs : trees.filter(tree => tree.kind === kind);
      for (let variant = 0; variant < CROWN_VARIANTS; variant++) {
        const mine = plants.filter(plant => plant.variant === variant);
        // Shrubs are too low to throw a shadow worth a second pass; their shade is in the canopy map.
        const split = kind === "shrub" ? [{ live: false, items: mine }]
          : [true, false].map(live => ({ live, items: mine.filter(plant => (liveShadowCoverage(plant.x, plant.y, plant.z) > 0) === live) }));
        for (const { live, items } of split) if (items.length) groups.push({ key: `${kind}-${variant}-${live ? "live" : "baked"}`, geometry: crowns[kind][variant], live, items });
      }
    }
    return {
      terrain: unpackGeometry(prepared.terrain), creek: buildCreek(), canopy, site: siteTexture, ground: groundMaterial(canopy, siteTexture), crowns, groups, boulders, trees,
      foliage: new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }),
      stone: new MeshStandardMaterial({ roughness: 0.92, metalness: 0, flatShading: true }),
    };
  }, [prepared]);
  const basePositions = useMemo(() => new Float32Array(land.terrain.getAttribute("position").array), [land]);
  const baseColors = useMemo(() => new Float32Array(land.terrain.getAttribute("color").array), [land]);
  const baseGround = useMemo(() => new Float32Array(land.terrain.getAttribute("aGround").array), [land]);
  const previousDisturbed = useRef(false);
  useLayoutEffect(() => {
    // The worker supplied the complete undisturbed geometry, including normals.
    // Avoid rewriting 101k vertices and recomputing normals on initial mount.
    if (previousDisturbed.current === disturbed) return;
    previousDisturbed.current = disturbed;
    const position = land.terrain.getAttribute("position"), color = land.terrain.getAttribute("color"), ground = land.terrain.getAttribute("aGround");
    for (let i = 0; i < position.count; i++) {
      const cut = disturbed ? mineCutDepth(position.getX(i), position.getZ(i)) : 0;
      position.setY(i, basePositions[i * 3 + 1] - cut);
      color.setXYZ(i, cut > .1 ? .44 : baseColors[i * 3], cut > .1 ? .38 : baseColors[i * 3 + 1], cut > .1 ? .27 : baseColors[i * 3 + 2]);
      ground.setXYZ(i, cut > .1 ? 0 : baseGround[i * 4], cut > .1 ? 1 : baseGround[i * 4 + 1], cut > .1 ? 0 : baseGround[i * 4 + 2]);
    }
    position.needsUpdate = true; color.needsUpdate = true; ground.needsUpdate = true; land.terrain.computeVertexNormals();
  }, [land, basePositions, baseColors, baseGround, disturbed]);
  useEffect(() => () => {
    land.terrain.dispose(); land.creek.dispose(); land.canopy.dispose(); land.site.dispose(); land.ground.dispose(); land.foliage.dispose(); land.stone.dispose();
    for (const geometries of Object.values(land.crowns)) for (const geometry of geometries) geometry.dispose();
  }, [land]);
  const visibleGroups = useMemo(() => land.groups.map(group => ({ ...group, items: disturbed ? group.items.filter(p => !inMineWorks(p.x, p.z, 2)) : group.items })), [land.groups, disturbed]);
  const trunks = useMemo(() => land.trees.filter(p => Math.abs(p.x) < 115 && Math.abs(p.z) < 86 && (!disturbed || !inMineWorks(p.x, p.z, 2))), [land, disturbed]);
  const rocks = useMemo(() => disturbed ? land.boulders.filter(p => !inMineWorks(p.x, p.z, 1)) : land.boulders, [land, disturbed]);
  return <group>
    <mesh geometry={land.terrain} material={land.ground} receiveShadow />
    <mesh geometry={land.creek}><meshStandardMaterial color="#34545a" roughness={0.16} metalness={0.15} /></mesh>
    <Boulders items={rocks} material={land.stone} />
    <Trunks trees={trunks} />
    {visibleGroups.map(group => <Crowns key={`${group.key}-${group.items.length}`} geometry={group.geometry} material={land.foliage} items={group.items} live={group.live} />)}
  </group>;
});
