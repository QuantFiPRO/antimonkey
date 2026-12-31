import type { AtlasSite } from "../../inventory/atlasTypes";
import { atlasUamySites } from "../americas/atlasUamySites";
import { atlasWesternUsSites } from "../americas/atlasWesternUsSites";
import { atlasAlaskaSites } from "../americas/atlasAlaskaSites";

export const ATLAS_ORIGINAL_WESTERN_SITES: readonly AtlasSite[] = [
  ...atlasUamySites,
  ...atlasWesternUsSites,
  ...atlasAlaskaSites,
];
