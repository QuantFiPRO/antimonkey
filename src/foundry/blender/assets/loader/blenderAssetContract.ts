export interface GlbPreflight {
  bytes: number;
  nodes: number;
  meshes: number;
  instancingNodes: number;
  phases: string[];
}
/** Small independent worker-side check. Fail closed before creating GPU state if
 * a wrong, truncated or obsolete export was supplied by the asset pipeline. */
export function inspectBlenderGlb(buffer: ArrayBuffer): GlbPreflight {
  if (buffer.byteLength < 20) throw new Error("Truncated Foundry GLB");
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== buffer.byteLength) throw new Error("Invalid Foundry GLB header");
  const length = view.getUint32(12, true);
  if (view.getUint32(16, true) !== 0x4e4f534a || length > buffer.byteLength - 20) throw new Error("Invalid Foundry GLB JSON chunk");
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, length))) as {
    nodes?: { name?: string; extras?: { name?: string; foundryPhase?: string }; extensions?: Record<string, unknown> }[];
    meshes?: unknown[];
    scenes?: unknown[];
    buffers?: { uri?: string }[];
    images?: { uri?: string }[];
    extensionsUsed?: string[];
  };
  if (!json.nodes?.some(node => (node.extras?.name ?? node.name) === "EXPANSION_51x36_5m_APPROX")) throw new Error("V11 root missing from Foundry asset");
  if (json.scenes?.length !== 1) throw new Error("Foundry asset must contain exactly one shared scene");
  if ([...(json.buffers ?? []), ...(json.images ?? [])].some(item => item.uri && !item.uri.startsWith("data:"))) throw new Error("Foundry GLB must embed its buffers and textures");
  const phases = [...new Set(json.nodes.flatMap(node => node.extras?.foundryPhase ? [node.extras.foundryPhase] : []))].sort();
  for (const phase of ["foundation", "steel", "enclosure", "roof"]) if (!phases.includes(phase)) throw new Error(`Foundry construction phase missing: ${phase}`);
  const instancingNodes = json.nodes.filter(node => node.extensions?.EXT_mesh_gpu_instancing).length;
  if (!instancingNodes) throw new Error("Foundry vegetation instancing is missing");
  return { bytes: buffer.byteLength, nodes: json.nodes.length, meshes: json.meshes?.length ?? 0, instancingNodes, phases };
}
