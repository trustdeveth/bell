// BELL math. Pure functions shared by server, app, landing calculators and docs.
//
// A daily-rebalanced leveraged token with leverage L tracks L × the underlying's DAILY return, not L × the period return.
// Over many days: NAV_T / NAV_0 = Π (1 + L·r_d − cost_d). With returns of volatility σ (annualized), the expected log growth is
//   g(L) ≈ L·μ − ½·L²·σ²   (vs. L·μ − ½·L·σ² … for holding L units without rebalancing)
// so "volatility decay" for a T-year horizon on a flat underlying is ≈ ½·(L² − L)·σ²·T.

export const DAYS_PER_YEAR = 365;

/** Simulate a daily-rebalanced token over a series of underlying closes. Returns NAV path (starts at 1). */
export function leveragedPath(closes: number[], lev: number, side: "long" | "short" = "long", dailyCost = 0): number[] {
  const L = side === "long" ? lev : -lev;
  const out = [1];
  for (let i = 1; i < closes.length; i++) {
    const r = closes[i] / closes[i - 1] - 1;
    const next = out[i - 1] * Math.max(0, 1 + L * r - dailyCost);
    out.push(next);
  }
  return out;
}

/** Expected decay (fraction lost) on a FLAT underlying after `days` at annualized vol σ for leverage L (|L| for shorts). */
export function volDecay(sigma: number, lev: number, days: number, side: "long" | "short" = "long"): number {
  const L = side === "long" ? lev : -lev;
  const T = days / DAYS_PER_YEAR;
  // log-growth on flat underlying: −½·(L² − L)·σ²·T for the token vs. 0 for the underlying.
  const g = -0.5 * (L * L - L) * sigma * sigma * T;
  return 1 - Math.exp(g);
}

/** Token return over a period, from an underlying move and vol, using the continuous approximation. */
export function tokenReturn(underlyingReturn: number, sigma: number, lev: number, days: number, side: "long" | "short" = "long"): number {
  const L = side === "long" ? lev : -lev;
  const T = days / DAYS_PER_YEAR;
  const mu = Math.log(1 + underlyingReturn); // total log move
  return Math.exp(L * mu - 0.5 * (L * L - L) * sigma * sigma * T) - 1;
}

/** Mint: USD in → tokens out at NAV, after fee. Redeem is the mirror. */
export const mintOut = (usd: number, nav: number, fee: number) => (usd * (1 - fee)) / nav;
export const redeemOut = (tokens: number, nav: number, fee: number) => tokens * nav * (1 - fee);

/** Weekend / closed-session gap: how far the perp mark has moved from the last regular-session close. */
export const gap = (mark: number, lastClose: number) => (lastClose > 0 ? mark / lastClose - 1 : NaN);

/** Oracle guard: true when mint/redeem must pause for this market. */
export function guardTripped(o: { mark: number; oracle: number; move5m: number; staleSec: number }, cfg = { gap: 0.025, move: 0.08, stale: 60 }) {
  const g = o.oracle > 0 ? Math.abs(o.mark - o.oracle) / o.oracle : Infinity;
  return g > cfg.gap || Math.abs(o.move5m) > cfg.move || o.staleSec > cfg.stale;
}

/** Annualized realized vol from closes sampled every `stepHours`. */
export function realizedVol(closes: number[], stepHours = 1): number {
  if (closes.length < 3) return NaN;
  const r: number[] = [];
  for (let i = 1; i < closes.length; i++) if (closes[i - 1] > 0 && closes[i] > 0) r.push(Math.log(closes[i] / closes[i - 1]));
  const m = r.reduce((s, x) => s + x, 0) / r.length;
  const v = r.reduce((s, x) => s + (x - m) ** 2, 0) / (r.length - 1);
  return Math.sqrt(v) * Math.sqrt((24 * DAYS_PER_YEAR) / stepHours);
}

export const fmtUsd = (v: number, d = 0) =>
  !Number.isFinite(v) ? "—" : Math.abs(v) >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : Math.abs(v) >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : Math.abs(v) >= 1e4 ? `$${(v / 1e3).toFixed(1)}k` : `$${v.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d })}`;
export const fmtPct = (v: number, d = 2, signed = true) => (!Number.isFinite(v) ? "—" : `${signed && v > 0 ? "+" : ""}${(v * 100).toFixed(d)}%`);
export const fmtPx = (v: number) => (!Number.isFinite(v) ? "—" : v >= 1000 ? v.toLocaleString("en-US", { maximumFractionDigits: 1 }) : v >= 1 ? v.toFixed(2) : v.toPrecision(4));
