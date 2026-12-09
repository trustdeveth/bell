import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Same-origin logo proxy (CSP allows img-src 'self' only).
 * Remote images are fetched once, validated (https, allowlisted host, ≤512 KB, sniffed type, SVG sanitised)
 * and cached in memory + on disk (.cache/logos). Misses fall back to a generated monogram.
 */

export type Logo = { body: Buffer; type: string };
const DIR = path.join(process.cwd(), ".cache", "logos");
const MAX = 512 * 1024;
const HOSTS = new Set(["app.hyperliquid.xyz", "cdn.dexscreener.com", "dd.dexscreener.com", "assets.geckoterminal.com", "coin-images.coingecko.com"]);
const mem: Map<string, Logo | null> = ((globalThis as unknown as { __bellLogos?: Map<string, Logo | null> }).__bellLogos ??= new Map());

function sniff(b: Buffer): string | null {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  const head = b.toString("utf8", 0, Math.min(b.length, 512)).trimStart().toLowerCase();
  if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"))) return "image/svg+xml";
  return null;
}

function safeSvg(b: Buffer): boolean {
  const s = b.toString("utf8").toLowerCase();
  return !/<script|<foreignobject|javascript:|\son[a-z]+\s*=|<iframe|<embed|<object/.test(s);
}

async function fetchImage(url: string): Promise<Logo | null> {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== "https:" || !HOSTS.has(u.hostname)) return null;
  try {
    const r = await fetch(u, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000), headers: { "user-agent": "Bell/1.0" } });
    if (!r.ok) return null;
    const body = Buffer.from(await r.arrayBuffer());
    if (!body.length || body.length > MAX) return null;
    const type = sniff(body);
    if (!type || (type === "image/svg+xml" && !safeSvg(body))) return null;
    return { body, type };
  } catch {
    return null;
  }
}

const ext = (t: string) => ({ "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/svg+xml": "svg" })[t] ?? "bin";
const fileKey = (key: string) => key.replace(/[^a-zA-Z0-9_-]/g, "_");

async function fromDisk(key: string): Promise<Logo | null> {
  for (const t of ["image/svg+xml", "image/png", "image/jpeg", "image/webp"]) {
    try { return { body: await readFile(path.join(DIR, `${fileKey(key)}.${ext(t)}`)), type: t }; } catch { /* next */ }
  }
  return null;
}

/** Resolve a logo by cache key, trying each candidate URL in order. `null` = use the monogram. */
export async function resolveLogo(key: string, candidates: () => Promise<string[]>): Promise<Logo | null> {
  if (mem.has(key)) return mem.get(key)!;
  const disk = await fromDisk(key);
  if (disk) { mem.set(key, disk); return disk; }
  for (const url of await candidates()) {
    const img = await fetchImage(url);
    if (img) {
      mem.set(key, img);
      try { await mkdir(DIR, { recursive: true }); await writeFile(path.join(DIR, `${fileKey(key)}.${ext(img.type)}`), img.body); } catch { /* read-only fs */ }
      return img;
    }
  }
  mem.set(key, null);
  setTimeout(() => mem.delete(key), 6 * 3600_000); // retry misses after 6 h
  return null;
}

/** Monogram fallback in BELL style (black flap tile, white initials). */
export function monogram(label: string): Logo {
  const txt = label.replace(/^[a-z]+:/, "").replace(/^k(?=[A-Z])/, "").replace(/[^A-Za-z0-9$]/g, "").slice(0, 3).toUpperCase() || "?";
  const fs = txt.length > 2 ? 21 : 27;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#121314"/><circle cx="32" cy="32" r="30.5" fill="none" stroke="#ffd000" stroke-opacity=".7" stroke-width="2"/><text x="32" y="${32 + fs * 0.36}" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="${fs}" fill="#f4f4f1">${txt}</text></svg>`;
  return { body: Buffer.from(svg), type: "image/svg+xml" };
}

export function logoResponse(l: Logo) {
  return new Response(new Uint8Array(l.body), {
    headers: {
      "content-type": l.type,
      "cache-control": "public, max-age=86400, stale-while-revalidate=604800",
      // a logo opened directly can never run script
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      "x-content-type-options": "nosniff",
    },
  });
}
