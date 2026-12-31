import modelUrl from "../../assets/financial-book-v7.glb?url";
import logoDataUri from "../../../../public/brand/usac-lockup.jpg?url&inline";
import type { FinancialBookPresentationAssets } from "../../presentation/surfaces/FinancialBookPresentation";
import { publicCoverPhotograph, publicPhotographForPage } from "./publicPhotographs";

/** Content-free model, public branding and owner-authorized photograph derivatives. */
export const publicFinancialBookAssets: FinancialBookPresentationAssets = {
  modelUrl,
  logoDataUri,
  destination: "public",
  photographForPage: publicPhotographForPage,
  coverPhotograph: publicCoverPhotograph,
};
