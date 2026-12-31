export interface TypewriterStep {
  text: string;
  holdMs?: number;
}

export interface TypewriterFrame {
  text: string;
  delayMs: number;
}

/**
 * Split a frame where the accent colour begins. Everything typed from `accentFrom` on is the
 * accent, so the colour arrives with each keystroke and leaves with each deletion.
 * Without a boundary the whole frame is lead.
 */
export function splitAccent(text: string, accentFrom = Infinity): { lead: string; accent: string } {
  return { lead: text.slice(0, accentFrom), accent: text.slice(accentFrom) };
}

/** Edit only the differing suffix, one character at a time, then pause. */
export function typewriterFrames(steps: readonly TypewriterStep[], typingMs = 70, deletingMs = 35): TypewriterFrame[] {
  const frames: TypewriterFrame[] = [];
  let current: string[] = [];
  for (const step of steps) {
    const target = Array.from(step.text);
    let shared = 0;
    while (shared < current.length && shared < target.length && current[shared] === target[shared]) shared++;
    while (current.length > shared) {
      current.pop();
      frames.push({ text: current.join(""), delayMs: Math.max(0, deletingMs) });
    }
    while (current.length < target.length) {
      current.push(target[current.length]);
      frames.push({ text: current.join(""), delayMs: Math.max(0, typingMs) });
    }
    if (step.holdMs) frames.push({ text: step.text, delayMs: Math.max(0, step.holdMs) });
  }
  return frames;
}
