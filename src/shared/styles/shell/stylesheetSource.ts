const sheets = import.meta.glob<string>("/src/shared/styles/**/*.css", { query: "?raw", import: "default", eager: true });

/** Read a stylesheet and its local imports in cascade order for source contracts. */
export function stylesheetSource(name: string): string {
  const path = Object.keys(sheets).find((entry) => entry.endsWith(`/${name}`));
  if (path === undefined) throw new Error(`Missing stylesheet: ${name}`);
  return expandStylesheet(path);
}

function expandStylesheet(path: string): string {
  const source = sheets[path];
  if (source === undefined) throw new Error(`Missing stylesheet: ${path}`);
  return source.replace(/^@import "(\.{1,2}\/[^"]+)";$/gm, (_rule, specifier: string) =>
    expandStylesheet(new URL(specifier, `https://styles.invalid${path}`).pathname));
}

/** Collect exact selector declarations in their cascade order. */
export function stylesheetRule(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [...css.matchAll(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`, "g"))].map(match => match[1]).join(";");
}
