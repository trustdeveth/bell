"use client";

// Precise clock digits (SOLAR). The API is the same as the old split-flap: every character is a fixed-width mono cell, and
// when `value` changes, only the cells that changed roll softly to their new character (staggered left → right), like a
// high-end digital clock. Separators ( : . , ) are drawn lighter. Shared by landing, app and docs.
// Styling: src/styles/flap.css (class prefix `fl-`).

import { useEffect, useRef, useState } from "react";

export type FlapProps = {
  value: string;
  /** fixed cell count; value is padded (left/right) or truncated */
  length?: number;
  align?: "left" | "right";
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  /** colour of the characters */
  tone?: "ink" | "up" | "down" | "signal" | "amber" | "muted";
  /** ms between staggered cells */
  stepMs?: number;
  className?: string;
  /** accessible label (defaults to value) */
  label?: string;
};

const SEP = new Set([":", ".", ",", "/", "·"]);

export default function Flap({ value, length, align = "left", size = "md", tone = "ink", stepMs = 55, className = "", label }: FlapProps) {
  const target = pad(value.toUpperCase(), length, align);
  const [st, setSt] = useState(() => ({ s: target, gen: target.split("").map(() => 0), roll: [] as boolean[], dir: [] as number[] }));
  const prev = useRef(target);
  const live = useRef(false);

  useEffect(() => {
    const from = prev.current;
    prev.current = target;
    if (!live.current) { live.current = true; if (from === target) return; }
    if (from === target) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setSt((o) => {
      const a = pad(from, target.length, align);
      const roll = target.split("").map((ch, i) => !reduce && a[i] !== ch);
      const gen = target.split("").map((_, i) => (o.gen[i] ?? 0) + (roll[i] ? 1 : 0));
      // roll up when a digit grows, down when it shrinks (non-digits roll up)
      const dir = target.split("").map((ch, i) => {
        const x = Number(a[i]), y = Number(ch);
        return Number.isFinite(x) && Number.isFinite(y) && a[i] !== " " && ch !== " " && y < x ? -1 : 1;
      });
      return { s: target, gen, roll, dir };
    });
  }, [target, align]);

  const fresh = st.s === target;
  let k = 0;
  return (
    <span className={`fl fl-${size} fl-t-${tone} ${className}`} role="text" aria-label={label ?? value} style={{ ["--fl-step" as string]: `${Math.min(stepMs, 60)}ms` }}>
      {target.split("").map((ch, i) => {
        const g = st.gen[i] ?? 0;
        const roll = fresh && !!st.roll[i];
        const order = roll ? k++ : 0;
        return (
          <span key={`${i}-${g}`} className={`fl-c${roll ? (st.dir[i] < 0 ? " is-roll is-dn" : " is-roll") : ""}${SEP.has(ch) ? " is-sep" : ""}${ch === " " ? " is-blank" : ""}`}
            style={roll ? { animationDelay: `calc(var(--fl-step) * ${order})` } : undefined} aria-hidden="true">
            {ch === " " ? " " : ch}
          </span>
        );
      })}
    </span>
  );
}

function pad(s: string, len: number | undefined, align: "left" | "right") {
  if (!len) return s;
  if (s.length >= len) return s.slice(0, len);
  return align === "right" ? s.padStart(len, " ") : s.padEnd(len, " ");
}
