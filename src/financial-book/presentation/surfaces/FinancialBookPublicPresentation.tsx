import { FinancialBookPresentation } from "./FinancialBookPresentation";
import { publicFinancialBookAssets } from "../../edition/media/publicAssets";

export default function FinancialBookPublicPresentation({ onReady }: { onReady: (ready: boolean) => void }) {
  return <FinancialBookPresentation assets={publicFinancialBookAssets} onReady={onReady} manageLoading={false} />;
}
