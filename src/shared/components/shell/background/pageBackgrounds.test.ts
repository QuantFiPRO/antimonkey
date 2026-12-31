import { isValidElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sharedPageBackground } from "./pageBackgrounds";
import { ParticleBackground } from "./ParticleBackground";
import { DotFieldBackground } from "./DotFieldBackground";
import { mountShaderBackground, runShaderBackground } from "../../../utils/ui/motion/render/shaderBackground";
import { DOT_FIELD_CELL, paintDotField } from "../../../utils/ui/motion/render/dotField";
import mappingSource from "./pageBackgrounds.tsx?raw";
import shellSource from "../navigation/AppShell.tsx?raw";
import dotSource from "./DotFieldBackground.tsx?raw";
import projectsSource from "../../views/editorial/research/projects/Projects.tsx?raw";
import appSource from "../../../../desktop/shell/app/App.tsx?raw";
import publicAppSource from "../../../../public/shell/PublicApp.tsx?raw";
import backgroundsCss from "../../../styles/shell/motion/backgrounds.css?raw";

describe("one background per page", () => {
  const typeOf = (page: string) => {
    const node = sharedPageBackground(page);
    return isValidElement(node) ? node.type : node;
  };

  it("keeps Timeline bare while retaining other pages' backgrounds", () => {
    expect(typeOf("projects")).toBe(DotFieldBackground);
    expect(typeOf("timeline")).toBeNull();
    for (const page of ["atlas", "notes", "offtake"]) expect(typeOf(page), page).toBe(ParticleBackground);
    for (const page of ["dashboard", "calendar", "transcripts", "antimony", "foundry", "options-flow"]) expect(typeOf(page), page).toBeNull();
  });

  it("returns Historical to solid black: its lower-left shimmer distracted from the table", () => {
    expect(typeOf("historical")).toBeNull();
    expect(mappingSource).not.toMatch(/Shimmer/);
    expect(backgroundsCss).not.toMatch(/bg-shimmer/);
  });

  it("is handed to the shell as a single node, so only the page on screen runs one", () => {
    expect(shellSource).toContain("{!loading && background}");
    expect(shellSource).not.toContain("ParticleBackground");
    // Desktop-only pages choose their own: Leadership, Offtake and the Antimony price chart sit on bare black.
    expect(appSource).toContain('background={activeNav === "board" || activeNav === "offtake" || activeNav === "antimony" || activeNav === "tollbooth" ? null : sharedPageBackground(activeNav)}');
    expect(appSource).not.toContain("RetroGridBackground");
    expect(publicAppSource).toContain("background={sharedPageBackground(activePage)}");
  });

  it("keeps desktop backgrounds out of the shared module and public app", () => {
    expect(mappingSource).not.toMatch(/desktop\//);
    expect(publicAppSource).not.toMatch(/desktop\//);
  });
});

describe("backgrounds never get in the page's way", () => {
  it("are behind the page and cannot be hit", () => {
    expect(backgroundsCss).toMatch(/\.app-panel > \.page-background\s*\{[^}]*pointer-events:\s*none/s);
    expect(backgroundsCss).toMatch(/\.app-panel > \.page-background\s*\{[^}]*z-index:\s*0/s);
    expect(dotSource).toContain('className="page-background');
    expect(dotSource).toContain('aria-hidden="true"');
  });

  it("honour reduced motion", () => {
    expect(dotSource).toContain("prefersReducedMotion()");
  });

  it("export Projects without reading the live shader", () => {
    expect(projectsSource).toContain("paintDotField(context, background.width, background.height, scale)");
    expect(projectsSource).not.toContain(".particle-background");
    expect(projectsSource).not.toMatch(/querySelector<HTMLCanvasElement>/);
  });
});

/** A WebGL stand-in that records what was created, drawn and released. */
function fakeGl() {
  const calls: string[] = [];
  const gl = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4, ARRAY_BUFFER: 5, STATIC_DRAW: 6, FLOAT: 7, TRIANGLES: 8,
    isContextLost: () => false,
    createShader: () => ({}),
    shaderSource: () => {},
    compileShader: () => {},
    getShaderParameter: () => true,
    getShaderInfoLog: () => "",
    createProgram: () => ({}),
    attachShader: () => {},
    linkProgram: () => {},
    getProgramParameter: () => true,
    getProgramInfoLog: () => "",
    useProgram: () => {},
    createBuffer: () => ({}),
    bindBuffer: () => {},
    bufferData: () => {},
    getAttribLocation: () => 0,
    enableVertexAttribArray: () => {},
    vertexAttribPointer: () => {},
    getUniformLocation: () => ({}),
    uniform1f: () => {},
    uniform2f: () => {},
    viewport: () => {},
    drawArrays: () => calls.push("draw"),
    deleteBuffer: () => calls.push("deleteBuffer"),
    deleteShader: () => calls.push("deleteShader"),
    deleteProgram: () => calls.push("deleteProgram"),
    getExtension: (name: string) => (name === "WEBGL_lose_context" ? { loseContext: () => calls.push("loseContext") } : null),
  };
  return { gl, calls };
}

function stubDom(reduced: boolean) {
  const frames: Array<(time: number) => void> = [];
  const observers: Array<{ disconnect: () => void; disconnected: boolean }> = [];
  const listeners = new Set<string>();
  vi.stubGlobal("window", { devicePixelRatio: 2, matchMedia: () => ({ matches: reduced }) });
  vi.stubGlobal("document", {
    hidden: false,
    addEventListener: (type: string) => listeners.add(type),
    removeEventListener: (type: string) => listeners.delete(type),
  });
  vi.stubGlobal("requestAnimationFrame", (callback: (time: number) => void) => frames.push(callback));
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.stubGlobal("ResizeObserver", class {
    disconnected = false;
    constructor() { observers.push(this); }
    observe() {}
    disconnect() { this.disconnected = true; }
  });
  return { frames, observers, listeners };
}

describe("the shader runner's lifecycle", () => {
  afterEach(() => vi.unstubAllGlobals());
  const host = { clientWidth: 800, clientHeight: 500 } as HTMLElement;

  it("falls back once, and holds nothing, where WebGL is unavailable", () => {
    stubDom(false);
    const onFallback = vi.fn();
    const canvas = { getContext: () => null } as unknown as HTMLCanvasElement;
    const stop = runShaderBackground(canvas, host, { fragment: "", onFallback });
    expect(onFallback).toHaveBeenCalledTimes(1);
    expect(() => stop()).not.toThrow();
  });

  it("sizes to its host at no more than 1.5 device pixels, draws, and releases everything on teardown", () => {
    const dom = stubDom(false);
    const { gl, calls } = fakeGl();
    const canvasListeners = new Set<string>();
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => gl,
      addEventListener: (type: string) => canvasListeners.add(type),
      removeEventListener: (type: string) => canvasListeners.delete(type),
    } as unknown as HTMLCanvasElement;
    const stop = runShaderBackground(canvas, host, { fragment: "void main(){}" });
    expect([canvas.width, canvas.height]).toEqual([1200, 750]);
    expect(calls.filter((call) => call === "draw")).toHaveLength(1);
    expect(dom.frames).toHaveLength(1);
    expect(dom.listeners.has("visibilitychange")).toBe(true);
    expect(canvasListeners.has("webglcontextlost")).toBe(true);
    stop();
    expect(calls).toEqual(expect.arrayContaining(["deleteBuffer", "deleteShader", "deleteProgram", "loseContext"]));
    expect(dom.observers.every((observer) => observer.disconnected)).toBe(true);
    expect(dom.listeners.has("visibilitychange")).toBe(false);
    expect(canvasListeners.has("webglcontextlost")).toBe(false);
  });

  it("draws one still frame and runs no loop under reduced motion", () => {
    const dom = stubDom(true);
    const { gl, calls } = fakeGl();
    const canvas = { width: 0, height: 0, getContext: () => gl, addEventListener: () => {}, removeEventListener: () => {} } as unknown as HTMLCanvasElement;
    const stop = runShaderBackground(canvas, host, { fragment: "void main(){}", reducedMotion: true });
    expect(calls.filter((call) => call === "draw")).toHaveLength(1);
    expect(dom.frames).toHaveLength(0);
    stop();
  });
});

describe("mounting a shader background", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("makes a fresh canvas for every run, so a remount never inherits a released context", () => {
    stubDom(false);
    const made: Array<{ removed: boolean }> = [];
    const document = globalThis.document as unknown as Record<string, unknown>;
    document.createElement = () => {
      const { gl } = fakeGl();
      const canvas = { width: 0, height: 0, className: "", removed: false, getContext: () => gl, addEventListener: () => {}, removeEventListener: () => {}, remove() { this.removed = true; } };
      made.push(canvas);
      return canvas;
    };
    const appended: unknown[] = [];
    const host = { clientWidth: 400, clientHeight: 300, appendChild: (child: unknown) => appended.push(child) } as unknown as HTMLElement;
    const first = mountShaderBackground(host, { fragment: "void main(){}" });
    first();
    const second = mountShaderBackground(host, { fragment: "void main(){}" });
    expect(made).toHaveLength(2);
    expect(appended).toEqual(made);
    expect(made[0].removed).toBe(true);
    expect(made[1].removed).toBe(false);
    second();
    expect(made[1].removed).toBe(true);
  });

  it("takes its opaque canvas away when it falls back, so the still stand-in shows", () => {
    stubDom(false);
    let canvas: { removed: boolean } | null = null;
    (globalThis.document as unknown as Record<string, unknown>).createElement = () => {
      const stub = { removed: false, getContext: () => null, remove() { this.removed = true; } }; canvas = stub;
      return canvas;
    };
    const onFallback = vi.fn();
    mountShaderBackground({ clientWidth: 1, clientHeight: 1, appendChild: () => {} } as unknown as HTMLElement, { fragment: "", onFallback });
    expect(onFallback).toHaveBeenCalledTimes(1);
    expect(canvas!.removed).toBe(true);
  });

  it("is how the shader background starts, never on a canvas React keeps", () => {
    expect(dotSource).toContain("mountShaderBackground(host,");
    expect(dotSource).not.toContain("<canvas");
  });
});

describe("the Projects export's dot field", () => {
  function recorder() {
    const ops: string[] = [];
    const ctx = {
      set fillStyle(value: string) { ops.push(`fill ${value}`); },
      beginPath: () => {},
      arc: (x: number, y: number, r: number) => ops.push(`arc ${x.toFixed(3)} ${y.toFixed(3)} ${r.toFixed(3)}`),
      fill: () => {},
    };
    return { ctx: ctx as unknown as CanvasRenderingContext2D, ops };
  }

  it("paints the same pixels every time, in grey only, at the requested resolution", () => {
    const a = recorder();
    const b = recorder();
    paintDotField(a.ctx, 1200, 700, 3);
    paintDotField(b.ctx, 1200, 700, 3);
    expect(a.ops).toEqual(b.ops);
    expect(a.ops.length).toBeGreaterThan(1000);
    for (const op of a.ops.filter((line) => line.startsWith("fill "))) {
      const [r, g, bl] = op.slice(9, -1).split(",").map(Number);
      expect(r).toBe(g);
      expect(g).toBe(bl);
      expect(r).toBeLessThanOrEqual(Math.round(0.73 * 255));
    }
    // Dots scale with the output: a 3x export draws 3x dots on a 3x lattice.
    const radius = Number(a.ops.find((line) => line.startsWith("arc "))!.split(" ")[3]);
    expect(radius).toBeCloseTo(0.85 * 3, 6);
    expect(DOT_FIELD_CELL).toBe(11);
  });
});
