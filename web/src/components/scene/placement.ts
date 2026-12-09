/* Free-space placement for the globe.
   The globe must sit in empty space and never over body text. Every few hundred ms (only when the
   page has scrolled or resized) the visible sections are scanned for content boxes: elements with
   their own text, media, form controls and painted panels. They are rasterised into a coarse
   occupancy grid of the viewport; an exact Euclidean distance transform of that grid gives, for
   every cell, the radius of the largest empty disc centred there. The globe is round, so a disc
   (not a rectangle) is the right test: text may sit in the corners around it. The best disc wins,
   biased toward the section's data-side, with hysteresis. */

export interface FreeRect {
  /** centre and size in CSS px (viewport coordinates) */
  cx: number;
  cy: number;
  w: number;
  h: number;
  /** scale that fits (footprint radius at scale 1 → disc radius) */
  fit: number;
}

const CELL = 20;
const MARGIN = 18; // clear space kept around every content box (px)
const MEDIA = new Set(["IMG", "SVG", "VIDEO", "CANVAS", "PICTURE", "INPUT", "BUTTON", "SELECT", "TEXTAREA", "TABLE", "IFRAME"]);

/* bit flags: 1 own text, 2 media / control, 4 painted panel, 8 skip subtree */
const kindCache = new WeakMap<Element, number>();

function ownText(el: Element): boolean {
  for (let n = el.firstChild; n; n = n.nextSibling) {
    if (n.nodeType === 3 && n.nodeValue && n.nodeValue.trim()) return true;
  }
  return false;
}

/** style-based kind, cached per element (text, media and paint rarely change) */
function classify(el: Element): number {
  const cached = kindCache.get(el);
  if (cached !== undefined) return cached;
  let k = 0;
  const tag = el.tagName.toUpperCase();
  if (el.classList.contains("ld-scene") || el.classList.contains("bell-scene")) k = 8;
  else {
    if (MEDIA.has(tag)) k |= 2;
    if (ownText(el)) k |= 1;
    const cs = getComputedStyle(el);
    const bg = cs.backgroundColor;
    const clear = (c: string) => !c || c === "transparent" || /rgba\([^)]*,\s*0\)$/.test(c);
    const ruled = (w: string, c: string) => parseFloat(w) > 0 && !clear(c);
    const painted =
      !clear(bg) ||
      cs.backgroundImage !== "none" ||
      ruled(cs.borderTopWidth, cs.borderTopColor) ||
      ruled(cs.borderBottomWidth, cs.borderBottomColor) ||
      ruled(cs.borderLeftWidth, cs.borderLeftColor);
    if (painted) k |= 4;
  }
  kindCache.set(el, k);
  return k;
}

const range = typeof document !== "undefined" ? document.createRange() : null;

/** tight bounds of an element's own text nodes */
function textBounds(el: Element): DOMRect | null {
  if (!range) return el.getBoundingClientRect();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let n = el.firstChild; n; n = n.nextSibling) {
    if (n.nodeType !== 3 || !n.nodeValue || !n.nodeValue.trim()) continue;
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    x0 = Math.min(x0, r.left);
    y0 = Math.min(y0, r.top);
    x1 = Math.max(x1, r.right);
    y1 = Math.max(y1, r.bottom);
  }
  return x1 > x0 ? new DOMRect(x0, y0, x1 - x0, y1 - y0) : null;
}

/** content boxes (px) of everything currently on screen inside [data-scene] sections, plus fixed bars */
export function collectBoxes(sections: HTMLElement[], vw: number, vh: number): { text: DOMRect[]; panels: DOMRect[] } {
  const out: DOMRect[] = [];
  const panels: DOMRect[] = [];
  const visit = (el: Element, depth: number) => {
    if (depth > 20) return;
    const k = classify(el);
    if (k & 8) return;
    const r = el.getBoundingClientRect();
    if (r.height > 0 && (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw)) return;
    if (r.width > 1 && r.height > 1) {
      if (k & 2) {
        out.push(r);
        return;
      }
      // painted panels as wide as the page are section backgrounds, not content
      if (k & 4 && r.width < vw * 0.94) {
        // thin rules and hairlines do not hide anything: treat them like text
        (r.height < 14 || r.width < 14 ? out : panels).push(r);
        if (k & 1) {
          const t = textBounds(el);
          if (t) out.push(t);
        }
      } else if (k & 1) {
        const t = textBounds(el);
        if (t) out.push(t);
      }
    }
    for (let c = el.firstElementChild; c; c = c.nextElementSibling) visit(c, depth + 1);
  };
  for (const s of sections) {
    const r = s.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh) continue;
    for (let c = s.firstElementChild; c; c = c.nextElementSibling) visit(c, 0);
  }
  // fixed / sticky bars (site nav)
  document.querySelectorAll("body > *, body > * > nav, body > * > header, nav, header").forEach((n) => {
    if (n.closest("[data-scene]")) return;
    const p = getComputedStyle(n).position;
    if (p !== "fixed" && p !== "sticky") return;
    const r = n.getBoundingClientRect();
    if (r.bottom > 0 && r.top < vh && r.width > 1 && r.height < vh * 0.5) out.push(r);
  });
  return { text: out, panels };
}

/** 1-D squared Euclidean distance transform (Felzenszwalb & Huttenlocher) of f into d */
function edt1(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    d[q] = dq * dq + f[v[k]];
  }
}

/**
 * Largest empty disc for a round footprint of `rad` px (at scale 1).
 * side biases the choice: "right" prefers discs right of centre, etc.
 * prev (px centre) adds hysteresis so the globe does not hop between near-equal gaps.
 * hide: panels that would cover the globe (it is drawn under them); discs mostly hidden lose.
 * maxFit: the globe never grows past this scale, so bigger discs score the same and data-side decides.
 */
export function findFreeDisc(boxes: DOMRect[], vw: number, vh: number, rad: number, side: "left" | "right" | "center", prev: { x: number; y: number } | null, top = 0, hide: DOMRect[] = [], maxFit = Infinity): FreeRect | null {
  const cols = Math.max(1, Math.ceil(vw / CELL));
  const rows = Math.max(1, Math.ceil(vh / CELL));
  const occ = new Uint8Array(cols * rows);
  for (const b of boxes) {
    const x0 = Math.max(0, Math.floor((b.left - MARGIN) / CELL));
    const x1 = Math.min(cols - 1, Math.floor((b.right + MARGIN) / CELL));
    const y0 = Math.max(0, Math.floor((b.top - MARGIN) / CELL));
    const y1 = Math.min(rows - 1, Math.floor((b.bottom + MARGIN) / CELL));
    for (let y = y0; y <= y1; y++) if (x1 >= x0) occ.fill(1, y * cols + x0, y * cols + x1 + 1);
  }
  // integral image of cells covered by `hide` panels
  const I = new Int32Array((cols + 1) * (rows + 1));
  if (hide.length) {
    const hc = new Uint8Array(cols * rows);
    for (const b of hide) {
      const x0 = Math.max(0, Math.floor(b.left / CELL));
      const x1 = Math.min(cols - 1, Math.floor(b.right / CELL));
      const y0 = Math.max(0, Math.floor(b.top / CELL));
      const y1 = Math.min(rows - 1, Math.floor(b.bottom / CELL));
      for (let y = y0; y <= y1; y++) if (x1 >= x0) hc.fill(1, y * cols + x0, y * cols + x1 + 1);
    }
    for (let y = 0; y < rows; y++) {
      let run = 0;
      for (let x = 0; x < cols; x++) {
        run += hc[y * cols + x];
        I[(y + 1) * (cols + 1) + x + 1] = I[y * (cols + 1) + x + 1] + run;
      }
    }
  }
  const hidden = (x0: number, y0: number, x1: number, y1: number) =>
    I[y1 * (cols + 1) + x1] - I[y0 * (cols + 1) + x1] - I[y1 * (cols + 1) + x0] + I[y0 * (cols + 1) + x0];
  // the frame outside the viewport and the top bar count as occupied
  const edge = 16 / CELL;
  const topEdge = Math.max(16, top) / CELL;
  // squared distance (cells) to the nearest occupied cell, columns then rows
  const n = Math.max(cols, rows);
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const D = new Float64Array(cols * rows);
  const BIG = 1e9;
  for (let x = 0; x < cols; x++) {
    for (let y = 0; y < rows; y++) f[y] = occ[y * cols + x] ? 0 : BIG;
    edt1(f, rows, d, v, z);
    for (let y = 0; y < rows; y++) D[y * cols + x] = d[y];
  }
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) f[x] = D[y * cols + x];
    edt1(f, cols, d, v, z);
    for (let x = 0; x < cols; x++) D[y * cols + x] = d[x];
  }
  let best: FreeRect | null = null;
  let bestScore = 0;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (occ[y * cols + x]) continue;
      const cxC = x + 0.5;
      const cyC = y + 0.5;
      // radius (cells): to the nearest occupied cell's edge, and to the viewport frame
      const r = Math.min(Math.sqrt(D[y * cols + x]) - 0.5, cxC - edge, cols - cxC - edge, cyC - topEdge, rows - cyC - edge);
      if (r <= 0.5) continue;
      const rpx = r * CELL;
      const fit = rpx / rad;
      const cx = cxC * CELL;
      const cy = cyC * CELL;
      const rel = (cx - vw / 2) / (vw / 2);
      let bias = 1;
      if (side === "right") bias = 1 + 0.18 * rel;
      else if (side === "left") bias = 1 - 0.18 * rel;
      else bias = 1 - 0.1 * Math.abs(rel);
      if (prev && Math.hypot(prev.x - cx, prev.y - cy) < rpx * 0.5) bias *= 1.12;
      if (hide.length) {
        const ri = Math.max(1, Math.floor(r * 0.8));
        const x0 = Math.max(0, x - ri), x1 = Math.min(cols, x + ri + 1);
        const y0 = Math.max(0, y - ri), y1 = Math.min(rows, y + ri + 1);
        const vis = 1 - hidden(x0, y0, x1, y1) / Math.max(1, (x1 - x0) * (y1 - y0));
        if (vis < 0.3) continue;
        bias *= 0.3 + 0.7 * vis;
      }
      const score = Math.min(fit, maxFit) * bias;
      if (score > bestScore) {
        bestScore = score;
        best = { cx, cy, w: rpx * 2, h: rpx * 2, fit };
      }
    }
  }
  return best;
}
