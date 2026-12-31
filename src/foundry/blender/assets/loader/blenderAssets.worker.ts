import { inspectBlenderGlb } from "./blenderAssetContract";

/** Fetch/preflight run outside the orb's thread. Ownership of the binary transfers
 * back once; there is no second full scene or copy of the vegetation payload. */
self.onmessage = async (event: MessageEvent<{ url: string }>) => {
  let stage = "asset-fetch";
  try {
    self.postMessage({ progress: { stage, details: { transport: "worker" } } });
    const response = await fetch(event.data.url);
    self.postMessage({ progress: { stage, details: { transport: "worker", status: response.status, contentType: response.headers.get("content-type") } } });
    if (!response.ok) throw new Error(`Foundry asset request failed (${response.status})`);
    const buffer = await response.arrayBuffer();
    stage = "glb-preflight";
    self.postMessage({ progress: { stage, details: { bytes: buffer.byteLength } } });
    const preflight = inspectBlenderGlb(buffer);
    self.postMessage({ buffer, preflight }, { transfer: [buffer] });
  } catch (error) { self.postMessage({ stage, error: error instanceof Error ? error.message : "Foundry asset load failed" }); }
};
