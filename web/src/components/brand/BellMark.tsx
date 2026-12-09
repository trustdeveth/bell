import { useId } from "react";

/**
 * BELL mark: a bold bell inside a ring of 24 hour ticks (the market day that never ends), whose clapper is a
 * half sun rising from the bell's lip. Sun gold on light and on dark (a warm gold-to-amber body keeps it legible
 * on white). `mono`: single colour (currentColor).
 */
export const BELL_PATH =
  "M32 15.2c-7.4 0-12.2 5.6-12.2 13.1v6.6l-3.4 4.5h31.2l-3.4-4.5v-6.6c0-7.5-4.8-13.1-12.2-13.1Z";
export const BELL_KNOB = { cx: 32, cy: 12.4, r: 2.7 };
export const BELL_LIP = { x: 14.2, y: 39.6, width: 35.6, height: 4, rx: 2 };
/** half sun under the lip: flat edge = the horizon */
export const BELL_SUN = "M25.4 52.4a6.6 6.6 0 0 1 13.2 0Z";

/** legacy export (v1 clapper) kept so older imports compile; new art should render <BellMark/> or BELL_SUN */
export const CLAPPER = { cx: 32, cy: 48.6, r: 4 };

function ticks() {
  const out: { x1: number; y1: number; x2: number; y2: number; major: boolean }[] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 - Math.PI / 2;
    const major = i % 6 === 0;
    const r0 = major ? 26.2 : 27.8, r1 = 30.6;
    out.push({ x1: 32 + r0 * Math.cos(a), y1: 32 + r0 * Math.sin(a), x2: 32 + r1 * Math.cos(a), y2: 32 + r1 * Math.sin(a), major });
  }
  return out;
}
const TICKS = ticks();

export default function BellMark({ size = 32, mono = false, className = "" }: { size?: number; mono?: boolean; className?: string }) {
  const id = useId().replace(/:/g, "");
  const fill = mono ? "currentColor" : `url(#bg-${id})`;
  const tick = mono ? "currentColor" : `url(#bt-${id})`;
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="BELL">
      {!mono && (
        <defs>
          <linearGradient id={`bg-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffc94f" />
            <stop offset=".55" stopColor="#ffb21a" />
            <stop offset="1" stopColor="#f28c0f" />
          </linearGradient>
          <linearGradient id={`bt-${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffc23d" />
            <stop offset="1" stopColor="#f2920f" />
          </linearGradient>
        </defs>
      )}
      <g stroke={tick} strokeLinecap="round">
        {TICKS.map((t, i) => (
          <line key={i} x1={t.x1.toFixed(2)} y1={t.y1.toFixed(2)} x2={t.x2.toFixed(2)} y2={t.y2.toFixed(2)} strokeWidth={t.major ? 3 : 1.7} />
        ))}
      </g>
      <g fill={fill}>
        <circle {...BELL_KNOB} />
        <path d={BELL_PATH} />
        <rect {...BELL_LIP} />
        <path d={BELL_SUN} />
      </g>
    </svg>
  );
}
