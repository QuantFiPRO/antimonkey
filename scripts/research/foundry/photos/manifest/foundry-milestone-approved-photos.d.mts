import type { ApprovedMilestonePhoto } from "../runtime/foundry-milestone-photos.mjs";

export const FOUNDRY_MILESTONE_PHOTO_DIR: string;
export const FOUNDRY_MILESTONE_ASSET_PREFIX: string;
export const approvedMilestonePhotos: Readonly<Record<string, Readonly<ApprovedMilestonePhoto>>>;
