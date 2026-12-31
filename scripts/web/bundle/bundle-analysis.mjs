import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { gzipSync } from "node:zlib";

/** Opt-in Rollup evidence; never emits analysis or source paths into either app. */
export function bundleAnalysisPlugin(reportPath) {
  return {
    name: "antimonkey-bundle-analysis",
    writeBundle(_options, bundle) {
      if (!reportPath) return;
      const chunks = Object.values(bundle).filter(item => item.type === "chunk").map(chunk => ({
        file: chunk.fileName, entry: chunk.isEntry, imports: chunk.imports,
        dynamicImports: chunk.dynamicImports, bytes: Buffer.byteLength(chunk.code),
        gzipBytes: gzipSync(chunk.code).length,
        modules: Object.entries(chunk.modules).map(([id, module]) => ({
          id: id.replaceAll("\\", "/"), renderedBytes: module.renderedLength,
        })).sort((a, b) => b.renderedBytes - a.renderedBytes),
      })).sort((a, b) => b.bytes - a.bytes);
      const closure = roots => {
        const seen = new Set();
        const visit = file => {
          if (seen.has(file)) return;
          const chunk = chunks.find(item => item.file === file);
          if (!chunk) return;
          seen.add(file); chunk.imports.forEach(visit);
        };
        roots.forEach(visit);
        const files = chunks.filter(chunk => seen.has(chunk.file));
        return { files: [...seen], bytes: files.reduce((sum, c) => sum + c.bytes, 0),
          gzipBytes: files.reduce((sum, c) => sum + c.gzipBytes, 0) };
      };
      const entryFiles = chunks.filter(chunk => chunk.entry).map(chunk => chunk.file);
      const desktop = chunks.find(chunk => chunk.modules.some(module => module.id.endsWith("/src/desktop/shell/app/DesktopApp.tsx")));
      mkdirSync(dirname(reportPath), { recursive: true });
      writeFileSync(reportPath, JSON.stringify({
        initial: closure(entryFiles),
        dashboard: closure([...entryFiles, ...(desktop ? [desktop.file] : [])]),
        chunks,
      }, null, 2));
    },
  };
}
