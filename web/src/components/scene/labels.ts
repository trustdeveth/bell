/* Label atlas for the globe (one CPU-backed canvas, uploaded with pixelTexture):
   three city pills (name, local time, session lamp), the dial's clock line and its hour numerals.
   Pills are drawn in full colour; the dial text is white and tinted to the sky's ink in the shader. */

export const ATLAS_W = 1024;
export const ATLAS_H = 256;

/** atlas rects in px: x, y, w, h */
export const PILL_W = 400;
export const PILL_H = 56;
export const PILL_RECT = [
  [0, 0, PILL_W, PILL_H],
  [512, 0, PILL_W, PILL_H],
  [0, 64, PILL_W, PILL_H],
] as const;
export const CLOCK_RECT = [512, 64, 512, 56] as const;
export const HOURS = ["00", "06", "12", "18"];
export const HOUR_RECT = HOURS.map((_, i) => [i * 96, 128, 96, 56] as const);

/** Red Hat Mono from next/font (`--f-mono`), with system fallbacks */
export function monoFamily(): string {
  let fam = "";
  try {
    fam = getComputedStyle(document.documentElement).getPropertyValue("--f-mono").trim();
  } catch {
    /* ignore */
  }
  return `${fam ? fam + ", " : ""}"Red Hat Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace`;
}

/** resolves when the mono face is ready, or after `ms` (fallback glyphs are fine) */
export function waitForFont(family: string, ms = 1400): Promise<void> {
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (!fonts) return Promise.resolve();
  const load = Promise.all([fonts.load(`600 40px ${family}`, "TOKYO 0123"), fonts.ready]).then(() => undefined, () => undefined);
  return Promise.race([load, new Promise<void>((r) => setTimeout(r, ms))]);
}

export interface PillInfo {
  name: string;
  hhmm: string;
  open: boolean;
  color: string;
}

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y);
  g.arcTo(x + w, y, x + w, y + r, r);
  g.lineTo(x + w, y + h - r);
  g.arcTo(x + w, y + h, x + w - r, y + h, r);
  g.lineTo(x + r, y + h);
  g.arcTo(x, y + h, x, y + h - r, r);
  g.lineTo(x, y + r);
  g.arcTo(x, y, x + r, y, r);
  g.closePath();
}

export function drawAtlas(cv: HTMLCanvasElement, fam: string, pills: PillInfo[], clock: string) {
  if (cv.width !== ATLAS_W) cv.width = ATLAS_W;
  if (cv.height !== ATLAS_H) cv.height = ATLAS_H;
  const g = cv.getContext("2d", { willReadFrequently: true })!;
  g.clearRect(0, 0, ATLAS_W, ATLAS_H);
  g.textBaseline = "middle";

  pills.forEach((p, i) => {
    const [x, y, w, h] = PILL_RECT[i];
    const cy = y + h / 2;
    // solid night-ink pill with a hairline: reads over the ocean and over any sky
    rr(g, x + 2, y + 2, w - 4, h - 4, (h - 4) / 2);
    g.fillStyle = "rgba(8,12,27,0.9)";
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = "rgba(233,238,252,0.18)";
    g.stroke();
    // city colour chip
    g.fillStyle = p.color;
    g.beginPath();
    g.arc(x + 30, cy, 8, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#e9eefc";
    g.font = `700 25px ${fam}`;
    g.textAlign = "left";
    g.fillText(p.name.toUpperCase(), x + 50, cy + 1);
    const nameW = g.measureText(p.name.toUpperCase()).width;
    g.font = `500 25px ${fam}`;
    g.fillStyle = "rgba(233,238,252,0.72)";
    g.fillText(p.hhmm, x + 50 + nameW + 16, cy + 1);
    // session lamp + word, right-aligned
    const word = p.open ? "OPEN" : "CLOSED";
    g.font = `700 21px ${fam}`;
    g.textAlign = "right";
    g.fillStyle = p.open ? "#3ddc97" : "#8b97b8";
    g.fillText(word, x + w - 22, cy + 1);
    const ww = g.measureText(word).width;
    g.beginPath();
    g.arc(x + w - 22 - ww - 14, cy, 5, 0, Math.PI * 2);
    g.fill();
  });

  // dial clock line (white, tinted in the shader)
  {
    const [x, y, w, h] = CLOCK_RECT;
    g.fillStyle = "#fff";
    g.textAlign = "center";
    g.font = `600 30px ${fam}`;
    g.fillText(clock, x + w / 2, y + h / 2 + 1);
  }
  HOURS.forEach((s, i) => {
    const [x, y, w, h] = HOUR_RECT[i];
    g.fillStyle = "#fff";
    g.textAlign = "center";
    g.font = `600 34px ${fam}`;
    g.fillText(s, x + w / 2, y + h / 2 + 1);
  });
}
