import { OrbWorkerLoop, type OrbWorkerEnvelope, type OrbWorkerReplyEnvelope } from "../motion/orbWorkerLoop";

// The page orbs' own thread: their frame loops and click boosts keep running while
// the page's main thread is busy (GLB parsing, shader compiles, first WebGL frames).
// The thread lives for the whole page; every mounted orb is a session on it, so
// no page load waits for a worker to boot before its orb moves. Each loop times
// itself with the worker's own requestAnimationFrame (or a 16 ms timer).
type WorkerScope = {
  onmessage: ((event: MessageEvent<OrbWorkerEnvelope>) => void) | null;
  postMessage(message: OrbWorkerReplyEnvelope): void;
  requestAnimationFrame?: (callback: () => void) => number;
  cancelAnimationFrame?: (handle: number) => void;
};
const scope = self as unknown as WorkerScope;
const frames = typeof scope.requestAnimationFrame === "function" && typeof scope.cancelAnimationFrame === "function";

const loops = new Map<number, OrbWorkerLoop>();
const loopFor = (session: number) => new OrbWorkerLoop({
  epochNow: () => performance.timeOrigin + performance.now(),
  schedule: callback => frames ? scope.requestAnimationFrame!(callback) : setTimeout(callback, 16) as unknown as number,
  cancel: handle => { if (frames) scope.cancelAnimationFrame!(handle); else clearTimeout(handle); },
  post: reply => scope.postMessage({ session, reply }),
});

scope.onmessage = event => {
  const { session, message } = event.data;
  let loop = loops.get(session);
  if (!loop && message.type === "init") loops.set(session, loop = loopFor(session));
  loop?.handle(message);
  if (message.type === "dispose") loops.delete(session);
};
