import { useState } from "react";
import { Compass } from "lucide-react";
import { AmButton, AmTooltip } from "../../../ui";
import { DedicationModal } from "./DedicationModal";

/** The rail's outlined compass (the dedication's quote is about exploration). It opens the dedication; a phone has no hover, so no tooltip there. */
export function DedicationButton({ mobile }: { mobile: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    <AmTooltip title={mobile ? "" : "Dedication"} placement="right">
      <AmButton className="sidebar-dedication" aria-label="Dedication" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Compass size={14} strokeWidth={1.6} aria-hidden="true" />
      </AmButton>
    </AmTooltip>
    {open && <DedicationModal onClose={() => setOpen(false)} />}
  </>;
}
