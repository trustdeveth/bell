"use client";

/** Toast notifications for the terminal: order events, alerts, connection changes. */

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

export type Toast = { id: number; tone: "ok" | "bad" | "warn" | "info"; title: string; body?: string; ttl?: number };
type Ctx = { push: (t: Omit<Toast, "id">) => void };
const ToastCtx = createContext<Ctx | null>(null);
let seq = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const close = (id: number) => setList((l) => l.filter((t) => t.id !== id));
  const push = useCallback((t: Omit<Toast, "id">) => {
    const id = ++seq;
    setList((l) => [...l.slice(-3), { ...t, id }]);
    setTimeout(() => close(id), t.ttl ?? 4500);
  }, []);
  return (
    <ToastCtx.Provider value={{ push }}>
      {children}
      <div className="tt-stack" aria-live="polite">
        {list.map((t) => (
          <div key={t.id} className={`tt is-${t.tone}`} role={t.tone === "bad" ? "alert" : "status"}>
            <i aria-hidden="true" />
            <div><b>{t.title}</b>{t.body && <p>{t.body}</p>}</div>
            <button onClick={() => close(t.id)} aria-label="Dismiss">×</button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  const v = useContext(ToastCtx);
  if (!v) throw new Error("useToast outside ToastProvider");
  return v.push;
}
