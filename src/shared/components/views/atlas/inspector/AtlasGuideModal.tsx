import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from "react";
import { X } from "lucide-react";
import { AmButton, AmModal } from "../../../ui";
import { AtlasGlyphIcon } from "./AtlasGlyph";
import type { AtlasSiteKind } from "../../../../data/atlas/atlas";

/**
 * The Antimony page's reading guide: what the map holds, what each mark and
 * button means, and what a marker or a capacity does not say. A user guide,
 * not research — the figures and their sources live in each site's readout.
 *
 * Opened from the book button in the page's control row. AmModal brings
 * Escape, the backdrop click and the focus trap; the page puts focus back on
 * the button when the guide closes.
 */

const KINDS: readonly { kind: AtlasSiteKind; label: string; text: string }[] = [
  { kind: "mine", label: "Mine", text: "A property where ore is or has been extracted." },
  { kind: "project", label: "Project", text: "A proposed or developing antimony operation." },
  { kind: "smelter", label: "Smelter", text: "A facility that processes antimony-bearing material into antimony products." },
  { kind: "processing", label: "Processing", text: "A facility that concentrates, refines, recycles or otherwise prepares antimony material." },
];

const swatch = (color: string) => ({ "--swatch": color }) as CSSProperties;

function Term({ term, icon, children }: { term: string; icon?: ReactNode; children: ReactNode }) {
  return <div className="atlas-guide-term">
    <dt>{icon}{term}</dt>
    <dd>{children}</dd>
  </div>;
}

export function AtlasGuideModal({ onClose }: { onClose: () => void }) {
  const titleId = useId();
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // antd names its dialog element only from its own title bar, which this
    // panel replaces; point it at the ANTIMONY heading instead.
    body.current?.closest('[role="dialog"]')?.setAttribute("aria-labelledby", titleId);
    // Focus the text so arrow keys scroll it when it outgrows a small screen.
    body.current?.focus({ preventScroll: true });
  }, [titleId]);
  return <AmModal onCancel={onClose} classNames={{ mask: "am-modal-mask" }}>
    <section className="am-modal atlas-guide">
      <header className="am-modal-head atlas-guide-head">
        <h2 id={titleId} className="am-modal-title atlas-guide-title">ANTIMONY</h2>
        <AmButton className="am-icon-btn" aria-label="Close" onClick={onClose}>
          <X aria-hidden="true" />
        </AmButton>
      </header>
      <div ref={body} className="am-modal-body atlas-guide-body" tabIndex={0} aria-label="Map guide">
        <section className="atlas-guide-section">
          <p>The map shows researched antimony mines, projects, smelters and processing plants. Being on the map does not mean a site is operating today; each site's status says where it stands.</p>
        </section>

        <section className="atlas-guide-section">
          <h3 className="am-section-title">Site types</h3>
          <dl>
            {KINDS.map(({ kind, label, text }) => <Term key={kind} term={label} icon={<AtlasGlyphIcon kind={kind} size={11} />}>{text}</Term>)}
          </dl>
          <p className="atlas-guide-aside">Each type button shows or hides that type.</p>
        </section>

        <section className="atlas-guide-section">
          <h3 className="am-section-title">Controls</h3>
          <dl>
            <Term term="UAMY" icon={<span className="atlas-guide-swatch" style={swatch("#f01414")} />}>Show or hide UAMY's properties and facilities.</Term>
            <Term term="Peers" icon={<span className="atlas-guide-swatch" style={swatch("#b8b8b8")} />}>Show or hide other operators.</Term>
            <Term term="Feed">Show or hide documented material flows between sites.</Term>
          </dl>
        </section>

        <section className="atlas-guide-section">
          <h3 className="am-section-title">Extra layers · off by default</h3>
          <dl>
            <Term term="Occurrences">Historical geological records that contain antimony. These are not necessarily active or economic deposits.</Term>
            <Term term="Adjacent assets">Related properties without a verified direct role in producing antimony.</Term>
          </dl>
        </section>

        <section className="atlas-guide-section">
          <h3 className="am-section-title">Reading it</h3>
          <ul>
            <li>Marker size is not production. A smelter is drawn larger only when it has a comparable disclosed capacity.</li>
            <li>A disclosed capacity is what a plant can handle, not what it produces.</li>
            <li>Ore grade and impurities such as arsenic and lead affect which plants can process the material.</li>
            <li>Select a site to see its details and sources.</li>
          </ul>
        </section>
      </div>
    </section>
  </AmModal>;
}
