// The text rules the public bundle guard applies to every emitted text artifact, in one place so the guard and
// the Fedora transcript sync (which must hold back a record the guard would reject) cannot drift apart.
// Dependency-free on purpose: the sync runs on Fedora from /opt with no node_modules. That is a COPY: after
// editing this file, re-run scripts/research/imports/transcripts/sync/install.sh on Fedora.

/** Local filesystem and database markers. Global flag: use matchAll, never test. */
export const PRIVATE_PATH = /(?:^|[\s"'`(}])(?:[A-Za-z]:[\\/]|\/(?:home|Users|var\/lib)\/)|file:\/\/|\.(?:sqlite3?|db)\b|\bAppData\b|\bAPP(?:DATA|CACHE)\b/gi;

/** Output that may never reach the public bundle. */
export const FORBIDDEN_OUTPUT = [
  { label: "Tauri package import", pattern: /@tauri-apps\// },
  { label: "Tauri runtime bridge", pattern: /__(?:TAURI|TAURI_INTERNALS__)__|ipc:\/\/localhost/i },
  { label: "Content admin storage key", pattern: /antimonkey:content/i },
  { label: "Checklist functionality", pattern: /antimonkey:checklist|checklist-(?:page|container|header|item|settings|sidebar)/i },
  { label: "Leadership page", pattern: /antimonkey:leadership|\blead-(?:row|scroll|editor|group-header|add-btn|badge-)/i },
  { label: "desktop-only navigation", pattern: /\blabel\s*:\s*["'](?:Leadership|Offtake|Content|Options Flow|Deliveries)["']/ },
  // Desktop-only beta page: its styles, order numbers and quote must never reach the web build.
  { label: "desktop-only Deliveries page", pattern: /\bdlv-(?:page|chart|bar|table|lane|rows?)\b|SP8000-2[56]-F-00\d\d|2 yrs, not 5/ },
  { label: "desktop/private adapter module", pattern: /\/src\/(?:desktop|private|api)\//i },
  { label: "Influx token variable", pattern: /VITE_INFLUX_TOKEN/ },
  { label: "private Tailscale host", pattern: /[a-z0-9-]+\.[a-z0-9-]+\.ts\.net/i },
  { label: "admin deploy status", pattern: /web_deploys|get_deploy_status|ANTIMONKEY_DEPLOY_KEY|ANTIMONKEY_ADMIN|deploy-status/ },
  { label: "the retired public notes feed", pattern: /public-notes/i },
  { label: "private financial book adapter, full letter or supplied artwork", pattern: /virtual:financial-book-assets|FinancialBookDesktop|privateShareholderLetter(?:Pages|Blocks|Source)|sourcePdfSha256|shareholderLetterFullText|references\/other-facilities|references\/financial-book|references\/Letter-to-Shareholders|references\/analysts|analystCoverageCovers|financial-book-v[123456]/i },
  // Path-shaped: Foundry chunks may name their Blender working files (references/thompson-falls/blender-v11/...), never a photograph.
  // The approved milestone images the bundle emits are checked by name and bytes against the allowlist below.
  { label: "private Foundry milestone photograph", pattern: /references\/thompson-falls\/(?:milestone-photos\/|[^/\s"'`]+\.(?:jfif|jpe?g|png|webp|heic)\b)|foundry-milestone-photo-paths/i },
];

/**
 * The guard also scans every text artifact (transcripts.json included) for names of the approved photograph
 * files and checks each against the files it emitted. A transcript has no business naming one, so the sync
 * simply holds back text that does. The guard's own scan stays in guard-public-bundle.mjs.
 */
export const PHOTO_REFERENCES = [
  { label: "public photograph reference", pattern: /public-photo-[\w-]+\.jpg\b/ },
  { label: "Foundry milestone photograph reference", pattern: /foundry-milestone-[\w-]+\.(?:jpe?g|jfif|png|webp|avif|gif|heic)\b/i },
];

/** The label of every rule `text` breaks; empty when the text may be published. */
export function publicTextBlockers(text) {
  const labels = [...FORBIDDEN_OUTPUT, ...PHOTO_REFERENCES].filter(rule => rule.pattern.test(text)).map(rule => rule.label);
  if ([...text.matchAll(PRIVATE_PATH)].length > 0) labels.push("local filesystem or database path");
  return labels;
}
