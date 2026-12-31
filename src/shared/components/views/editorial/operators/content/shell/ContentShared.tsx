import { TrashIcon } from "../../../../../ui/forms/TrashIcon";

export { TrashIcon };

// ─── Explosion ───────────────────────────────────────────────
// DOM particle burst at a viewport point: red shards + white sparks arc out and
// fall under gravity, plus an expanding shockwave ring. Self-cleaning.

const SHARD_COLORS = ["#e04b3a", "#c22e20", "#ff8a70", "#d8d8d8", "#8a8a8a"];

export function explodeAt(x: number, y: number, opts?: { count?: number; power?: number }) {
  const host = document.createElement("div");
  host.className = "content-explosion";
  document.body.appendChild(host);

  const ring = document.createElement("div");
  ring.className = "content-explosion-ring";
  ring.style.left = `${x}px`;
  ring.style.top = `${y}px`;
  host.appendChild(ring);
  ring.animate(
    [
      { transform: "translate(-50%, -50%) scale(0.15)", opacity: 0.9 },
      { transform: "translate(-50%, -50%) scale(1.6)", opacity: 0 },
    ],
    // fill keeps finished elements at their final (invisible) keyframe until the host is removed
    { duration: 380, easing: "cubic-bezier(0.16, 0.8, 0.4, 1)", fill: "forwards" },
  );

  const count = opts?.count ?? 26;
  const power = opts?.power ?? 100;
  let remaining = count + 1; // shards + ring
  const done = () => {
    if (--remaining === 0) host.remove();
  };
  ring.getAnimations().forEach((a) => void a.finished.finally(done).catch(() => {}));

  for (let i = 0; i < count; i++) {
    const p = document.createElement("div");
    p.className = "content-explosion-shard";
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.6;
    const dist = power * (0.45 + Math.random() * 0.85);
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist - 25 - Math.random() * 45; // bias the burst upward
    const fall = 60 + Math.random() * 70; // then gravity wins
    const size = 3 + Math.random() * 5;
    const spin = (Math.random() - 0.5) * 540;
    p.style.width = `${size}px`;
    p.style.height = `${size}px`;
    p.style.background = SHARD_COLORS[i % SHARD_COLORS.length];
    if (i % 4 === 0) p.style.borderRadius = "50%"; // a few round sparks among the debris
    p.style.left = `${x}px`;
    p.style.top = `${y}px`;
    host.appendChild(p);
    const anim = p.animate(
      [
        { transform: "translate(-50%, -50%) scale(1) rotate(0deg)", opacity: 1 },
        {
          transform: `translate(calc(-50% + ${dx * 0.75}px), calc(-50% + ${dy * 0.75}px)) scale(0.75) rotate(${spin * 0.6}deg)`,
          opacity: 1,
          offset: 0.55,
        },
        {
          transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + fall}px)) scale(0.15) rotate(${spin}deg)`,
          opacity: 0,
        },
      ],
      { duration: 480 + Math.random() * 280, easing: "cubic-bezier(0.16, 0.8, 0.4, 1)", fill: "forwards" },
    );
    void anim.finished.finally(done).catch(() => {});
  }
}

export { ATTACHMENT_ACCEPT, ATTACHMENT_TYPE_ERROR, attachmentKind, attachmentFiles, attachmentFile, clipboardImageFile, fileToIdeaAttachment, hasFiles, AttachmentPreview, useStagedAttachments } from "../attachments/ContentAttachments";

export { PaperclipIcon, PencilIcon, XIcon, CheckIcon, PublicStatusIcon, PrivateStatusIcon, PinIcon, CopyIcon, LinkIcon, ChevronIcon, PlusIcon, UndoIcon } from "../board/ContentIcons";
