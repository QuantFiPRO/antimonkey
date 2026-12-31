import type { Plugin } from "vite";
export function financialBookRuntimeAssetsPlugin(options?: {
  repoRoot?: string;
  includeLocalArtwork?: boolean;
  artworkPaths?: Record<string, string>;
  letterArtworkPaths?: Record<string, string>;
  analystReportPaths?: Record<string, string>;
}): Plugin;
