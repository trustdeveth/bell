/* Land dots for the globe, sampled from the bundled Natural Earth 1:110m land TopoJSON
   (public domain, see lib/geo/SOURCE.txt). A minimal TopoJSON decoder (quantized, delta-encoded
   arcs) feeds an exact even-odd scanline test: for every latitude row of dots the row is crossed
   with every land edge, and the dots that fall inside the crossings are kept. Natural Earth cuts
   polygons at the antimeridian, so plain equirectangular crossings are correct. */

import land from "@/lib/geo/land-110m.json";

interface Topo {
  arcs: number[][][];
  transform?: { scale: [number, number]; translate: [number, number] };
  objects: Record<string, { type: string; geometries: { type: string; arcs: number[][] | number[][][] }[] }>;
}

/** decoded arcs as flat [lon, lat, lon, lat, …] arrays */
function decodeArcs(t: Topo): Float64Array[] {
  const sx = t.transform?.scale[0] ?? 1;
  const sy = t.transform?.scale[1] ?? 1;
  const tx = t.transform?.translate[0] ?? 0;
  const ty = t.transform?.translate[1] ?? 0;
  return t.arcs.map((arc) => {
    const out = new Float64Array(arc.length * 2);
    let x = 0;
    let y = 0;
    for (let i = 0; i < arc.length; i++) {
      if (t.transform) {
        x += arc[i][0];
        y += arc[i][1];
      } else {
        x = arc[i][0];
        y = arc[i][1];
      }
      out[i * 2] = x * sx + tx;
      out[i * 2 + 1] = y * sy + ty;
    }
    return out;
  });
}

/** all land edges as [x0, y0, x1, y1] (degrees), one entry per arc reference */
function landEdges(): Float64Array {
  const t = land as unknown as Topo;
  const arcs = decodeArcs(t);
  const used: number[] = [];
  for (const obj of Object.values(t.objects)) {
    for (const g of obj.geometries) {
      const polys = (g.type === "Polygon" ? [g.arcs] : g.arcs) as number[][][];
      for (const poly of polys) for (const ring of poly) for (const a of ring) used.push(a < 0 ? ~a : a);
    }
  }
  let n = 0;
  for (const a of used) n += arcs[a].length / 2 - 1;
  const e = new Float64Array(n * 4);
  let k = 0;
  for (const a of used) {
    const p = arcs[a];
    for (let i = 0; i + 3 < p.length; i += 2) {
      e[k++] = p[i];
      e[k++] = p[i + 1];
      e[k++] = p[i + 2];
      e[k++] = p[i + 3];
    }
  }
  return e;
}

export interface LandDots {
  /** per dot: unit-sphere x, y, z and a stable random 0..1 (vec4) */
  data: Float32Array;
  count: number;
}

const RAD = Math.PI / 180;

/** Earth-fixed unit vector for lat/lon (degrees): lon 0 faces +z, north is +y, east is +x. */
export function llToVec(lat: number, lon: number, out: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 }) {
  const a = lat * RAD;
  const b = lon * RAD;
  out.x = Math.cos(a) * Math.sin(b);
  out.y = Math.sin(a);
  out.z = Math.cos(a) * Math.cos(b);
  return out;
}

/**
 * Latitude rows of evenly spaced dots (spacing `step` degrees along both axes, so the grid stays
 * square on the sphere), odd rows staggered by half a step, kept where they are on land.
 */
export function sampleLand(step: number): LandDots {
  const edges = landEdges();
  const ne = edges.length / 4;
  const xs: number[] = [];
  const out: number[] = [];
  let seed = 1234567;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const v = { x: 0, y: 0, z: 0 };
  let row = 0;
  for (let lat = -84 + step / 2; lat < 84; lat += step, row++) {
    xs.length = 0;
    for (let i = 0; i < ne; i++) {
      const o = i * 4;
      const y0 = edges[o + 1];
      const y1 = edges[o + 3];
      if (y0 > lat !== y1 > lat) {
        const x0 = edges[o];
        const x1 = edges[o + 2];
        xs.push(x0 + ((lat - y0) / (y1 - y0)) * (x1 - x0));
      }
    }
    if (xs.length < 2) continue;
    xs.sort((a, b) => a - b);
    const n = Math.max(1, Math.round((360 * Math.cos(lat * RAD)) / step));
    const dl = 360 / n;
    const off = row & 1 ? 0.75 : 0.25;
    let s = 0;
    for (let j = 0; j < n; j++) {
      const lon = -180 + (j + off) * dl;
      while (s < xs.length && xs[s] <= lon) s++;
      if (s & 1) {
        llToVec(lat, lon, v);
        out.push(v.x, v.y, v.z, rnd());
      }
    }
  }
  return { data: new Float32Array(out), count: out.length / 4 };
}
