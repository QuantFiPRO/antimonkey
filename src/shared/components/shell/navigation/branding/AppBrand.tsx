import mascot from "../../../../../assets/antimonkey-mascot.png";
import "../../../../styles/shell/layout/brand.css";

/** The mascot and wordmark at the head of the shared sidebar. */
export function AppBrand() {
  return <div className="app-brand">
    <img className="app-brand-image" src={mascot} alt="" aria-hidden="true" draggable={false} />
    <h1 className="app-brand-wordmark">ANTI<span>MONKEY</span></h1>
    <span className="app-brand-monogram" aria-label="Antimonkey">A<span>M</span></span>
  </div>;
}
