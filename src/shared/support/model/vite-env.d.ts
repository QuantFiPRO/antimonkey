/// <reference types="vite/client" />

declare module "*?url&inline" {
  const dataUri: string;
  export default dataUri;
}

/**
 * Foundry milestone photographs by photo id (src/foundry/ui/status/milestones/milestonePhotos.ts). Both builds map each
 * allowlisted, committed photograph (scripts/research/foundry/photos/manifest/foundry-milestone-approved-photos.mjs) to its bundled URL.
 */
declare module "virtual:foundry-milestone-photos" {
  const urls: Readonly<Record<string, string>>;
  export default urls;
}

declare module "virtual:financial-book-assets" {
  const assets: {
    modelUrl: string;
    /** The official USAC lockup on black. */
    logoDataUri: string;
    /** The supplied letter's letterhead and signature, when extracted locally. */
    letterheadDataUri?: string;
    signatureDataUri?: string;
    photographs: Partial<Record<import("../../../financial-book/edition/state/config").FinancialBookPageId,
      import("../../../financial-book/edition/media/photographs").FinancialBookPhotographSource>>;
    coverPhotograph: import("../../../financial-book/edition/media/photographs").FinancialBookPhotographSource | null;
    /** First-page renders of supplied analyst reports, by manifest id. */
    analystCovers: Record<string, string>;
    letterPages?: readonly import("../../data/financial-book/company/shareholderLetter").ShareholderLetterPage[];
  };
  export default assets;
}
