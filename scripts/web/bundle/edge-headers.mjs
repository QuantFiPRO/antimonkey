// Cloudflare static-asset response headers for antimonkey.app, emitted as dist-public/_headers.
// Hashed build files never change under their name, so browsers keep them for a year instead of revalidating
// every chunk on every visit. Data snapshots change with the nightly deploy, so they get five minutes.
// index.html keeps Cloudflare's default (must-revalidate), which is what lets a deploy reach visitors at once.
export const EDGE_HEADERS = `/assets/*
  Cache-Control: public, max-age=31536000, immutable
/data/public/*
  Cache-Control: public, max-age=300, must-revalidate
/brand/*
  Cache-Control: public, max-age=86400
`;

/** @returns {import("vite").Plugin} */
export function edgeHeadersPlugin() {
  return {
    name: "antimonkey-edge-headers",
    generateBundle() { this.emitFile({ type: "asset", fileName: "_headers", source: EDGE_HEADERS }); },
  };
}
