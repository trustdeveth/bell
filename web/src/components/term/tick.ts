"use client";

/** Price-change flash: returns a class that restarts its animation on every change ("tk-up"/"tk-dn", alternating a/b). */

import { useEffect, useRef, useState } from "react";

export function useTick(v: number | null | undefined, on = true) {
  const prev = useRef<number | null | undefined>(v);
  const [cls, setCls] = useState("");
  const flip = useRef(false);
  useEffect(() => {
    const p = prev.current;
    prev.current = v;
    if (!on || v == null || p == null || v === p) return;
    flip.current = !flip.current;
    setCls(`${v > p ? "tk-up" : "tk-dn"} ${flip.current ? "tk-a" : "tk-b"}`);
  }, [v, on]);
  return cls;
}

/** Last direction of change, kept until the next change (for ▲/▼ arrows and text colour). */
export function useDir(v: number | null | undefined) {
  const prev = useRef<number | null | undefined>(v);
  const [dir, setDir] = useState<"up" | "dn" | null>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = v;
    if (v == null || p == null || v === p) return;
    setDir(v > p ? "up" : "dn");
  }, [v]);
  return dir;
}
