import { ArrowUpRight, Coffee, X } from "lucide-react";
import { AmButton, AmModal } from "../../../ui";
import qfpIcon from "../../../../../assets/qfp-icon.svg";
import { COFFEE_URL, QUANTFIPRO_URL } from "./dedicationLinks";

/**
 * The permanent dedication: a memorial, then who this was made for. The words
 * are fixed on purpose — no data source, nothing to configure. Below them a
 * quiet strip carries an optional coffee link (only once COFFEE_URL is set) and
 * a note on QuantFiPRO. AmModal brings Escape, the backdrop click and the focus
 * trap; external links open in the system browser on desktop through the
 * opener plugin, the same as every other outbound link.
 */
export function DedicationModal({ onClose, coffeeUrl = COFFEE_URL }: { onClose: () => void; coffeeUrl?: string }) {
  return <AmModal onCancel={onClose} classNames={{ mask: "am-modal-mask dedication-mask" }} aria-label="Dedication">
    <section className="am-modal dedication">
      <AmButton className="am-icon-btn dedication-close" aria-label="Close" onClick={onClose}>
        <X aria-hidden="true" />
      </AmButton>
      <div className="dedication-memorial">
        <p className="dedication-memory">In memory of</p>
        <p className="dedication-name">Scott Walters</p>
        <blockquote className="dedication-quote">&ldquo;I truly love exploration&rdquo;</blockquote>
      </div>
      <hr className="dedication-rule" />
      <div className="dedication-dedicated">
        <h2 className="dedication-heading">Dedicated to</h2>
        <p className="dedication-people">
          All the amazing people in the Critical Minerals space including Britten, MC, and&nbsp;Cek.
        </p>
      </div>
      <div className="dedication-foot">
        {coffeeUrl && <>
          <p className="dedication-note">Antimonkey is an open-source, zero tracking, always free passion project.</p>
          <a className="dedication-link" href={coffeeUrl} target="_blank" rel="noopener noreferrer">
            <Coffee size={13} strokeWidth={1.7} aria-hidden="true" />
            <span>Buy me a coffee</span>
            <em>optional, any amount</em>
            <ArrowUpRight size={10} strokeWidth={2} aria-hidden="true" />
          </a>
        </>}
        <a className="dedication-link" href={QUANTFIPRO_URL} target="_blank" rel="noopener noreferrer">
          <img className="dedication-qfp" src={qfpIcon} alt="" width={16} height={16} draggable={false} />
          <span>Also built by the creator of QuantFiPRO</span>
          <ArrowUpRight size={10} strokeWidth={2} aria-hidden="true" />
        </a>
      </div>
    </section>
  </AmModal>;
}
