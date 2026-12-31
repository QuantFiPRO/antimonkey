import { ATLAS_ORIGINAL_WESTERN_SITES } from "./atlasOriginalWesternSites";
import type { AtlasSite } from "../../inventory/atlasTypes";
import { atlasCanadianSites } from "../americas/atlasCanadianSites";
import { atlasAustralianSites } from "../international/atlasAustralianSites";
import { atlasResearchedSites } from "../../research/atlasResearchedSites";

export const ATLAS_ORIGINAL_SITES: readonly AtlasSite[] = [
  ...ATLAS_ORIGINAL_WESTERN_SITES,
  ...atlasCanadianSites,
  ...atlasAustralianSites,
  ...atlasResearchedSites,
];
