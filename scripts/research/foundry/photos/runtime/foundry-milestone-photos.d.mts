import type { Plugin } from "vite";
export const FOUNDRY_MILESTONE_PHOTO_MODULE: "virtual:foundry-milestone-photos";
export const FOUNDRY_MILESTONE_PHOTO_SETTINGS: { readonly edge: number; readonly quality: number };
export const FOUNDRY_MILESTONE_ASSET_PREFIX: string;
export interface MilestonePhotoJob { source: string; target: string; edge: number; quality: number; python?: string }
export function optimizeMilestonePhoto(job: MilestonePhotoJob): Promise<void>;
export interface ApprovedMilestonePhoto { file: string; sha256: string; bytes: number; width: number; height: number; originalSha256: string }
export function readApprovedPhoto(options: { repoRoot?: string; photoId: string; entry: ApprovedMilestonePhoto; dir?: string }): Promise<{ file: string; bytes: Buffer }>;
export function foundryMilestonePhotosPlugin(options?: {
  repoRoot?: string;
  approved?: Record<string, ApprovedMilestonePhoto>;
  dir?: string;
}): Plugin;
