"use client";

import { useEffect, useRef, useState } from "react";
import { PhaseIcon } from "./SkyIcons";
import { PHASE_LABEL } from "./cityTime";
import { useSky, type SkyMode } from "./SkyProvider";

/** Sun/moon button in the top bar: Auto (New York's real sun) / Day / Night. */
export default function SkyToggle() {
  const { sky, phase, mode, setMode } = useSky();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", off);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", key); };
  }, [open]);

  const opts: { m: SkyMode; t: string; s: string }[] = [
    { m: "auto", t: "Auto", s: `Follows New York's sun · ${PHASE_LABEL[phase].toLowerCase()} now` },
    { m: "day", t: "Day", s: "Light theme" },
    { m: "night", t: "Night", s: "Dark theme" },
  ];

  return (
    <div className="sk-tg" ref={box}>
      <button type="button" className={`sk-tg-b${mode === "auto" ? " is-auto" : ""}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        title={mode === "auto" ? `Theme follows New York's sun (${PHASE_LABEL[phase]})` : `Theme: ${mode}`} aria-label="Theme">
        <PhaseIcon phase={sky === "night" ? "night" : mode === "auto" ? phase : "noon"} size={18} />
        <span className="sk-tg-l">{mode === "auto" ? "Auto" : mode === "day" ? "Day" : "Night"}</span>
      </button>
      {open && (
        <div className="sk-tg-m" role="menu">
          {opts.map((o) => (
            <button key={o.m} type="button" role="menuitemradio" aria-checked={mode === o.m} className={mode === o.m ? "on" : ""} onClick={() => { setMode(o.m); setOpen(false); }}>
              <PhaseIcon phase={o.m === "auto" ? "auto" : o.m === "day" ? "noon" : "night"} size={18} />
              <span><b>{o.t}</b><small>{o.s}</small></span>
              <i aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
