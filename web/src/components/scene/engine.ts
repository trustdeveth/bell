import * as THREE from "three";
import { annulusGeometry, arcsGeometry, instancedQuad, pixelTexture, premultiplied, refreshPixelTexture } from "./geometry";
import { llToVec, sampleLand } from "./land";
import { ATLAS_H, ATLAS_W, CLOCK_RECT, HOUR_RECT, PILL_H, PILL_RECT, PILL_W, drawAtlas, monoFamily, waitForFont, type PillInfo } from "./labels";
import { collectBoxes, findFreeDisc, type FreeRect } from "./placement";
import { CITIES, cityClock, nearest, openAt, parseState, sessionWindowUtc, stateSpec, sunPosition, wrap180, type SceneState, type StateSpec } from "./states";

export type { SceneState };
type Side = "left" | "right" | "center";

interface BellWindow {
  __bellState?: SceneState;
}

const FOV = 30;
const CAM_Z = 10;
const DPR_CAP = 1.75;
/** footprint radius (world units, scale 1): globe 1, dial to 1.47, numerals and clock line to ~1.6 */
const FOOT = 1.6;
const SUN_D = 2.1;
const CITY_HEX = { tokyo: "#ff6b6b", london: "#4f7cff", newyork: "#ffb21a" } as const;
const INK_DAY = new THREE.Color("#0d1424");
const INK_NIGHT = new THREE.Color("#e9eefc");

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const damp = (cur: number, tgt: number, rate: number, dt: number) => cur + (tgt - cur) * (1 - Math.exp(-rate * dt));
function num(v: string | undefined, def: number, lo: number, hi: number) {
  const n = v == null || v === "" ? NaN : Number(v);
  return Number.isFinite(n) ? clamp(n, lo, hi) : def;
}
/** relative luminance of a CSS colour string like rgb(…) (null if unparsable) */
function lum(css: string): number | null {
  const m = css.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const [r, g, b] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
  if (![r, g, b].every(Number.isFinite)) return null;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/** Fresh canvas + WebGL2 context per mount; soften attributes until one works. */
function createContext(aa: boolean): { canvas: HTMLCanvasElement; gl: WebGL2RenderingContext } | null {
  const base: WebGLContextAttributes = { alpha: true, premultipliedAlpha: true, antialias: aa, depth: true, stencil: false, preserveDrawingBuffer: false, failIfMajorPerformanceCaveat: false };
  const tries: WebGLContextAttributes[] = [
    { ...base, powerPreference: "high-performance" },
    { ...base, powerPreference: "default" },
    { ...base, antialias: false, powerPreference: "default" },
    { alpha: true },
  ];
  for (const attrs of tries) {
    const canvas = document.createElement("canvas");
    try {
      const gl = canvas.getContext("webgl2", attrs);
      if (gl) return { canvas, gl };
    } catch {
      /* try next */
    }
  }
  return null;
}

/* ================= shaders ================= */
/* Colours are authored in sRGB and written straight out (no tone mapping, no colour-space chunk). */

const OCEAN_VS = /* glsl */ `
varying vec3 vN; varying vec3 vW; varying vec3 vL;
void main() {
  vL = position;
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const OCEAN_FS = /* glsl */ `
uniform vec3 uSun; uniform float uDark;
varying vec3 vN; varying vec3 vW; varying vec3 vL;
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  float ndl = dot(N, uSun);
  float nv = max(dot(N, V), 0.0);
  float day = smoothstep(-0.10, 0.30, ndl);
  vec3 night = vec3(0.030, 0.046, 0.100);
  vec3 dayc = vec3(0.070, 0.150, 0.265);
  vec3 col = mix(night, dayc * (0.7 + 0.3 * nv), day);
  col += vec3(0.08, 0.10, 0.12) * pow(max(ndl, 0.0), 2.0);
  // twilight band: a warm, soft stripe along the terminator
  float tw = exp(-pow((ndl + 0.03) / 0.11, 2.0));
  col += vec3(0.95, 0.42, 0.16) * tw * 0.16;
  // sun glint on the water
  vec3 H = normalize(uSun + V);
  col += vec3(1.0, 0.82, 0.55) * pow(max(dot(N, H), 0.0), 70.0) * day * 0.45;
  // 15° graticule, hairline
  vec3 L = normalize(vL);
  float lat = asin(clamp(L.y, -1.0, 1.0));
  float lon = atan(L.x, L.z);
  float g = 0.2617994;
  float dl = abs(fract(lat / g + 0.5) - 0.5) * g;
  float dn = abs(fract(lon / g + 0.5) - 0.5) * g * cos(lat);
  float px = length(fwidth(L));
  float line = (1.0 - smoothstep(0.0, px * 1.1, dl)) + (1.0 - smoothstep(0.0, px * 1.1, dn)) * step(abs(lat), 1.36);
  col += vec3(0.55, 0.65, 0.85) * min(line, 1.0) * (0.035 + 0.04 * day) * smoothstep(0.0, 0.4, nv);
  // rim: warm on the day side, cool and faint on the night side (separates it from night skies)
  float f = pow(1.0 - nv, 3.0);
  vec3 rim = mix(vec3(0.16, 0.22, 0.42) * (0.55 + 0.45 * uDark), vec3(1.0, 0.70, 0.40), smoothstep(-0.25, 0.35, ndl));
  col += rim * f * 0.8;
  gl_FragColor = vec4(col, 1.0);
}`;

const ATMO_VS = OCEAN_VS;
const ATMO_FS = /* glsl */ `
uniform vec3 uSun; uniform float uDark; uniform float uEdge;
varying vec3 vN; varying vec3 vW; varying vec3 vL;
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  float nv = dot(N, V);
  float k = clamp(-nv / uEdge, 0.0, 1.0);
  float a = pow(k, 3.0);
  float ndl = dot(N, uSun);
  float dayk = smoothstep(-0.35, 0.35, ndl);
  float tw = exp(-pow(ndl / 0.18, 2.0));
  vec3 c = mix(vec3(0.30, 0.40, 0.72), vec3(1.0, 0.66, 0.34), dayk);
  c = mix(c, vec3(1.0, 0.48, 0.22), tw * 0.5);
  float alpha = a * mix(0.10 + 0.14 * uDark, 0.85, dayk);
  gl_FragColor = vec4(c * alpha, alpha * mix(0.95, 0.55, uDark));
}`;

const DOTS_VS = /* glsl */ `
attribute vec4 aP;
uniform vec3 uSun; uniform float uSize;
varying vec2 vUv; varying float vDay; varying float vFace; varying float vRnd; varying float vLat;
void main() {
  vec3 n = aP.xyz;
  vec3 up = abs(n.y) > 0.99 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 t = normalize(cross(up, n));
  vec3 b = cross(n, t);
  vec3 wn = normalize(mat3(modelMatrix) * n);
  float ndl = dot(wn, uSun);
  vDay = ndl;
  float s = uSize * (0.82 + 0.3 * smoothstep(-0.1, 0.5, ndl));
  vec3 p = n * 1.0015 + (t * position.x + b * position.y) * s * 2.0;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vFace = dot(wn, normalize(cameraPosition - w.xyz));
  vUv = position.xy * 2.0;
  vRnd = aP.w;
  vLat = n.y;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const DOTS_FS = /* glsl */ `
uniform float uDark; uniform float uLights;
varying vec2 vUv; varying float vDay; varying float vFace; varying float vRnd; varying float vLat;
void main() {
  float d = length(vUv);
  float a = 1.0 - smoothstep(0.62, 1.0, d);
  if (a <= 0.0) discard;
  float lit = smoothstep(-0.06, 0.32, vDay);
  vec3 dayc = mix(vec3(0.86, 0.80, 0.70), vec3(0.98, 0.93, 0.82), smoothstep(0.3, 0.9, vDay));
  vec3 nightc = vec3(0.20, 0.26, 0.42);
  vec3 col = mix(nightc, dayc, lit);
  // terminator: dots catch the low warm sun
  float tw = exp(-pow((vDay - 0.02) / 0.12, 2.0));
  col = mix(col, vec3(1.0, 0.62, 0.34), tw * 0.55);
  float alpha = mix(0.62, 1.0, lit);
  // city lights: sparse warm speckles on the night side, mostly mid latitudes
  float band = smoothstep(0.85, 0.35, abs(vLat - 0.45)) * 0.75 + 0.25;
  float on = step(vRnd, 0.16 * band) * (1.0 - smoothstep(-0.18, 0.02, vDay)) * uLights;
  float flick = 0.75 + 0.25 * fract(vRnd * 97.0);
  col = mix(col, vec3(1.0, 0.77, 0.42) * flick, on);
  alpha = max(alpha, on);
  alpha *= a * smoothstep(0.02, 0.28, vFace);
  gl_FragColor = vec4(col * alpha, alpha);
}`;

const ARC_VS = /* glsl */ `
attribute float aT; attribute float aArc; attribute vec3 color;
varying float vT; varying float vArc; varying vec3 vC; varying float vEdge;
void main() {
  vT = aT; vArc = aArc; vC = color;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vec3 N = normalize(mat3(modelMatrix) * normal);
  vEdge = abs(dot(N, normalize(cameraPosition - w.xyz)));
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const ARC_FS = /* glsl */ `
uniform vec3 uArc; uniform float uTime;
varying float vT; varying float vArc; varying vec3 vC; varying float vEdge;
void main() {
  float on = vArc < 0.5 ? uArc.x : vArc < 1.5 ? uArc.y : uArc.z;
  if (on < 0.003) discard;
  float head = fract(uTime * 0.16 + vArc * 0.37) * 1.3 - 0.15;
  float d = vT - head;
  float trail = d < 0.0 ? exp(d / 0.16) : exp(-d / 0.012);
  float ends = smoothstep(0.0, 0.05, vT) * smoothstep(1.0, 0.95, vT);
  float a = on * ends * pow(vEdge, 1.2) * (0.42 + 1.1 * trail);
  a = min(a, 1.0);
  vec3 c = mix(vC, vec3(1.0, 0.97, 0.9), trail * 0.45);
  gl_FragColor = vec4(c * a, a * 0.85);
}`;

/* city markers: kind 0 core disc, 1 ring, 2 pulse ring, 3 beam */
const MARK_VS = /* glsl */ `
attribute vec3 iPos; attribute vec3 iCol; attribute vec2 iKind;
uniform vec3 uOpen; uniform float uTime;
varying vec2 vUv; varying vec3 vC; varying float vKind; varying float vOpen; varying float vPh;
void main() {
  float kind = iKind.x; float city = iKind.y;
  float open = city < 0.5 ? uOpen.x : city < 1.5 ? uOpen.y : uOpen.z;
  vOpen = open; vKind = kind; vC = iCol;
  vec3 n = normalize(iPos);
  float ph = fract(uTime * 0.5 + city * 0.31);
  vPh = ph;
  vUv = position.xy * 2.0;
  vec4 w;
  if (kind < 2.5) {
    vec3 up = abs(n.y) > 0.99 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
    vec3 t = normalize(cross(up, n));
    vec3 b = cross(n, t);
    float s = kind < 0.5 ? 0.024 : kind < 1.5 ? 0.05 : 0.05 * (1.0 + 2.4 * ph);
    vec3 p = n * (1.003 + kind * 0.0005) + (t * position.x + b * position.y) * s * 2.0;
    w = modelMatrix * vec4(p, 1.0);
  } else {
    float sc = length(modelMatrix[0].xyz);
    vec3 wn = normalize(mat3(modelMatrix) * n);
    vec4 base = modelMatrix * vec4(n, 1.0);
    vec3 V = normalize(cameraPosition - base.xyz);
    vec3 side = normalize(cross(wn, V));
    float h = (0.07 + 0.17 * open) * sc;
    w = vec4(base.xyz + side * position.x * 0.016 * sc + wn * (position.y + 0.5) * h, 1.0);
  }
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const MARK_FS = /* glsl */ `
varying vec2 vUv; varying vec3 vC; varying float vKind; varying float vOpen; varying float vPh;
void main() {
  float d = length(vUv);
  vec3 dim = mix(vC, vec3(0.545, 0.592, 0.722), 0.55);
  vec3 c = mix(dim, vC, vOpen);
  float a;
  if (vKind < 0.5) {
    a = 1.0 - smoothstep(0.78, 1.0, d);
    c = mix(c, vec3(1.0), (1.0 - smoothstep(0.0, 0.42, d)) * 0.85);
  } else if (vKind < 1.5) {
    a = smoothstep(0.70, 0.78, d) * (1.0 - smoothstep(0.90, 0.98, d)) * (0.45 + 0.55 * vOpen);
  } else if (vKind < 2.5) {
    a = smoothstep(0.80, 0.88, d) * (1.0 - smoothstep(0.92, 1.0, d)) * (1.0 - vPh) * vOpen;
  } else {
    float y = vUv.y * 0.5 + 0.5;
    float x = abs(vUv.x);
    a = pow(1.0 - y, 1.6) * (1.0 - smoothstep(0.1, 1.0, x)) * (0.35 + 0.65 * vOpen);
    c = mix(c, vec3(1.0), (1.0 - smoothstep(0.0, 0.35, x)) * 0.4);
  }
  if (a <= 0.002) discard;
  gl_FragColor = vec4(c * a, a);
}`;

/* city pills: billboards of constant CSS-pixel size, anchored at the city */
const PILL_VS = /* glsl */ `
attribute vec3 iPos; attribute vec4 iUv; attribute vec4 iBox;
uniform vec2 uPx;
varying vec2 vUv; varying float vFace;
void main() {
  vec4 c = projectionMatrix * modelViewMatrix * vec4(iPos * 1.004, 1.0);
  vec2 q = position.xy + 0.5;
  vec2 px = iBox.zw + q * iBox.xy;
  c.xy += px * uPx * c.w;
  vUv = mix(iUv.xy, iUv.zw, q);
  vec3 wn = normalize(mat3(modelMatrix) * iPos);
  vec3 wp = (modelMatrix * vec4(iPos, 1.0)).xyz;
  vFace = dot(wn, normalize(cameraPosition - wp));
  gl_Position = c;
}`;

const PILL_FS = /* glsl */ `
uniform sampler2D uAtlas; uniform float uAlpha;
varying vec2 vUv; varying float vFace;
void main() {
  vec4 t = texture2D(uAtlas, vUv);
  float a = t.a * smoothstep(0.12, 0.38, vFace) * uAlpha;
  if (a <= 0.002) discard;
  gl_FragColor = vec4(t.rgb * a, a);
}`;

/* dial text: quads in the dial plane, white glyphs tinted to the sky ink */
const DTXT_VS = /* glsl */ `
attribute vec4 iBox; attribute vec4 iUv;
varying vec2 vUv;
void main() {
  vec2 q = position.xy + 0.5;
  vUv = mix(iUv.xy, iUv.zw, q);
  vec3 p = vec3(iBox.xy + position.xy * iBox.zw, 0.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const DTXT_FS = /* glsl */ `
uniform sampler2D uAtlas; uniform vec3 uInk; uniform float uAlpha;
varying vec2 vUv;
void main() {
  float a = texture2D(uAtlas, vUv).a * uAlpha;
  if (a <= 0.002) discard;
  gl_FragColor = vec4(uInk * a, a);
}`;

const DIAL_VS = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const DIAL_FS = /* glsl */ `
uniform vec3 uInk; uniform float uDark; uniform float uNow; uniform float uTime; uniform float uAlpha;
uniform vec2 uWin0; uniform vec2 uWin1; uniform vec2 uWin2; uniform vec3 uOpen;
uniform vec3 uC0; uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uSunC;
varying vec2 vUv;
float aa;
float band(float r, float r0, float r1) { return smoothstep(r0 - aa, r0 + aa, r) * (1.0 - smoothstep(r1 - aa, r1 + aa, r)); }
float inWin(float t, vec2 w, float aat) {
  float x = fract(t - w.x);
  float len = fract(w.y - w.x);
  return smoothstep(0.0, aat, x) * (1.0 - smoothstep(len - aat, len, x));
}
void over(inout vec4 acc, vec3 c, float a) { acc.rgb = c * a + acc.rgb * (1.0 - a); acc.a = a + acc.a * (1.0 - a); }
void main() {
  float t = vUv.x; float r = vUv.y;
  aa = max(fwidth(r) * 0.75, 1e-4);
  float circ = 6.2831853 * r;
  float aat = aa / circ;
  vec4 acc = vec4(0.0);
  // inner hairline
  over(acc, uInk, 0.22 * band(r, 1.243, 1.2465));
  // session tracks: rail, then the session window (bright when open, dim when closed)
  vec3 tr = vec3(1.272, 1.286, 1.300);
  for (int i = 0; i < 3; i++) {
    float r0 = i == 0 ? tr.x : i == 1 ? tr.y : tr.z;
    vec2 w = i == 0 ? uWin0 : i == 1 ? uWin1 : uWin2;
    vec3 c = i == 0 ? uC0 : i == 1 ? uC1 : uC2;
    float op = i == 0 ? uOpen.x : i == 1 ? uOpen.y : uOpen.z;
    float b = band(r, r0, r0 + 0.0075);
    over(acc, uInk, 0.07 * b);
    float wv = inWin(t, w, aat);
    vec3 cc = mix(mix(c, vec3(0.545, 0.592, 0.722), 0.45), c, op);
    float pulse = 0.88 + 0.12 * sin(uTime * 3.2 + float(i) * 2.0);
    over(acc, cc, b * wv * mix(0.5, pulse, op));
  }
  // the 24/7 perp band: always lit
  float pb = band(r, 1.3215, 1.3305);
  float shimmer = exp(-pow((fract(t - uTime * 0.045) - 0.5) / 0.05, 2.0));
  vec3 sunc = uSunC;
  over(acc, sunc, pb);
  float glow = exp(-pow((r - 1.326) / 0.011, 2.0)) * (0.28 + 0.4 * shimmer);
  acc.rgb += sunc * glow * (0.5 + 0.5 * uDark);
  acc.a += glow * (0.35 - 0.2 * uDark) * (1.0 - acc.a);
  // hour ticks (24), the four cardinal hours longer; quarter-hour hairlines
  float h = t * 24.0;
  float hi = floor(h + 0.5);
  float dh = abs(h - hi) / 24.0 * circ;
  float major = step(mod(hi, 6.0), 0.5);
  float tw = mix(0.0042, 0.0058, major);
  float tick = (1.0 - smoothstep(tw - aa, tw + aa, dh)) * band(r, 1.352, mix(1.388, 1.414, major));
  over(acc, uInk, tick * mix(0.55, 0.9, major));
  float q = t * 96.0;
  float dq = abs(q - floor(q + 0.5)) / 96.0 * circ;
  float minor = (1.0 - smoothstep(0.0022 - aa, 0.0022 + aa, dq)) * band(r, 1.352, 1.366);
  over(acc, uInk, minor * 0.28);
  // now needle and its head
  float dn = abs(fract(t - uNow + 0.5) - 0.5) * circ;
  float needle = (1.0 - smoothstep(0.0032 - aa, 0.0032 + aa, dn)) * band(r, 1.236, 1.425);
  over(acc, uInk, needle * 0.95);
  float hw = clamp((r - 1.426) / 0.042, 0.0, 1.0) * 0.026;
  float head = (1.0 - smoothstep(hw - aa, hw + aa, dn)) * band(r, 1.426, 1.468);
  over(acc, sunc, head);
  float dot0 = 1.0 - smoothstep(0.011 - aa, 0.011 + aa, length(vec2(dn, r - 1.326)));
  over(acc, mix(sunc, vec3(1.0), 0.55), dot0);
  acc *= uAlpha;
  if (acc.a <= 0.002) discard;
  gl_FragColor = acc;
}`;

const SUN_VS = /* glsl */ `
uniform vec3 uPos; uniform float uSize;
varying vec2 vUv;
void main() {
  vec4 c = modelViewMatrix * vec4(uPos, 1.0);
  c.xy += position.xy * uSize * 2.0;
  vUv = position.xy * 2.0;
  gl_Position = projectionMatrix * c;
}`;

const SUN_FS = /* glsl */ `
uniform float uVis; uniform float uDark; uniform float uCore;
varying vec2 vUv;
void main() {
  float d = length(vUv);
  float core = (1.0 - smoothstep(uCore - 0.012, uCore + 0.004, d));
  float halo = exp(-d * d * 14.0) * 0.55 + exp(-d * 6.0) * 0.3;
  halo *= 1.0 - smoothstep(0.75, 1.0, d);
  vec3 cc = mix(vec3(1.0, 0.76, 0.24), vec3(1.0, 0.95, 0.80), (1.0 - smoothstep(0.0, uCore, d)) * (0.35 + 0.5 * uDark));
  vec3 hc = mix(vec3(1.0, 0.62, 0.12), vec3(1.0, 0.72, 0.30), uDark);
  float ha = halo * (1.0 - core);
  vec3 rgb = cc * core + hc * ha;
  float a = core + ha * mix(0.8, 0.45, uDark);
  gl_FragColor = vec4(rgb, a) * uVis;
}`;

/* ================= engine ================= */

export class BellEngine {
  private host: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 100);
  private anchor = new THREE.Group();
  private tilt = new THREE.Group();
  private globe = new THREE.Group();
  private dial = new THREE.Group();
  private disposables: { dispose(): void }[] = [];

  private oceanU: Record<string, THREE.IUniform>;
  private atmoU: Record<string, THREE.IUniform>;
  private dotsU: Record<string, THREE.IUniform>;
  private arcU: Record<string, THREE.IUniform>;
  private markU: Record<string, THREE.IUniform>;
  private pillU: Record<string, THREE.IUniform>;
  private dtxtU: Record<string, THREE.IUniform>;
  private dialU: Record<string, THREE.IUniform>;
  private sunU: Record<string, THREE.IUniform>;
  private pillGeo: THREE.InstancedBufferGeometry;
  private atlasCv: HTMLCanvasElement;
  private atlasTex?: THREE.DataTexture;
  private fam = "monospace";
  private atlasKey = "";
  private atlasAt = -1;
  readonly dotCount: number;

  /* state */
  private state: SceneState = "now";
  private spec: StateSpec;
  private side: Side = "center";
  private secScale = 1;
  private secDim = 1;
  private darkT = 0;
  private dark = 0;
  /** view (degrees) and sun-time offset (minutes), eased toward the state's targets */
  private vLat = 18;
  private vLon = 0;
  private offMin = 0;
  private spinLon = 0;
  private lonVel = 0;
  private gScale = 1;
  private sunBehind = 0;
  private sunSize = 1;
  private arcFloor = 0;
  private openS = new Float32Array(3);
  private arcS = new Float32Array(3);
  private sunLocal = new THREE.Vector3();
  private sunTilt = new THREE.Vector3();
  private sunWorld = new THREE.Vector3();
  private qa = new THREE.Quaternion();

  /* placement */
  private ax = 0;
  private ay = 0;
  private asc = 1;
  private dim = 1;
  private opacityShown = -1;
  private free: FreeRect | null = null;
  private behind: FreeRect | null = null;
  private freeOk = false;
  private scanDirty = true;
  private lastScan = -1;
  private placeMode: "free" | "behind" | "tuck" | "fallback" = "fallback";

  /* input */
  private mx = 0;
  private my = 0;
  private hasPointer = false;
  private yaw = 0;
  private pitch = 0;
  private yawV = 0;
  private pitchV = 0;
  private scrollY = 0;
  private scrollAcc = 0;
  private scrollVel = 0;

  /* loop */
  private ready = false;
  private t = 0;
  private frame = 0;
  private raf = 0;
  private last = 0;
  private running = false;
  private visible = true;
  private onscreen = true;
  private disposed = false;
  private reduced: boolean;
  private dpr: number;
  private slowFrames = 0;
  private sections: HTMLElement[] = [];
  private io?: IntersectionObserver;
  private mq?: MediaQueryList;
  private W = 1;
  private H = 1;

  static create(host: HTMLElement): BellEngine | null {
    try {
      return new BellEngine(host);
    } catch {
      host.querySelectorAll("canvas").forEach((c) => c.remove());
      return null;
    }
  }

  private constructor(host: HTMLElement) {
    this.host = host;
    this.reduced = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
    this.spec = stateSpec("now", Date.now());

    const ctx = createContext(this.dpr < 1.5);
    if (!ctx) throw new Error("webgl2 unavailable");
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: ctx.canvas, context: ctx.gl, alpha: true, premultipliedAlpha: true });
    } catch (e) {
      ctx.canvas.remove();
      throw e;
    }
    this.renderer = renderer;
    try {
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(this.dpr);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.info.autoReset = true;
      const cv = renderer.domElement;
      cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;opacity:0;transition:opacity .9s ease;";
      cv.setAttribute("aria-hidden", "true");
      host.appendChild(cv);
      cv.addEventListener("webglcontextlost", this.onContextLost, false);

      this.scene.add(this.anchor);
      this.anchor.add(this.tilt);
      this.tilt.add(this.globe);
      this.tilt.add(this.dial);
      this.dial.rotation.x = -0.16;

      const mobile = (host.clientWidth || window.innerWidth) < 760;
      const own = <T extends { dispose(): void }>(x: T) => (this.disposables.push(x), x);
      const sunU = { uSun: { value: this.sunWorld } };
      const darkU = { value: 0 };
      const timeU = { value: 0 };

      /* ---- ocean ---- */
      this.oceanU = { ...sunU, uDark: darkU };
      const oceanMat = own(new THREE.ShaderMaterial({ uniforms: this.oceanU, vertexShader: OCEAN_VS, fragmentShader: OCEAN_FS }));
      const ocean = new THREE.Mesh(own(new THREE.SphereGeometry(1, mobile ? 72 : 112, mobile ? 48 : 72)), oceanMat);
      ocean.renderOrder = 1;
      this.globe.add(ocean);

      /* ---- atmosphere (back faces of a slightly larger shell: a thin rim outside the limb) ---- */
      const AR = 1.075;
      this.atmoU = { ...sunU, uDark: darkU, uEdge: { value: Math.sqrt(1 - 1 / (AR * AR)) } };
      const atmoMat = own(premultiplied(new THREE.ShaderMaterial({ uniforms: this.atmoU, vertexShader: ATMO_VS, fragmentShader: ATMO_FS, side: THREE.BackSide })));
      const atmo = new THREE.Mesh(own(new THREE.SphereGeometry(AR, 96, 64)), atmoMat);
      atmo.renderOrder = 2;
      this.globe.add(atmo);

      /* ---- land dots ---- */
      const step = mobile ? 1.05 : 0.78;
      const land = sampleLand(step);
      this.dotCount = land.count;
      const dotGeo = own(instancedQuad(land.count));
      dotGeo.setAttribute("aP", new THREE.InstancedBufferAttribute(land.data, 4));
      this.dotsU = { ...sunU, uDark: darkU, uSize: { value: step * (Math.PI / 180) * 0.3 }, uLights: { value: 1 } };
      const dotMat = own(premultiplied(new THREE.ShaderMaterial({ uniforms: this.dotsU, vertexShader: DOTS_VS, fragmentShader: DOTS_FS })));
      const dots = new THREE.Mesh(dotGeo, dotMat);
      dots.frustumCulled = false;
      dots.renderOrder = 3;
      this.globe.add(dots);

      /* ---- session arcs ---- */
      const cv3 = CITIES.map((c) => llToVec(c.lat, c.lon));
      const cc = CITIES.map((c) => new THREE.Color(CITY_HEX[c.id]));
      const arcGeo = own(
        arcsGeometry([
          { a: cv3[0], b: cv3[1], ca: cc[0], cb: cc[1] },
          { a: cv3[1], b: cv3[2], ca: cc[1], cb: cc[2] },
          { a: cv3[2], b: cv3[0], ca: cc[2], cb: cc[0] },
        ]),
      );
      this.arcU = { uArc: { value: new THREE.Vector3() }, uTime: timeU };
      const arcMat = own(premultiplied(new THREE.ShaderMaterial({ uniforms: this.arcU, vertexShader: ARC_VS, fragmentShader: ARC_FS })));
      const arcs = new THREE.Mesh(arcGeo, arcMat);
      arcs.renderOrder = 4;
      this.globe.add(arcs);

      /* ---- city markers ---- */
      const nM = CITIES.length * 4;
      const mPos = new Float32Array(nM * 3);
      const mCol = new Float32Array(nM * 3);
      const mKind = new Float32Array(nM * 2);
      // beams first so the discs draw over them
      const kinds = [3, 1, 2, 0];
      let k = 0;
      for (const kind of kinds) {
        CITIES.forEach((_, i) => {
          mPos.set([cv3[i].x, cv3[i].y, cv3[i].z], k * 3);
          mCol.set([cc[i].r, cc[i].g, cc[i].b], k * 3);
          mKind.set([kind, i], k * 2);
          k++;
        });
      }
      const markGeo = own(instancedQuad(nM));
      markGeo.setAttribute("iPos", new THREE.InstancedBufferAttribute(mPos, 3));
      markGeo.setAttribute("iCol", new THREE.InstancedBufferAttribute(mCol, 3));
      markGeo.setAttribute("iKind", new THREE.InstancedBufferAttribute(mKind, 2));
      this.markU = { uOpen: { value: new THREE.Vector3() }, uTime: timeU };
      const markMat = own(premultiplied(new THREE.ShaderMaterial({ uniforms: this.markU, vertexShader: MARK_VS, fragmentShader: MARK_FS })));
      const marks = new THREE.Mesh(markGeo, markMat);
      marks.frustumCulled = false;
      marks.renderOrder = 5;
      this.globe.add(marks);

      /* ---- label atlas ---- */
      this.atlasCv = document.createElement("canvas");
      this.atlasCv.width = ATLAS_W;
      this.atlasCv.height = ATLAS_H;
      this.atlasCv.getContext("2d", { willReadFrequently: true });
      this.atlasTex = pixelTexture(this.atlasCv);
      this.atlasTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      const uvRect = (r: readonly number[]) => [r[0] / ATLAS_W, 1 - (r[1] + r[3]) / ATLAS_H, (r[0] + r[2]) / ATLAS_W, 1 - r[1] / ATLAS_H];

      /* ---- city pills ---- */
      const pPos = new Float32Array(CITIES.length * 3);
      const pUv = new Float32Array(CITIES.length * 4);
      CITIES.forEach((_, i) => {
        pPos.set([cv3[i].x, cv3[i].y, cv3[i].z], i * 3);
        pUv.set(uvRect(PILL_RECT[i]), i * 4);
      });
      this.pillGeo = own(instancedQuad(CITIES.length));
      this.pillGeo.setAttribute("iPos", new THREE.InstancedBufferAttribute(pPos, 3));
      this.pillGeo.setAttribute("iUv", new THREE.InstancedBufferAttribute(pUv, 4));
      this.pillGeo.setAttribute("iBox", new THREE.InstancedBufferAttribute(new Float32Array(CITIES.length * 4), 4));
      this.pillU = { uAtlas: { value: this.atlasTex }, uPx: { value: new THREE.Vector2(1, 1) }, uAlpha: { value: 1 } };
      const pillMat = own(premultiplied(new THREE.ShaderMaterial({ uniforms: this.pillU, vertexShader: PILL_VS, fragmentShader: PILL_FS, depthTest: false })));
      const pills = new THREE.Mesh(this.pillGeo, pillMat);
      pills.frustumCulled = false;
      pills.renderOrder = 9;
      this.globe.add(pills);
      this.layoutPills(mobile);

      /* ---- 24 h dial ---- */
      const inkU = { value: INK_DAY.clone() };
      this.dialU = {
        uInk: inkU,
        uDark: darkU,
        uNow: { value: 0 },
        uTime: timeU,
        uAlpha: { value: 1 },
        uWin0: { value: new THREE.Vector2() },
        uWin1: { value: new THREE.Vector2() },
        uWin2: { value: new THREE.Vector2() },
        uOpen: this.markU.uOpen,
        uC0: { value: cc[0] },
        uC1: { value: cc[1] },
        uC2: { value: cc[2] },
        uSunC: { value: new THREE.Color("#ffb21a") },
      };
      const dialMat = own(premultiplied(new THREE.ShaderMaterial({ uniforms: this.dialU, vertexShader: DIAL_VS, fragmentShader: DIAL_FS, side: THREE.DoubleSide })));
      const dialMesh = new THREE.Mesh(own(annulusGeometry(1.23, 1.475, mobile ? 256 : 384)), dialMat);
      dialMesh.renderOrder = 6;
      this.dial.add(dialMesh);

      /* ---- dial text: 00 / 06 / 18 numerals and the clock line at the bottom ---- */
      const th = 0.074;
      const boxes: [number, number, number, number, readonly number[]][] = [
        [0, 1.535, th * (96 / 56), th, HOUR_RECT[0]],
        [1.555, 0, th * (96 / 56), th, HOUR_RECT[1]],
        [-1.555, 0, th * (96 / 56), th, HOUR_RECT[3]],
        [0, -1.535, th * (512 / 56), th, CLOCK_RECT],
      ];
      const dBox = new Float32Array(boxes.length * 4);
      const dUv = new Float32Array(boxes.length * 4);
      boxes.forEach((b, i) => {
        dBox.set([b[0], b[1], b[2], b[3]], i * 4);
        dUv.set(uvRect(b[4]), i * 4);
      });
      const dGeo = own(instancedQuad(boxes.length));
      dGeo.setAttribute("iBox", new THREE.InstancedBufferAttribute(dBox, 4));
      dGeo.setAttribute("iUv", new THREE.InstancedBufferAttribute(dUv, 4));
      this.dtxtU = { uAtlas: { value: this.atlasTex }, uInk: inkU, uAlpha: { value: 0.8 } };
      const dMat = own(premultiplied(new THREE.ShaderMaterial({ uniforms: this.dtxtU, vertexShader: DTXT_VS, fragmentShader: DTXT_FS, side: THREE.DoubleSide })));
      const dTxt = new THREE.Mesh(dGeo, dMat);
      dTxt.frustumCulled = false;
      dTxt.renderOrder = 7;
      this.dial.add(dTxt);

      /* ---- the sun ---- */
      this.sunU = { uPos: { value: new THREE.Vector3(-1.6, 0.6, -2.5) }, uSize: { value: 0.6 }, uVis: { value: 1 }, uDark: darkU, uCore: { value: 0.15 } };
      const sunMat = own(premultiplied(new THREE.ShaderMaterial({ uniforms: this.sunU, vertexShader: SUN_VS, fragmentShader: SUN_FS })));
      const sun = new THREE.Mesh(own(new THREE.PlaneGeometry(1, 1)), sunMat);
      sun.frustumCulled = false;
      sun.renderOrder = 0;
      this.tilt.add(sun);

      this.timeU = timeU;
      this.darkU = darkU;

      /* ---- initial state, settled ---- */
      this.onResize();
      this.readDom(true);
      this.settle();
      this.scan();
      this.layout(0, true);

      /* ---- events ---- */
      window.addEventListener("resize", this.onResize, { passive: true });
      window.addEventListener("pointermove", this.onPointer, { passive: true });
      document.documentElement.addEventListener("pointerleave", this.onPointerLeave);
      window.addEventListener("scroll", this.onScroll, { passive: true });
      document.addEventListener("visibilitychange", this.onVisibility);
      if (typeof IntersectionObserver !== "undefined") {
        this.io = new IntersectionObserver((es) => {
          this.onscreen = es.some((e) => e.isIntersecting);
          this.updateRunning();
        });
        this.io.observe(cv);
      }
      if (typeof matchMedia !== "undefined") {
        this.mq = matchMedia("(prefers-reduced-motion: reduce)");
        this.mq.addEventListener?.("change", this.onMotionPref);
      }
      host.dataset.dots = String(this.dotCount);
      renderer.compile(this.scene, this.camera);

      /* labels: wait for Red Hat Mono (with a timeout), then show the canvas */
      this.fam = monoFamily();
      waitForFont(this.fam).then(() => {
        if (this.disposed) return;
        this.ready = true;
        this.atlasKey = "";
        this.updateLabels(true);
        this.updateOpacity(true);
        if (this.reduced) this.renderOnce();
      });
      this.updateRunning();
      if (this.reduced) this.renderOnce();
    } catch (e) {
      try {
        for (const d of this.disposables) d.dispose();
        this.atlasTex?.dispose();
        renderer.dispose();
      } catch {
        /* ignore */
      }
      renderer.domElement.remove();
      throw e;
    }
  }

  private timeU!: { value: number };
  private darkU!: { value: number };

  /* ================= lifecycle ================= */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("pointermove", this.onPointer);
    document.documentElement.removeEventListener("pointerleave", this.onPointerLeave);
    window.removeEventListener("scroll", this.onScroll);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.mq?.removeEventListener?.("change", this.onMotionPref);
    this.io?.disconnect();
    delete (window as unknown as BellWindow).__bellState;
    this.renderer.domElement.removeEventListener("webglcontextlost", this.onContextLost);
    for (const d of this.disposables) d.dispose();
    this.atlasTex?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.renderer.domElement.style.opacity = "0";
  };

  private onMotionPref = () => {
    this.reduced = !!this.mq?.matches;
    this.updateRunning();
    if (this.reduced) this.renderOnce();
  };

  private onVisibility = () => {
    this.visible = document.visibilityState !== "hidden";
    this.updateRunning();
  };

  private updateRunning() {
    const should = !this.disposed && this.visible && this.onscreen && !this.reduced;
    if (should && !this.running) {
      this.running = true;
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    } else if (!should && this.running) {
      this.running = false;
      cancelAnimationFrame(this.raf);
    }
  }

  private onResize = () => {
    this.scanDirty = true;
    const w = Math.max(1, this.host.clientWidth || window.innerWidth);
    const h = Math.max(1, this.host.clientHeight || window.innerHeight);
    const mobChanged = this.W < 760 !== w < 760;
    this.W = w;
    this.H = h;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    (this.pillU.uPx.value as THREE.Vector2).set(2 / w, 2 / h);
    if (mobChanged) this.layoutPills(w < 760);
    if (this.reduced) this.renderOnce();
  };

  private onPointer = (e: PointerEvent) => {
    const W = window.innerWidth || 1;
    const H = window.innerHeight || 1;
    this.mx = clamp((e.clientX / W) * 2 - 1, -1, 1);
    this.my = clamp(-((e.clientY / H) * 2 - 1), -1, 1);
    this.hasPointer = true;
  };

  private onPointerLeave = () => {
    this.hasPointer = false;
  };

  private onScroll = () => {
    const y = window.scrollY || 0;
    this.scrollAcc += y - this.scrollY;
    this.scrollY = y;
    this.scanDirty = true;
    if (this.reduced) this.renderOnce();
  };

  private renderPending = false;
  /** reduced motion: one settled, static frame of the current section's state */
  private renderOnce() {
    if (this.renderPending || this.disposed) return;
    this.renderPending = true;
    requestAnimationFrame(() => {
      this.renderPending = false;
      if (this.disposed) return;
      this.readDom(true);
      this.settle();
      this.yaw = this.pitch = this.yawV = this.pitchV = 0;
      this.scan();
      this.layout(0, true);
      this.applyScene(0);
      this.renderer.render(this.scene, this.camera);
      this.host.dataset.calls = String(this.renderer.info.render.calls);
    });
  }

  private loop = (now: number) => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.loop);
    const rawDt = (now - this.last) / 1000;
    this.last = now;
    const dt = clamp(rawDt, 0, 0.1);
    this.adaptQuality(rawDt);
    this.tick(dt);
    this.renderer.render(this.scene, this.camera);
    if (this.frame % 60 === 1) this.host.dataset.calls = String(this.renderer.info.render.calls);
  };

  private adaptQuality(rawDt: number) {
    if (this.frame < 90 || this.dpr <= 1) return;
    if (rawDt > 1 / 38) this.slowFrames++;
    else this.slowFrames = Math.max(0, this.slowFrames - 1);
    if (this.slowFrames > 90) {
      this.slowFrames = 0;
      this.dpr = Math.max(1, this.dpr - 0.25);
      this.onResize();
    }
  }

  /* ================= DOM driving ================= */
  private readDom(force: boolean) {
    if (force || this.frame % 45 === 0 || this.sections.length === 0) {
      this.sections = Array.from(document.querySelectorAll<HTMLElement>("[data-scene]"));
    }
    const mid = window.innerHeight * 0.5;
    let best: HTMLElement | null = null;
    let bd = Infinity;
    for (const el of this.sections) {
      const r = el.getBoundingClientRect();
      if (r.height <= 0) continue;
      const d = r.top > mid ? r.top - mid : r.bottom < mid ? mid - r.bottom : 0;
      if (d < bd) {
        bd = d;
        best = el;
      }
    }
    let next: SceneState = this.state;
    let side: Side = "center";
    let scale = 1;
    let dim = 1;
    if (best) {
      next = parseState(best.dataset.scene) ?? next;
      const sd = best.dataset.side;
      side = sd === "left" || sd === "right" ? sd : "center";
      scale = num(best.dataset.scale, 1, 0.3, 2.5);
      dim = num(best.dataset.dim, 1, 0, 1);
      // light or dark sky: from the section's ink (light ink = dark sky)
      if (force || this.frame % 20 === 0 || next !== this.state) {
        const L = lum(getComputedStyle(best).color);
        if (L != null) this.darkT = L > 0.55 ? 1 : 0;
      }
    }
    this.side = side;
    this.secScale = scale;
    this.secDim = dim;
    const W = window as unknown as BellWindow;
    if (next !== this.state || W.__bellState !== next) {
      const changed = next !== this.state;
      this.state = next;
      if (changed || force) this.spec = stateSpec(next, Date.now());
      this.scanDirty = true;
      this.emitState();
    }
  }

  private emitState() {
    (window as unknown as BellWindow).__bellState = this.state;
    this.host.dataset.state = this.state;
    try {
      window.dispatchEvent(new CustomEvent("bell:state", { detail: { state: this.state } }));
    } catch {
      /* old browsers */
    }
  }

  /* ================= state → targets ================= */
  private targetLon(subLon: number) {
    const s = this.spec;
    return s.lonFromSun ? subLon + s.lon : s.lon;
  }

  /** jump every eased value to the current state's target (first frame, reduced motion) */
  private settle() {
    const now = Date.now();
    this.spec = stateSpec(this.state, now);
    const s = this.spec;
    this.offMin = s.offsetMin ?? 0;
    const sub = sunPosition(new Date(now + this.offMin * 60000));
    this.vLon = this.targetLon(sub.lon);
    this.vLat = s.lat;
    this.spinLon = 0;
    this.lonVel = 0;
    this.gScale = s.scale;
    this.sunBehind = s.sunBehind;
    this.sunSize = s.sunSize;
    this.arcFloor = s.arcFloor;
    this.dark = this.darkT;
    const t = now + this.offMin * 60000;
    CITIES.forEach((c, i) => (this.openS[i] = openAt(t, c, s.sessions) ? 1 : 0));
    this.arcTargets(this.arcS, 1);
  }

  private arcTargets(out: Float32Array, a: number) {
    const o = this.openS;
    const pair = (i: number, j: number) => Math.min(o[i], o[j]);
    const f = this.arcFloor;
    const tg = [Math.max(pair(0, 1), f), Math.max(pair(1, 2), f), Math.max(pair(2, 0), f)];
    for (let i = 0; i < 3; i++) out[i] += (tg[i] - out[i]) * a;
  }

  /* ================= frame ================= */
  private tick(dt: number) {
    this.frame++;
    this.t += dt;
    this.readDom(false);
    if ((this.scanDirty && this.t - this.lastScan > 0.22) || this.t - this.lastScan > 1.2) this.scan();

    const now = Date.now();
    const s = this.spec;
    // sun time: ease the offset the short way round the clock
    const tgtOff = s.offsetMin ?? 0;
    this.offMin = damp(this.offMin, nearest(this.offMin, tgtOff, 1440), 1.5, dt);
    if (this.offMin > 720) this.offMin -= 1440;
    else if (this.offMin < -720) this.offMin += 1440;
    const t = now + this.offMin * 60000;
    const sub = sunPosition(new Date(t));

    // view: ease lat/lon toward the state target; spin and scroll momentum on top
    const lonT = this.targetLon(sub.lon);
    this.vLon = damp(this.vLon, nearest(this.vLon, lonT, 360), 1.4, dt);
    this.vLon = wrap180(this.vLon);
    this.vLat = damp(this.vLat, s.lat, 1.4, dt);
    const sv = dt > 0 ? this.scrollAcc / dt : 0;
    this.scrollAcc = 0;
    this.scrollVel = damp(this.scrollVel, clamp(sv, -6000, 6000), 6, dt);
    this.lonVel += (s.spin - this.lonVel) * (1 - Math.exp(-1.2 * dt));
    this.lonVel += clamp(this.scrollVel, -3000, 3000) * 0.0054 * dt;
    this.spinLon += this.lonVel * dt;
    // without spin, the momentum drifts back so the target stays in front
    if (s.spin === 0) this.spinLon = damp(this.spinLon, 0, 0.6, dt);
    this.spinLon = wrap180(this.spinLon);

    this.gScale = damp(this.gScale, s.scale, 2, dt);
    this.sunBehind = damp(this.sunBehind, s.sunBehind, 1.8, dt);
    this.sunSize = damp(this.sunSize, s.sunSize, 1.8, dt);
    this.arcFloor = damp(this.arcFloor, s.arcFloor, 2, dt);
    this.dark = damp(this.dark, this.darkT, 3, dt);

    CITIES.forEach((c, i) => (this.openS[i] = damp(this.openS[i], openAt(t, c, s.sessions) ? 1 : 0, 3, dt)));
    this.arcTargets(this.arcS, 1 - Math.exp(-3 * dt));

    // mouse: a damped spring with a little overshoot (gentle inertia)
    const tx = this.hasPointer ? this.mx : 0;
    const ty = this.hasPointer ? this.my : 0;
    const K = 14;
    const C = 5.2;
    this.yawV += ((tx * 0.42 - this.yaw) * K - this.yawV * C) * dt;
    this.pitchV += ((-ty * 0.26 - this.pitch) * K - this.pitchV * C) * dt;
    this.yaw += this.yawV * dt;
    this.pitch += this.pitchV * dt;

    this.layout(dt, false);
    this.applyScene(t);
  }

  /** push the eased state into the scene graph and uniforms */
  private applyScene(tSun: number) {
    const now = Date.now();
    const t = tSun || now + this.offMin * 60000;
    const sub = sunPosition(new Date(t));
    llToVec(sub.lat, sub.lon, this.sunLocal);

    const RAD = Math.PI / 180;
    const sway = this.reduced ? 0 : Math.sin(this.t * 0.21) * 2.2;
    this.globe.rotation.set(this.vLat * RAD, -(this.vLon + this.spinLon + sway) * RAD, 0, "XYZ");
    this.globe.scale.setScalar(this.gScale);
    this.dial.scale.setScalar(this.gScale);
    this.tilt.rotation.set(this.pitch + clamp(this.scrollVel / 5000, -1, 1) * 0.06, this.yaw, 0, "YXZ");

    this.anchor.updateMatrixWorld(true);
    // sun in tilt space (for the disc) and in world space (for lighting)
    this.sunTilt.copy(this.sunLocal).applyQuaternion(this.globe.quaternion);
    this.globe.getWorldQuaternion(this.qa);
    this.sunWorld.copy(this.sunLocal).applyQuaternion(this.qa).normalize();

    const st = this.sunTilt;
    const sb = this.sunBehind;
    // the disc sits where the light comes from, projected onto the backdrop behind the globe;
    // facing the camera it fades (the sun is behind the viewer then)
    const sp = this.sunU.uPos.value as THREE.Vector3;
    const len = Math.hypot(st.x, st.y) || 1e-3;
    const rad = SUN_D * Math.min(1, len * 1.25) * (1 - sb) + 0.16 * sb;
    sp.set((st.x / len) * rad, (st.y / len) * rad + 0.05 * sb, -2.5 - 1.5 * sb);
    const vis = (1 - THREE.MathUtils.smoothstep(st.z, 0.72, 0.95)) * (1 - sb) + sb;
    this.sunU.uVis.value = vis;
    this.sunU.uSize.value = 0.62 * this.sunSize * (this.W < 760 ? 1.1 : 1);
    this.sunU.uCore.value = 0.15 - 0.03 * sb;

    this.timeU.value = this.t;
    this.darkU.value = this.dark;
    (this.dialU.uInk.value as THREE.Color).copy(INK_DAY).lerp(INK_NIGHT, this.dark);
    (this.dialU.uSunC.value as THREE.Color).setRGB(1, 0.698 - 0.07 * (1 - this.dark), 0.102 - 0.1 * (1 - this.dark));
    (this.markU.uOpen.value as THREE.Vector3).set(this.openS[0], this.openS[1], this.openS[2]);
    (this.arcU.uArc.value as THREE.Vector3).set(this.arcS[0], this.arcS[1], this.arcS[2]);
    this.dotsU.uLights.value = 1;

    // dial: now needle (UTC turn) and the session windows of the displayed day
    const d = new Date(t);
    const utcMin = d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60;
    this.dialU.uNow.value = utcMin / 1440;
    if (this.frame % 30 === 0 || this.frame < 2) {
      CITIES.forEach((c, i) => {
        const w = sessionWindowUtc(t, c);
        (this.dialU[`uWin${i}`].value as THREE.Vector2).set(w.open / 1440, w.close / 1440);
      });
    }
    this.updateLabels(false, t);
  }

  private layoutPills(mobile: boolean) {
    const box = this.pillGeo.getAttribute("iBox") as THREE.InstancedBufferAttribute;
    const k = mobile ? 0.36 : 0.44;
    const w = PILL_W * k;
    const h = PILL_H * k;
    for (let i = 0; i < CITIES.length; i++) box.setXYZW(i, w, h, 14, -h / 2 + 14);
    box.needsUpdate = true;
  }

  /** redraw the label atlas when a city clock, a session or the dial clock changes (throttled) */
  private updateLabels(force: boolean, tSun?: number) {
    if (!this.ready) return;
    const t = tSun ?? Date.now() + this.offMin * 60000;
    const d = new Date(t);
    const pills: PillInfo[] = CITIES.map((c, i) => ({ name: c.name, hhmm: cityClock(d, c.tz).hhmm, open: this.openS[i] > 0.5, color: CITY_HEX[c.id] }));
    const hh = String(d.getUTCHours()).padStart(2, "0");
    const mm = String(d.getUTCMinutes()).padStart(2, "0");
    const clock = `UTC ${hh}:${mm} · PERPS 24/7`;
    const key = pills.map((p) => p.hhmm + (p.open ? 1 : 0)).join() + clock;
    if (key === this.atlasKey) return;
    if (!force && this.t - this.atlasAt < 0.12) return;
    this.atlasKey = key;
    this.atlasAt = this.t;
    drawAtlas(this.atlasCv, this.fam, pills, clock);
    if (this.atlasTex) refreshPixelTexture(this.atlasTex, this.atlasCv);
  }

  /** anchor position / scale from the free-space placement, camera parallax */
  private layout(dt: number, instant: boolean) {
    const halfH = CAM_Z * Math.tan((FOV * Math.PI) / 360);
    const halfW = halfH * (this.W / this.H);
    const mobile = this.W < 760;
    const ppu = this.H / (2 * halfH);
    const foot = FOOT;
    const maxW = halfW * 2 * (mobile ? 0.98 : this.side === "center" ? 0.6 : 0.46);
    const maxH = halfH * 2 * (mobile ? 0.62 : 0.84);
    const cap = Math.min(maxW / (2 * foot), maxH / (2 * foot), 1.45) * this.secScale;
    let cx = 0;
    let cy = 0;
    let ts = cap;
    type Mode = "free" | "behind" | "tuck";
    const fpx = foot * 2 * ppu;
    const minPx = (k: Mode) => (k === "tuck" ? (mobile ? 170 : 220) : mobile ? 240 : 320);
    const need = (k: Mode) => Math.max(minPx(k) / fpx, (k === "tuck" ? 0.25 : mobile ? 0.45 : 0.4) * cap) * (this.placeMode === k ? 0.85 : 1);
    const pick: [FreeRect | null, Mode][] = [
      [this.free, "free"],
      [this.behind, "behind"],
      [this.behind, "tuck"],
    ];
    let placed = false;
    if (this.freeOk) {
      for (const [fr, mode] of pick) {
        if (!fr || fr.fit < need(mode)) continue;
        this.placeMode = mode;
        ts = Math.min(cap, fr.fit);
        cx = (fr.cx - this.W / 2) / ppu;
        cy = -(fr.cy - this.H / 2) / ppu;
        placed = true;
        break;
      }
    }
    if (!placed) {
      // no clean gap: smaller, pushed to the data-side edge, faded hard (see updateOpacity)
      this.placeMode = "fallback";
      ts = cap * (mobile ? 0.8 : 0.72);
      const half = foot * ts;
      cx = mobile || this.side === "center" ? 0 : (this.side === "right" ? 1 : -1) * Math.max(0, halfW - half - 0.3);
      cy = mobile ? 0 : -halfH * 0.08;
    }
    if (this.host.dataset.place !== this.placeMode) this.host.dataset.place = this.placeMode;
    const r = instant ? 1e9 : 1;
    const step = dt || 1;
    this.ax = damp(this.ax, cx, 2.4 * r, step);
    this.ay = damp(this.ay, cy, 2.4 * r, step);
    this.asc = damp(this.asc, ts, 2.4 * r, step);
    this.dim = damp(this.dim, this.secDim, 3 * r, step);
    this.anchor.position.set(this.ax, this.ay, 0);
    this.anchor.scale.setScalar(this.asc);
    const px = this.hasPointer ? this.mx : 0;
    const py = this.hasPointer ? this.my : 0;
    this.camera.position.set(px * 0.25, py * 0.18, CAM_Z);
    this.camera.lookAt(this.ax * 0.03, this.ay * 0.03, 0);
    this.updateOpacity(false);
  }

  private updateOpacity(force: boolean) {
    if (!this.ready) return;
    const mob = this.W < 760;
    const raw = this.placeMode === "free" ? Math.max(0.85, this.dim) : this.placeMode === "behind" ? Math.max(0.6, this.dim) : this.placeMode === "tuck" ? Math.max(0.3, this.dim) * (mob ? 0.8 : 1) : (0.1 + 0.62 * this.dim) * (mob ? 0.62 : 1);
    const o = Math.round(clamp(raw, 0.08, 1) * 100) / 100;
    if (force || Math.abs(o - this.opacityShown) > 0.005) {
      this.opacityShown = o;
      this.renderer.domElement.style.opacity = String(o);
    }
  }

  /** find the largest empty disc of the viewport for the globe */
  private scan() {
    this.scanDirty = false;
    this.lastScan = this.t;
    try {
      const vw = this.W;
      const vh = this.H;
      const halfH = CAM_Z * Math.tan((FOV * Math.PI) / 360);
      const ppu = vh / (2 * halfH);
      // a little extra for perspective and the mouse tilt
      const rad = FOOT * ppu * 1.06;
      const mobile = vw < 760;
      const halfW = halfH * (vw / vh);
      const cap = Math.min((halfW * 2 * (mobile ? 0.98 : this.side === "center" ? 0.6 : 0.46)) / (2 * FOOT), (halfH * 2 * (mobile ? 0.62 : 0.84)) / (2 * FOOT), 1.45) * this.secScale;
      const { text, panels } = collectBoxes(this.sections, vw, vh);
      let top = 0;
      for (const b of panels) if (b.top <= 4 && b.height < 140 && b.width > vw * 0.5) top = Math.max(top, b.bottom + 8);
      const prev = this.free ? { x: this.free.cx, y: this.free.cy } : null;
      // 1) a clean gap: no text, no panels
      this.free = findFreeDisc(text.concat(panels), vw, vh, rad, this.side, this.placeMode === "free" ? prev : null, top, [], cap);
      // 2) otherwise a spot clear of text only: the globe may tuck behind opaque panels
      const prevB = this.behind ? { x: this.behind.cx, y: this.behind.cy } : null;
      this.behind = findFreeDisc(text, vw, vh, rad, this.side, this.placeMode !== "free" ? prevB : null, top, panels, cap);
      this.freeOk = true;
    } catch {
      this.freeOk = false;
    }
  }
}
