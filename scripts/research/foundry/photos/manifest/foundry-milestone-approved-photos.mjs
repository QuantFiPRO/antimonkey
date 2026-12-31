/**
 * The narrow, explicit allowlist of Foundry milestone photographs that may ship in BOTH builds.
 *
 * Each entry is a committed, web-optimized derivative under src/foundry/milestone-photos/ (720 px long
 * edge, progressive JPEG, metadata stripped, made by scripts/research/foundry/photos/prepare/foundry-milestone-photos-prepare.mjs).
 * Nothing else is ever emitted: the Vite plugin imports exactly these files after checking their
 * SHA-256, and the public bundle guard accepts an emitted milestone image only when its bytes match
 * one of these digests. Arbitrary files under references/, in other folders or with other bytes
 * stay excluded, whatever they are called.
 *
 * `originalSha256` fingerprints the full-size source the derivative was made from; the source itself
 * is never committed. Rights and credit text live with the notice copy in src/foundry/ui/status/milestones/milestonePhotos.ts
 * and docs/foundry-milestone-photo-rights.md.
 */
export const FOUNDRY_MILESTONE_PHOTO_DIR = "src/foundry/milestone-photos";

export const approvedMilestonePhotos = Object.freeze({});

/** Every emitted photograph is named `foundry-milestone-<photo id>-<hash>.jpg`. */
export const FOUNDRY_MILESTONE_ASSET_PREFIX = "foundry-milestone-";
