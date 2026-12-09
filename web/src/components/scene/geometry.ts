import * as THREE from "three";

/** Canvas → DataTexture from CPU pixels (rows flipped so v = 1 is the canvas top). Uploading a
 *  canvas element directly fails on some GPU / SwiftShader paths ("not a shared image"), and an
 *  accelerated 2D canvas may not even read back, so every canvas here is CPU-backed
 *  (willReadFrequently) and goes up as plain bytes. `red` keeps one channel (R8). */
export function pixelTexture(cv: HTMLCanvasElement, red = false): THREE.DataTexture {
  const w = cv.width;
  const h = cv.height;
  const ch = red ? 1 : 4;
  const out = new Uint8Array(w * h * ch);
  const t = new THREE.DataTexture(out, w, h, red ? THREE.RedFormat : THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  refreshPixelTexture(t, cv, red);
  return t;
}

/** re-read a CPU-backed canvas into an existing pixelTexture() (same size) */
export function refreshPixelTexture(t: THREE.DataTexture, cv: HTMLCanvasElement, red = false) {
  const w = cv.width;
  const h = cv.height;
  const g = cv.getContext("2d", { willReadFrequently: true })!;
  const src = g.getImageData(0, 0, w, h).data;
  const ch = red ? 1 : 4;
  const out = t.image.data as Uint8Array;
  for (let y = 0; y < h; y++) {
    const so = (h - 1 - y) * w * 4;
    const oo = y * w * ch;
    if (red) for (let x = 0; x < w; x++) out[oo + x] = src[so + x * 4];
    else out.set(src.subarray(so, so + w * 4), oo);
  }
  t.needsUpdate = true;
}

/** unit quad (-0.5..0.5) as the base of an instanced geometry */
export function instancedQuad(count: number): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = count;
  return g;
}

/** flat annulus in the xy plane (for the 24 h dial); uv.x = angle in turns (0 at top, clockwise), uv.y = radius */
export function annulusGeometry(r0: number, r1: number, seg = 384): THREE.BufferGeometry {
  const pos = new Float32Array((seg + 1) * 2 * 3);
  const uv = new Float32Array((seg + 1) * 2 * 2);
  const idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const a = Math.PI / 2 - t * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    for (let k = 0; k < 2; k++) {
      const r = k ? r1 : r0;
      const o = i * 2 + k;
      pos[o * 3] = c * r;
      pos[o * 3 + 1] = s * r;
      pos[o * 3 + 2] = 0;
      uv[o * 2] = t;
      uv[o * 2 + 1] = r;
    }
    if (i < seg) {
      const a0 = i * 2;
      idx.push(a0, a0 + 1, a0 + 3, a0, a0 + 3, a0 + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

interface V3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Great-circle arcs lifted off the sphere, as thin tubes merged into one geometry.
 * Attributes: aT (0..1 along the arc), aArc (arc index), color (endpoint colours blended).
 */
export function arcsGeometry(pairs: { a: V3; b: V3; ca: THREE.Color; cb: THREE.Color }[], radius = 0.0055, seg = 120, radial = 6): THREE.BufferGeometry {
  const P: number[] = [];
  const N: number[] = [];
  const T: number[] = [];
  const A: number[] = [];
  const C: number[] = [];
  const I: number[] = [];
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const p = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const bin = new THREE.Vector3();
  const col = new THREE.Color();
  const point = (t: number, omega: number, lift: number, out: THREE.Vector3) => {
    const s = Math.sin(omega);
    const k0 = Math.sin((1 - t) * omega) / s;
    const k1 = Math.sin(t * omega) / s;
    out.copy(va).multiplyScalar(k0).addScaledVector(vb, k1).normalize();
    return out.multiplyScalar(1.004 + lift * Math.sin(Math.PI * t));
  };
  pairs.forEach((pr, arcIdx) => {
    va.set(pr.a.x, pr.a.y, pr.a.z).normalize();
    vb.set(pr.b.x, pr.b.y, pr.b.z).normalize();
    const omega = Math.acos(THREE.MathUtils.clamp(va.dot(vb), -1, 1));
    const lift = 0.07 + 0.3 * (omega / Math.PI);
    const base = P.length / 3;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      point(t, omega, lift, p);
      point(Math.min(1, t + 1e-3), omega, lift, p2);
      if (i === seg) {
        point(t - 1e-3, omega, lift, p2);
        tan.subVectors(p, p2).normalize();
      } else tan.subVectors(p2, p).normalize();
      nrm.copy(p).normalize();
      bin.crossVectors(tan, nrm).normalize();
      nrm.crossVectors(bin, tan).normalize();
      col.copy(pr.ca).lerp(pr.cb, t);
      for (let j = 0; j < radial; j++) {
        const ang = (j / radial) * Math.PI * 2;
        const cx = Math.cos(ang);
        const cy = Math.sin(ang);
        const nx = nrm.x * cx + bin.x * cy;
        const ny = nrm.y * cx + bin.y * cy;
        const nz = nrm.z * cx + bin.z * cy;
        P.push(p.x + nx * radius, p.y + ny * radius, p.z + nz * radius);
        N.push(nx, ny, nz);
        T.push(t);
        A.push(arcIdx);
        C.push(col.r, col.g, col.b);
      }
      if (i < seg) {
        const r0 = base + i * radial;
        const r1 = r0 + radial;
        for (let j = 0; j < radial; j++) {
          const j1 = (j + 1) % radial;
          I.push(r0 + j, r1 + j, r1 + j1, r0 + j, r1 + j1, r0 + j1);
        }
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(N), 3));
  g.setAttribute("aT", new THREE.BufferAttribute(new Float32Array(T), 1));
  g.setAttribute("aArc", new THREE.BufferAttribute(new Float32Array(A), 1));
  g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(C), 3));
  g.setIndex(I);
  return g;
}

/** premultiplied-alpha blending: shaders output (rgb·a, a); lets glows add light on dark skies
 *  (alpha below colour) and still tint light skies */
export function premultiplied(m: THREE.ShaderMaterial) {
  m.transparent = true;
  m.blending = THREE.CustomBlending;
  m.blendEquation = THREE.AddEquation;
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = THREE.OneFactor;
  m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  m.depthWrite = false;
  return m;
}
