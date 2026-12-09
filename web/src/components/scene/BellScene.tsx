"use client";

import { useEffect, useRef } from "react";
import { BellEngine } from "./engine";

/**
 * <BellScene /> — "The Globe" (SOLAR, see bell/DESIGN.md).
 * A fixed, full-viewport, TRANSPARENT WebGL2 canvas (pointer-events none) over the page's sky
 * gradients: a stylised Earth lit by the real sun.
 *   - Earth: a smooth deep-ocean sphere with a hairline 15° graticule; land as ~15k instanced dots
 *     sampled from Natural Earth 110m (land.ts, exact scanline test on the TopoJSON arcs).
 *   - Real day/night terminator from sunPosition(): lit hemisphere, a warm twilight band, a thin
 *     warm atmospheric rim on the day side, warm city-light speckles on night-side land.
 *   - The sun: a soft disc placed where the light comes from (projected behind the globe).
 *   - Tokyo / London / New York markers (#ff6b6b / #4f7cff / #ffb21a) with session rings that
 *     pulse while the session is open and dim when closed, a light beam, and a pill with the city's
 *     local time and OPEN / CLOSED. Glowing great-circle arcs join cities whose sessions overlap.
 *   - A 24 h dial around the globe (UTC, 00 at the top, clockwise): 24 hour ticks, each city's
 *     session window on its own coloured track, the always-lit 24/7 perp band, a "now" needle and
 *     the clock line "UTC hh:mm · PERPS 24/7".
 *
 * DOM driving — the `[data-scene]` element nearest the viewport centre sets:
 *   data-scene = now | tokyo | london | newyork | weekend | tokens | token
 *     now      real current time; faces the day side (subsolar point left of centre, so the
 *              terminator crosses the disc); sessions from the real calendar
 *     tokyo    faces Tokyo, sun time eases to 10:00 Tokyo (session open)
 *     london   faces London, 10:15 London (session open)
 *     newyork  faces New York, 10:40 New York (open, overlapping London: the arc lights)
 *              (city states judge sessions by the city clock, as on a weekday)
 *     weekend  the night side (anti-solar), every exchange dark; only the perp band stays lit
 *     tokens   slow continuous rotation, all three arcs emphasised
 *     token    the globe small, the sun large behind it (a corona around the night disc)
 *     (v1 names still map: board→now, gap→weekend, clock→newyork, basket→tokens, bell→token)
 *   The globe turns the short way to each target; the displayed sun time eases the short way
 *   round the clock (the terminator, dial needle, clocks and sessions all follow it).
 *   data-side  = left | right | center   preferred side; the globe goes to the largest empty
 *                disc of the viewport (placement.ts scans visible text, media and panels a few
 *                times a second while scrolling), so it never sits over body text. Tiers: free
 *                gap (shown ≥ 0.85) → text-free spot partly behind opaque panels → the same at a
 *                smaller minimum size (faded) → small, faded, at the data-side edge. The host's
 *                data-place reports the tier.
 *   data-scale = optional number 0.3..2.5 (default 1)
 *   data-dim   = optional 0..1 (default 1); fades the canvas when there is no clean gap
 *   Light or dark sky is read from the section's computed text colour (light ink = dark sky):
 *   the dial ink, rim and glows adapt.
 *
 * Window API:
 *   window.__bellState                  current state string, removed on unmount
 *   window "bell:state" CustomEvent     detail { state }, fired on mount and on every change
 *
 * Mouse: the globe tilts and turns toward the cursor through a damped spring (gentle inertia),
 * with a little camera parallax; scroll velocity adds spin. Reduced motion: one static, settled
 * frame per state. Pauses when the tab is hidden or the canvas is offscreen. Without WebGL2
 * nothing renders, the canvas is removed and the host gets data-webgl="off". Host data-calls =
 * draw calls (9), data-dots = land dot count, data-state = state.
 */
export default function BellScene() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const engine = BellEngine.create(host);
    if (!engine) host.dataset.webgl = "off";
    return () => engine?.dispose();
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="bell-scene"
      style={{ position: "fixed", inset: 0, zIndex: 0, pointerEvents: "none", background: "transparent" }}
    />
  );
}
