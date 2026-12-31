import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ImageControl } from "../../charts/export/ImageControl";
import { OptionsFlowTrades } from "../../views/market/options/chart/OptionsFlowTrades";
import { Content } from "../../views/editorial/operators/content/Content";
import { Spotlight } from "../../views/editorial/operators/content/shell/ContentSpotlight";
import { Twitter } from "../../views/twitter/Twitter";
import { TwitterDayCell } from "../../views/twitter/posts/TwitterDayCell";
import { TwitterDayModal } from "../../views/twitter/posts/TwitterDayModal";
import { buildDayStats } from "../../../utils/features/twitter/analytics/twitterAnalytics";
import type { TwitterPost } from "../../../../desktop/api/twitter/twitter";
import * as contentApi from "../../../../desktop/api/content/content";
import * as twitterShared from "../../views/twitter/twitterShared";
import type { ContentIdea } from "../../../support/model/types";

// Exercise React element props and effect cleanup offline, without mounting an
// application or pretending these checks are visual/browser acceptance.
const hooks = vi.hoisted(() => ({ state: [] as unknown[], effects: [] as Array<() => unknown>,
  memos: [] as Array<{ deps: unknown[]; value: unknown }>, stateIndex: 0, memoIndex: 0 }));
vi.mock("react", async () => ({ ...await vi.importActual<typeof import("react")>("react"),
  useState: (initial: unknown) => {
    const i = hooks.stateIndex++;
    if (!(i in hooks.state)) hooks.state[i] = typeof initial === "function" ? initial() : initial;
    return [hooks.state[i], (value: unknown) => { hooks.state[i] = typeof value === "function" ? value(hooks.state[i]) : value; }];
  },
  useEffect: (effect: () => unknown) => { hooks.effects.push(effect); }, useLayoutEffect: () => {},
  useContext: () => null,
  useRef: (current: unknown) => ({ current }), useCallback: (callback: unknown) => callback,
  useMemo: (compute: () => unknown, deps: unknown[]) => {
    const i = hooks.memoIndex++, old = hooks.memos[i];
    if (!old || deps.some((value, at) => !Object.is(value, old.deps[at]))) hooks.memos[i] = { deps, value: compute() };
    return hooks.memos[i].value;
  },
}));
vi.mock("react-dom", async () => ({ ...await vi.importActual<typeof import("react-dom")>("react-dom"), createPortal: (node: ReactNode) => node }));
vi.mock("antd", async () => ({ ...await vi.importActual<typeof import("antd")>("antd"), message: { useMessage: () => [{}, null] } }));

type TestProps = {
  children?: ReactNode; className?: string; "aria-label"?: string; type?: string; role?: string; src?: string;
  "aria-sort"?: "none" | "ascending" | "descending" | "other"; "data-idea-id"?: string;
  ref: (node: unknown) => void; onError?: () => void;
  onClick: (event?: { stopPropagation: () => void }) => void;
  onKeyDown: (event: { key: string; stopPropagation: () => void }) => void;
  onPointerDown: (event: { stopPropagation: () => void }) => void;
};
type Element = ReactElement<TestProps>;
function nodes(node: ReactNode): Element[] {
  return Children.toArray(node).flatMap(child => isValidElement<TestProps>(child) ? [child, ...nodes(child.props.children)] : []);
}
function rerender<T>(component: () => T): T { hooks.stateIndex = 0; hooks.memoIndex = 0; hooks.effects = []; return component(); }
const idea: ContentIdea = { id: "note-1", text: "Plant update", created: "2026-10-14T12:00:00Z" };

beforeEach(() => {
  hooks.state = []; hooks.memos = []; hooks.effects = []; hooks.stateIndex = 0; hooks.memoIndex = 0;
  vi.stubGlobal("window", { innerWidth: 1200, innerHeight: 800 });
  vi.stubGlobal("document", { body: {} });
  vi.stubGlobal("localStorage", { getItem: () => null });
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("verified React Review corrections", () => {
  it("puts sort state on column headers and updates it when the sort buttons activate", () => {
    const props = { prints: [], bucketStart: null, bucketMs: 60_000, contract: null, selectedPrintKey: null,
      onClearBucket: vi.fn(), onContractChange: vi.fn(), onTradeSelect: vi.fn() };
    const render = () => rerender(() => OptionsFlowTrades(props));
    let tree = nodes(render());
    const sorted = () => tree.filter(node => node.props["aria-sort"]);
    expect(sorted()).toHaveLength(1);
    expect(sorted()[0].type).toBe("th");
    expect(sorted()[0].props["aria-sort"]).toBe("descending");
    tree.find(node => node.props["aria-label"] === "Sort by Time ET")!.props.onClick();
    tree = nodes(render()); expect(sorted()[0].props["aria-sort"]).toBe("ascending");
    tree.find(node => node.props["aria-label"] === "Sort by Prem")!.props.onClick();
    tree = nodes(render()); expect(sorted()).toHaveLength(1);
    expect(sorted()[0].props["aria-sort"]).toBe("descending");
    expect(tree.filter(node => node.type === "button").every(node => !node.props["aria-sort"])).toBe(true);
  });

  it("uses a labelled native image button, preserves fallback, and keeps activation out of the day opener", () => {
    const onOpen = vi.fn(), fallback = vi.fn(), stopPropagation = vi.fn();
    const button = ImageControl({ src: "/plant.png", alt: "Plant update", className: "tw-single-img", onError: fallback, onOpen });
    expect(button.type).toBe("button"); expect(button.props.type).toBe("button");
    expect(button.props["aria-label"]).toBe("Enlarge Plant update");
    const image = nodes(button).find(node => node.type === "img")!;
    expect(image.props.onError).toBe(fallback); expect(image.props.src).toBe("/plant.png");
    expect(image.props.onClick).toBeUndefined(); expect(image.props.role).toBeUndefined();
    button.props.onClick({ stopPropagation }); expect(onOpen).toHaveBeenCalledOnce();
    for (const key of ["Enter", " "]) button.props.onKeyDown({ key, stopPropagation });
    expect(onOpen).toHaveBeenCalledOnce(); // native button produces the single activation click
    expect(stopPropagation).toHaveBeenCalledTimes(3);
    expect(ImageControl({ src: "/plant.png", alt: "Plant update", className: "tw-single-img" }).type).toBe("img");
  });

  it("opens a content note through a separate native button without initiating drag or nested button roles", async () => {
    vi.spyOn(contentApi, "loadIdeas").mockResolvedValue([idea]);
    vi.spyOn(contentApi, "sweepOrphanFiles").mockResolvedValue(undefined);
    vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn() });
    rerender(Content);
    hooks.effects.forEach(effect => effect());
    await Promise.resolve();
    const tree = nodes(rerender(Content)), card = tree.find(node => node.props["data-idea-id"] === idea.id)!;
    const rect = { left: 10, top: 20, width: 200, height: 160 };
    card.props.ref({ getBoundingClientRect: () => rect });
    const button = tree.find(node => node.props.className === "content-card-open")!;
    expect(button.type).toBe("button"); expect(button.props["aria-label"]).toContain(idea.text);
    const stopPropagation = vi.fn();
    button.props.onPointerDown({ stopPropagation }); button.props.onClick({ stopPropagation });
    expect(stopPropagation).toHaveBeenCalledTimes(2);
    const spotlight = nodes(rerender(Content)).find(node => node.type === Spotlight);
    expect(spotlight?.props).toMatchObject({ idea, rect });
    expect(card.props.role).not.toBe("button");
  });

  it("refreshes the calendar memo across midnight and provides native month openers", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 9, 31, 23, 59));
    hooks.state[4] = false; hooks.state[7] = null; // loaded all-months overview
    const build = vi.spyOn(twitterShared, "buildTwitterMonths");
    const render = () => rerender(() => Twitter({ account: "USAC_Bull", modeSwitch: null }));
    const tree = nodes(render());
    expect(build).toHaveBeenCalledTimes(1); render(); expect(build).toHaveBeenCalledTimes(1);
    const opener = tree.find(node => node.props["aria-label"] === "Open October 2026")!;
    expect(opener.type).toBe("button"); opener.props.onClick({ stopPropagation: vi.fn() });
    expect(hooks.state[7]).toBe("October 2026");
    vi.setSystemTime(new Date(2026, 10, 1, 0, 1)); render(); expect(build).toHaveBeenCalledTimes(2);
    expect(build.mock.calls[1][2]?.getDate()).toBe(1);
    expect(build.mock.calls[1][2]?.getMonth()).toBe(10);
  });

  it.each(["single", "stack", "gallery"])("keeps the %s Twitter image action on its native button", mode => {
    const post = { id: "post-1", text: "Plant update", full_text: null, created_at: "2026-10-14T15:00:00Z", post_type: "post",
      media: [{ media_key: "photo-1", type: "photo", url: "https://example.test/plant.jpg", cached_file: null, alt_text: "Plant update" }],
      quoted: null, entities: null, metrics: null } as TwitterPost;
    const onImageClick = vi.fn();
    let tree: Element[];
    if (mode === "gallery") {
      const dayMap = buildDayStats([post]), stats = [...dayMap.values()][0];
      tree = nodes(TwitterDayModal({ account: "USAC_Bull", dateKey: stats.dateKey, stats, dayMap, prices: new Map(), cacheDir: null,
        bangers: null, onClose: vi.fn(), onImageClick, onPostUpdated: vi.fn() }));
      const card = tree.find(node => typeof node.type === "function" && node.type.name === "PostCard")!;
      tree = nodes((card.type as (props: typeof card.props) => ReactNode)(card.props));
      const media = tree.find(node => typeof node.type === "function" && node.type.name === "MediaItem")!;
      tree = nodes((media.type as (props: typeof media.props) => ReactNode)(media.props));
    } else {
      tree = nodes(TwitterDayCell({ cell: { day: 14, dayOfWeek: 3, events: mode === "stack" ? [post, { ...post, id: "post-2" }] : [post] },
        stats: null, cacheDir: null, onClick: vi.fn(), onImageClick }));
      if (mode === "stack") {
        const stack = tree.find(node => typeof node.type === "function" && node.type.name === "StackedPosts")!;
        tree = nodes((stack.type as (props: typeof stack.props) => ReactNode)(stack.props));
      }
    }
    const control = tree.find(node => node.type === ImageControl)!;
    const button = ImageControl(control.props);
    expect(button.type).toBe("button"); expect(button.props["aria-label"]).toBe("Enlarge Plant update");
    button.props.onClick({ stopPropagation: vi.fn() });
    expect(onImageClick).toHaveBeenCalledWith(expect.stringContaining("plant.jpg"), "Plant update");
  });

  it.each([false, true])("cancels the spotlight animation before unmount (first frame completed: %s)", firstFrameCompleted => {
    const frames = new Map<number, FrameRequestCallback>(); let id = 0;
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frames.set(++id, callback); return id; });
    vi.stubGlobal("cancelAnimationFrame", (frame: number) => frames.delete(frame));
    rerender(() => Spotlight({ idea, rect: { left: 0, top: 0, width: 200, height: 160 } as DOMRect, position: 1, total: 1,
      onClose: vi.fn(), onNavigate: vi.fn(), onSave: vi.fn(), onDelete: vi.fn(), onTogglePin: vi.fn(), onTagClick: vi.fn() }));
    // Attachment cleanup precedes the opening animation effect.
    const cleanup = hooks.effects[1]() as () => void;
    expect(frames.size).toBe(1);
    if (firstFrameCompleted) { const [frame, callback] = [...frames][0]; frames.delete(frame); callback(0); }
    cleanup(); expect(frames.size).toBe(0); expect(hooks.state[0]).toBe("opening");
  });
});
