/**
 * A test's own time limit, scaled for the host it runs on.
 *
 * A per-test timeout overrides vitest's `--testTimeout`, so heavy tests that set
 * their own limit cannot be given more time from the command line. They call this
 * instead: locally it returns `ms` unchanged; the web deploy measures the host
 * (memory, swap, pressure, load) and sets `VITEST_TIMEOUT_SCALE`, so the same
 * test gets more time on a busy server without hiding a real hang.
 */
export const MAX_TIMEOUT_SCALE = 8;

export function timeoutScale(value: string | undefined = process.env.VITEST_TIMEOUT_SCALE): number {
  const scale = Number(value);
  if (!Number.isFinite(scale) || scale < 1) return 1;
  return Math.min(scale, MAX_TIMEOUT_SCALE);
}

export function testTimeout(ms: number, scale: number = timeoutScale()): number {
  return Math.round(ms * scale);
}
