import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Transcripts } from "./Transcripts";

const hooks = vi.hoisted(() => ({
  states: [] as unknown[],
  index: 0,
  effects: [] as Array<() => void | (() => void)>,
  transcripts: vi.fn(),
}));
vi.mock("react", async () => ({
  ...await vi.importActual<typeof import("react")>("react"),
  useState: (initial: unknown) => {
    const index = hooks.index++;
    if (!(index in hooks.states)) hooks.states[index] = initial;
    return [hooks.states[index], (value: unknown) => {
      hooks.states[index] = typeof value === "function" ? value(hooks.states[index]) : value;
    }];
  },
  useEffect: (effect: () => void | (() => void)) => hooks.effects.push(effect),
  useLayoutEffect: () => {},
  useMemo: (compute: () => unknown) => compute(),
  useRef: (current: unknown) => ({ current }),
}));
vi.mock("../../../../../support/pageData/PageDataContext", () => ({
  usePageData: () => ({ transcripts: hooks.transcripts }),
}));
vi.mock("./index/useTranscriptDay", () => ({ useTranscriptDay: () => "2026-11-06" }));
vi.mock("./reader/TranscriptReader", () => ({ renderTranscriptReader: () => null }));

type NodeProps = { children?: ReactNode; role?: string; onClick?: () => void; label?: string };
function nodes(node: ReactNode): ReactElement<NodeProps>[] {
  return Children.toArray(node).flatMap(child => isValidElement<NodeProps>(child)
    ? [child, ...nodes(child.props.children)] : []);
}
function render() {
  hooks.index = 0;
  hooks.effects = [];
  return nodes(Transcripts());
}
async function settle() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}
beforeEach(() => {
  hooks.states = [];
  hooks.transcripts.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("transcript loading recovery", () => {
  it("replaces a rejected load with a retry action and loads records on retry", async () => {
    hooks.transcripts.mockRejectedValueOnce(new Error("timed out"));
    expect(render().some(node => node.props.label === "Loading transcripts")).toBe(true);
    hooks.effects[0]();
    await settle();
    const failed = render();
    expect(failed.some(node => node.props.role === "alert")).toBe(true);
    expect(failed.some(node => node.props.label === "Loading transcripts")).toBe(false);
    expect(failed.some(node => node.props.children === "No Transcripts Yet")).toBe(false);

    hooks.transcripts.mockResolvedValueOnce([{ id: "loaded", title: "Recovered transcript", date: "2026-11-05" }]);
    failed.find(node => node.props.children === "Try again")!.props.onClick!();
    render();
    hooks.effects[0]();
    expect(render().some(node => node.props.label === "Loading transcripts")).toBe(true);
    await settle();
    const loaded = render();
    expect(loaded.some(node => node.props.children === "Recovered transcript")).toBe(true);
    expect(loaded.some(node => node.props.role === "alert")).toBe(false);
    expect(hooks.transcripts).toHaveBeenCalledTimes(2);
  });

  it("keeps an empty successful response distinct from a failed request", async () => {
    hooks.transcripts.mockResolvedValueOnce([]);
    render();
    hooks.effects[0]();
    await settle();
    const empty = render();
    expect(empty.some(node => node.props.children === "No Transcripts Yet")).toBe(true);
    expect(empty.some(node => node.props.role === "alert")).toBe(false);
  });

  it("ignores an old response after the load has been abandoned", async () => {
    let resolveLoad!: (records: unknown[]) => void;
    hooks.transcripts.mockImplementationOnce(() => new Promise(resolve => { resolveLoad = resolve; }));
    render();
    const cleanup = hooks.effects[0]();
    const pendingState = [...hooks.states];
    cleanup!();
    resolveLoad([{ id: "stale" }]);
    await settle();
    expect(hooks.states).toEqual(pendingState);
  });
});
