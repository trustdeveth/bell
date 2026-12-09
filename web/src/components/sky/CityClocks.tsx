"use client";

// City triplet: live Tokyo / London / New York clocks with the real sun phase, the exchange session (OPEN / CLOSED) and a
// countdown to the next open or close. Reusable: app sidebar ("stack"), session clock page and landing ("row").
// Styles: kit.css (cc-*).

import { CITIES, cityClock } from "@/lib/sky";
import { CITY_COLOR, PHASE_LABEL, cd, cityNextChange, cityPhase, isCityOpen } from "./cityTime";
import { PhaseIcon, useTick } from "./SkyIcons";

export default function CityClocks({ layout = "stack", className = "", seconds = false }: { layout?: "stack" | "row"; className?: string; seconds?: boolean }) {
  const now = useTick(1000);
  return (
    <div className={`cc is-${layout} ${className}`}>
      {CITIES.map((c) => {
        const clk = now != null ? cityClock(new Date(now), c.tz) : null;
        const ph = now != null ? cityPhase(c, now) : null;
        const open = now != null && isCityOpen(c, now);
        const nx = now != null ? cityNextChange(c, now) : null;
        const ss = now != null ? String(new Date(now).getUTCSeconds()).padStart(2, "0") : "--";
        return (
          <div key={c.id} className={`cc-c${open ? " is-open" : ""}`} style={{ ["--cc" as string]: CITY_COLOR[c.id] }}>
            <div className="cc-h">
              <span className="cc-n"><i aria-hidden="true" />{c.name}</span>
              <span className={`cc-st${open ? " is-open" : ""}`}><i className="lamp" aria-hidden="true" />{now == null ? "—" : open ? "Open" : "Closed"}</span>
            </div>
            <div className="cc-t num">
              {clk ? clk.hhmm : "--:--"}
              {seconds && <small>:{ss}</small>}
              <span className="cc-wd">{clk?.weekday ?? ""}</span>
            </div>
            <div className="cc-f">
              <span className="cc-ph">{ph && <PhaseIcon phase={ph} size={14} />}{ph ? PHASE_LABEL[ph] : " "}</span>
              <span className="cc-cd num">{nx ? `${nx.open ? "closes" : "opens"} ${cd(nx.at - (now ?? 0), false)}` : ""}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
