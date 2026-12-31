import { useEffect, useRef, useState } from "react";
import { mountShaderBackground, prefersReducedMotion } from "../../../utils/ui/motion/render/shaderBackground";
import { DOT_FIELD_CELL, DOT_FIELD_STILL_TIME } from "../../../utils/ui/motion/render/dotField";

/**
 * Projects — a dot field, in greyscale.
 *
 * Adapted from the owner's POWERSHELL.html reference: a fine lattice of dots
 * bent by slow flowing noise, brighter bands drifting through it, and a soft
 * lens that swells the dots under the pointer. Here the reference's indigo and
 * cyan become charcoal, grey and the occasional white glint, the whole field
 * sits darker, and the lens is gentler, so it reads as atmosphere behind the
 * project photos rather than a picture of its own.
 *
 * Still under reduced motion; a CSS dot lattice where WebGL is unavailable.
 * The 4K export paints the same field on the CPU (utils/dotField.ts).
 */

const FRAGMENT = `
precision highp float;
uniform vec2 uRes;uniform float uTime;uniform vec2 uMouse;uniform float uHover;uniform float uDpr;uniform float uCell;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*noise(p);p=p*2.03+17.1;a*=.5;}return v;}
void main(){
  vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);
  float cell=uCell*uDpr;
  float t=uTime*.05;
  vec2 q=px/uRes.y;
  vec2 warp=vec2(fbm(q*2.1+vec2(t,-.7*t)),fbm(q*2.1+vec2(-.8*t,t)+7.3))-.5;
  vec2 dm=px-uMouse;float r=170.*uDpr;
  float lens=uHover*exp(-dot(dm,dm)/(r*r));
  vec2 g=px-warp*cell*2.2-normalize(dm+1e-4)*lens*cell*.9;
  vec2 id=floor(g/cell);
  float d=length(fract(g/cell)-.5)*cell;
  float rad=(.85+.6*lens)*uDpr;
  float dotm=1.-smoothstep(rad-.7*uDpr,rad+.7*uDpr,d);
  float band=smoothstep(.45,.72,fbm(id*.04+vec2(1.3*t,.9*t)));
  float shade=mix(.13,.42,band)+.18*band*smoothstep(.6,.95,noise(id*.05+t*2.))+lens*.16;
  vec2 uv=px/uRes;
  float vig=1.-smoothstep(.15,1.4,length((uv-vec2(.5,.42))*vec2(1.,1.1)));
  gl_FragColor=vec4(vec3(shade*dotm*mix(.5,1.,vig)),1.);
}`;

export function DotFieldBackground() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const still = prefersReducedMotion();
    // The lens eases toward the pointer and fades after it stops; none of it touches React.
    const pointer = { x: -1e4, y: -1e4, tx: -1e4, ty: -1e4, hover: 0, target: 0, moved: 0 };
    const onMove = (event: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      pointer.tx = (event.clientX - rect.left) * dpr;
      pointer.ty = (event.clientY - rect.top) * dpr;
      if (pointer.hover < 0.01) {
        pointer.x = pointer.tx;
        pointer.y = pointer.ty;
      }
      pointer.target = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom ? 1 : 0;
      pointer.moved = performance.now();
    };
    if (!still) window.addEventListener("pointermove", onMove, { passive: true });
    const stop = mountShaderBackground(host, {
      fragment: FRAGMENT,
      stillTime: DOT_FIELD_STILL_TIME,
      reducedMotion: still,
      onFallback: () => setFallback(true),
      uniforms: ({ gl, location }) => {
        if (performance.now() - pointer.moved > 2500) pointer.target = 0;
        pointer.hover += (pointer.target - pointer.hover) * 0.08;
        pointer.x += (pointer.tx - pointer.x) * 0.16;
        pointer.y += (pointer.ty - pointer.y) * 0.16;
        gl.uniform2f(location("uMouse"), pointer.x, pointer.y);
        gl.uniform1f(location("uHover"), still ? 0 : pointer.hover);
        gl.uniform1f(location("uCell"), DOT_FIELD_CELL);
      },
    });
    return () => {
      window.removeEventListener("pointermove", onMove);
      stop();
    };
  }, []);

  return (
    <div ref={hostRef} className="page-background bg-dot-field" data-page-background="dot-field" aria-hidden="true">
      {/* The live canvas is made and removed by the effect (mountShaderBackground). */}
      {fallback && <div className="bg-dot-field-still" />}
    </div>
  );
}
