"use client";

import { useState } from "react";

/**
 * Real Hyperliquid coin logo, served same-origin by /api/logo/coin/[coin] (Hyperliquid's own coin icons,
 * cached on disk; the route returns a monogram when no icon exists). `onError` covers network failures.
 */
export const coinLogoUrl = (coin: string) => `/api/logo/coin/${encodeURIComponent(coin)}`;

export default function TokenLogo({ coin, size = 20, className = "" }: { coin: string; size?: number; className?: string }) {
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size, borderRadius: "50%", flex: "none" as const, display: "inline-block", verticalAlign: "middle" };
  if (failed || !coin) {
    const label = (coin || "?").replace(/^[a-z]+:/, "").replace(/^k(?=[A-Z])/, "").slice(0, 1).toUpperCase();
    return (
      <span className={className} aria-hidden="true" style={{ ...style, display: "inline-grid", placeItems: "center", background: "#171413", border: "1px solid rgba(217,38,28,.7)", color: "#f1ece2", fontWeight: 900, fontSize: size * 0.44, lineHeight: 1 }}>
        {label}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={className} src={coinLogoUrl(coin)} alt="" width={size} height={size} loading="lazy" decoding="async" style={{ ...style, objectFit: "contain", background: "#f1ece2", padding: Math.max(1, Math.round(size * 0.09)), boxSizing: "border-box" }} onError={() => setFailed(true)} />
  );
}
