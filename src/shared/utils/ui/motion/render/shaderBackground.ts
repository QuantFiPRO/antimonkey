/**
 * One full-panel fragment shader, run behind a page.
 *
 * The page backgrounds that are shaders (Projects' dot field) share this
 * runner, so each is only its GLSL and its uniforms. It
 * owns everything that must be done the same way every time:
 *   - WebGL 1 in a low-power, opaque, unantialiased context, one oversized
 *     triangle, device pixels capped at 1.5×;
 *   - sizing to the host element (a rail opening resizes the panel), not to
 *     the window;
 *   - a frame cap (30 fps by default) and no frames at all while the document
 *     is hidden;
 *   - reduced motion: one still frame, redrawn only when the size changes;
 *   - failure: no WebGL, a shader that will not compile, or a lost context all
 *     call `onFallback` once, so the page can show its static stand-in;
 *   - teardown: the frame loop, listeners and observer stop, every GL object
 *     is deleted and the context is released, so moving between pages never
 *     piles up contexts.
 */

export interface ShaderUniformContext {
  gl: WebGLRenderingContext;
  /** Seconds since start (frozen at `stillTime` under reduced motion). */
  time: number;
  /** Drawing-buffer size in device pixels. */
  width: number;
  height: number;
  dpr: number;
  location(name: string): WebGLUniformLocation | null;
}

export interface ShaderBackgroundOptions {
  fragment: string;
  /** Called before every draw to set the shader's own uniforms. */
  uniforms?: (context: ShaderUniformContext) => void;
  /** Frames per second at most; the effect is ambient, so 30 is plenty. */
  fps?: number;
  /** The time a still (reduced-motion) frame is drawn at. */
  stillTime?: number;
  reducedMotion?: boolean;
  onFallback?: () => void;
}

const VERTEX = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/** Start the shader on `canvas`, sized to `host`. Returns the teardown. */
export function runShaderBackground(canvas: HTMLCanvasElement, host: HTMLElement, options: ShaderBackgroundOptions): () => void {
  const { fragment, uniforms, fps = 30, stillTime = 40, reducedMotion = prefersReducedMotion(), onFallback } = options;
  let fellBack = false;
  const fallback = () => {
    if (fellBack) return;
    fellBack = true;
    onFallback?.();
  };

  const gl = canvas.getContext("webgl", { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "low-power", preserveDrawingBuffer: false });
  if (!gl || gl.isContextLost()) {
    fallback();
    return () => {};
  }

  const shaders: WebGLShader[] = [];
  const compile = (type: number, source: string): WebGLShader => {
    const shader = gl.createShader(type);
    if (!shader) throw new Error("createShader failed");
    shaders.push(shader);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "shader compile failed");
    return shader;
  };

  let program: WebGLProgram | null = null;
  let buffer: WebGLBuffer | null = null;
  try {
    program = gl.createProgram();
    if (!program) throw new Error("createProgram failed");
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "link failed");
  } catch (error) {
    console.warn("[background] shader unavailable:", error);
    for (const shader of shaders) gl.deleteShader(shader);
    if (program) gl.deleteProgram(program);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    fallback();
    return () => {};
  }

  gl.useProgram(program);
  buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const attribute = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(attribute);
  gl.vertexAttribPointer(attribute, 2, gl.FLOAT, false, 0, 0);

  const locations = new Map<string, WebGLUniformLocation | null>();
  const location = (name: string) => {
    if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
    return locations.get(name) ?? null;
  };

  let dpr = 1;
  const resize = (): boolean => {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = Math.max(1, Math.round(host.clientWidth * dpr));
    const height = Math.max(1, Math.round(host.clientHeight * dpr));
    if (canvas.width === width && canvas.height === height) return false;
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
    return true;
  };

  let lost = false;
  const start = performance.now();
  const draw = (now: number) => {
    if (lost) return;
    const time = reducedMotion ? stillTime : (now - start) / 1000;
    gl.uniform2f(location("uRes"), canvas.width, canvas.height);
    gl.uniform1f(location("uTime"), time);
    gl.uniform1f(location("uDpr"), dpr);
    uniforms?.({ gl, time, width: canvas.width, height: canvas.height, dpr, location });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  let frame = 0;
  let last = 0;
  const interval = 1000 / Math.max(1, fps);
  const loop = (now: number) => {
    frame = 0;
    if (lost || document.hidden) return;
    if (now - last >= interval - 1) {
      last = now;
      resize();
      draw(now);
    }
    frame = requestAnimationFrame(loop);
  };
  const play = () => {
    if (reducedMotion || frame || lost) return;
    frame = requestAnimationFrame(loop);
  };

  const observer = new ResizeObserver(() => {
    // A still frame is redrawn only when its size changes; a running one picks it up next frame.
    if (reducedMotion && resize()) draw(performance.now());
  });
  observer.observe(host);

  const onVisibility = () => {
    if (!document.hidden) play();
  };
  document.addEventListener("visibilitychange", onVisibility);

  const onLost = (event: Event) => {
    event.preventDefault();
    lost = true;
    cancelAnimationFrame(frame);
    frame = 0;
    fallback();
  };
  canvas.addEventListener("webglcontextlost", onLost);

  resize();
  draw(performance.now());
  play();

  return () => {
    lost = true;
    cancelAnimationFrame(frame);
    observer.disconnect();
    document.removeEventListener("visibilitychange", onVisibility);
    canvas.removeEventListener("webglcontextlost", onLost);
    if (!gl.isContextLost()) {
      gl.deleteBuffer(buffer);
      for (const shader of shaders) gl.deleteShader(shader);
      gl.deleteProgram(program);
    }
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };
}

/**
 * Run the shader on a canvas of its own, made for this run and appended to
 * `host`. A background's effect must never reuse a canvas across runs:
 * teardown releases the context on purpose (`loseContext`), and a canvas
 * hands that same, now lost, context back to the next `getContext` — which is
 * exactly what React's development double-mount would do, leaving the page on
 * its static stand-in. On fallback the canvas is removed (it is opaque, so it
 * would hide the stand-in), and teardown removes it too.
 */
export function mountShaderBackground(host: HTMLElement, options: ShaderBackgroundOptions): () => void {
  const canvas = document.createElement("canvas");
  canvas.className = "bg-canvas";
  host.appendChild(canvas);
  let removed = false;
  const remove = () => {
    if (removed) return;
    removed = true;
    canvas.remove();
  };
  const stop = runShaderBackground(canvas, host, {
    ...options,
    onFallback: () => {
      remove();
      options.onFallback?.();
    },
  });
  return () => {
    stop();
    remove();
  };
}
