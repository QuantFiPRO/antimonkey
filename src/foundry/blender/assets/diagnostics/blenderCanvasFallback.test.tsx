import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EffectCallback } from "react";
import type { SceneProps } from "../../../ui/screens/FoundryScene";

const harness = vi.hoisted(() => ({
  asset: {}, effects: [] as EffectCallback[],
  load: vi.fn(() => new Promise(() => undefined)),
}));

// Start after the asset has loaded and flush passive mount effects ourselves.
// This is a Node-only lifecycle test: the real installed R3F Canvas renders its
// DOM tree, but no browser, canvas context or WebGL renderer is created.
vi.mock("react", async importOriginal => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: (initial: unknown) => initial === null ? [harness.asset, vi.fn()] : actual.useState(initial),
    useRef: (initial: unknown) => ({ current: initial }),
    useEffect: (effect: EffectCallback) => { harness.effects.push(effect); },
  };
});
vi.mock("../loader/blenderAssets", () => ({ loadBlenderAssets: harness.load }));
vi.mock("@react-three/fiber", async () => {
  // pnpm's Windows links can spell the checkout with different case. Ensure
  // the actual CJS Canvas and server renderer share one React module instance.
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  require("react");
  const fiberRequire = createRequire(require.resolve("@react-three/fiber"));
  require.cache[fiberRequire.resolve("react")] = require.cache[require.resolve("react")];
  return require("@react-three/fiber");
});

import BlenderFoundryScene from "../../scene/BlenderFoundryScene";

afterEach(() => { harness.effects.length = 0; harness.load.mockClear(); });

describe("Blender Canvas fallback content", () => {
  it("does not switch renderer when Canvas mounts its always-present DOM fallback", () => {
    const onFailure = vi.fn();
    const props = { running: false, reduced: true, onFailure } as unknown as SceneProps & { onFailure: (error: unknown) => void };
    const markup = renderToStaticMarkup(<BlenderFoundryScene {...props} />);
    expect(markup).toContain("<canvas");
    for (const effect of harness.effects) effect();
    expect(onFailure).not.toHaveBeenCalled();
  });
});
