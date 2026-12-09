"use client";

/**
 * Tiny typed event bus between terminal panels, so they stay decoupled:
 *   Book / Chart / Trades  --pick-price / pick-size-->  Ticket
 *   Ticket                 --ticket-levels-->           Chart
 *   Shortcuts              --side / focus-size / order-type / submit-->  Ticket
 */

import { useEffect, useRef } from "react";

/** A horizontal price level drawn on the chart. `hidden` blurs its value (private view). */
export type Level = {
  px: number;
  kind: "entry" | "liq" | "tp" | "sl" | "trigger" | "order" | "position" | "alert";
  label: string;
  hidden?: boolean;
  id?: string;
};

export type BusEvents = {
  /** Use this price in the ticket (switches a market ticket to limit). */
  "pick-price": { px: number };
  /** Use this size, in coin units. */
  "pick-size": { sz: number };
  /** The ticket's preview levels for the current market (entry, liq, tp, sl, trigger). */
  "ticket-levels": { coin: string; levels: Level[] };
  "side": "long" | "short";
  "order-type": "market" | "limit" | "stop-market" | "stop-limit";
  "focus-size": null;
  "submit": null;
};

type K = keyof BusEvents;
const fns = new Map<K, Set<(v: never) => void>>();

export function emit<E extends K>(e: E, v: BusEvents[E]) {
  fns.get(e)?.forEach((f) => (f as (v: BusEvents[E]) => void)(v));
}

export function on<E extends K>(e: E, f: (v: BusEvents[E]) => void) {
  let s = fns.get(e);
  if (!s) { s = new Set(); fns.set(e, s); }
  s.add(f as (v: never) => void);
  return () => { s!.delete(f as (v: never) => void); };
}

/** Subscribe for the component's lifetime; the latest handler is always used. */
export function useOn<E extends K>(e: E, f: (v: BusEvents[E]) => void) {
  const ref = useRef(f);
  useEffect(() => { ref.current = f; });
  useEffect(() => on(e, (v) => ref.current(v)), [e]);
}
