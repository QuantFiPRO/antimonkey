import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

/**
 * The book GLB ships with lossless EXT_meshopt_compression (see
 * scripts/financial-book/assets/meshopt-glb.mjs). The decoder's WebAssembly is
 * inlined in this module, so the web and desktop builds need no extra files.
 */
export const bookModelLoader = () => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
