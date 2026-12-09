"use client";

import { useState } from "react";
import { LaunchGate, Lamp } from "@/components/ui/kit";
import { BRAND, isLive, PROTOCOL, TIERS, tokenSymbol } from "@/lib/brand";
import { fmtPct, fmtUsd, mintOut, redeemOut } from "@/lib/model";
import type { BoardMarket } from "@/lib/types";
import { useWallet } from "@/lib/wallet";
import { fmtStale, GUARD_LABEL, guardReason } from "./guard";

export type Variant = { side: "long" | "short"; lev: number };
const VARIANTS: Variant[] = [1, 2, 3].flatMap((lev) => [{ side: "long" as const, lev }, { side: "short" as const, lev }]);

const fmtHold = (n: number) => (n >= 1e6 ? `${n / 1e6}M` : n >= 1e3 ? `${n / 1e3}k` : String(n));

/**
 * Mint / redeem panel. The fee and the highest mintable leverage come from the wallet's $BELL tier (TIERS, read on-chain by
 * BellFactory.tierOf at launch). Before launch the balance is unknown, so the tier is a preview the user can switch.
 * Redeem is never blocked by tier. Before launch there is no posted NAV, so anything that needs it shows "—".
 */
export default function MintPanel({ market, variant, onVariant }: { market: BoardMarket; variant: Variant; onVariant: (v: Variant) => void }) {
  const w = useWallet();
  const live = isLive();
  const [mode, setMode] = useState<"mint" | "redeem">("mint");
  const [amt, setAmt] = useState("1000");
  const [tierId, setTierId] = useState<number>(TIERS[0].id);
  const tier = TIERS.find((t) => t.id === tierId) ?? TIERS[0];
  const nav: number | null = null; // posted by the NAV oracle once contracts are live
  const fee = tier.fee;
  const n = Number(amt.replace(/,/g, ""));
  const valid = Number.isFinite(n) && n > 0;
  const sym = tokenSymbol(market.symbol, variant.side, variant.lev);
  const reason = guardReason(market);
  const tripped = reason != null;
  const overCap = mode === "mint" && valid && n > PROTOCOL.tokenTvlCapUsd;
  const lockedLev = (lev: number) => mode === "mint" && lev > tier.maxLev;
  const unlockAt = TIERS.find((t) => t.maxLev >= variant.lev) ?? TIERS[TIERS.length - 1];
  const locked = lockedLev(variant.lev);
  const ready = live && !tripped && valid && !overCap && !locked;

  const feeUsd = valid ? (mode === "mint" ? n * fee : NaN) : NaN;
  const out = nav == null || !valid ? null : mode === "mint" ? mintOut(n, nav, fee) : redeemOut(n, nav, fee);
  const nextLocked = TIERS.find((t) => t.maxLev > tier.maxLev);

  return (
    <section className={`a1-mod a1-mint${ready ? " is-ready" : ""}`} aria-label="Mint and redeem">
      <div className="a1-mod-h">
        <h3>Mint / redeem</h3>
        <div className="a1-seg" role="tablist" aria-label="Action">
          <button type="button" role="tab" aria-selected={mode === "mint"} className={mode === "mint" ? "on" : ""} onClick={() => setMode("mint")}>Mint</button>
          <button type="button" role="tab" aria-selected={mode === "redeem"} className={mode === "redeem" ? "on" : ""} onClick={() => setMode("redeem")}>Redeem</button>
        </div>
      </div>
      <div className="a1-mod-b">
        <div className="a1-field">
          <span className="a1-k">Token</span>
          <div className="a1-vpick" role="radiogroup" aria-label="Token variant">
            {VARIANTS.map((v) => {
              const on = v.side === variant.side && v.lev === variant.lev;
              const lk = lockedLev(v.lev);
              return (
                <button key={`${v.side}${v.lev}`} type="button" role="radio" aria-checked={on} aria-disabled={lk || undefined}
                  className={`${on ? "on " : ""}is-${v.side}${lk ? " is-locked" : ""}`}
                  title={lk ? `${v.lev}x unlocks at ${unlockAt.name} · hold ${fmtHold(unlockAt.hold)} ${BRAND.ticker}` : undefined}
                  onClick={() => onVariant(v)}>
                  <b>{tokenSymbol(market.symbol, v.side, v.lev)}</b>
                  <small>{lk ? <span className="a1-lock"><LockIcon />{v.lev}x</span> : `${v.side === "long" ? "Long" : "Short"} ${v.lev}x`}</small>
                </button>
              );
            })}
          </div>
          {mode === "mint" && nextLocked && <p className="a1-hint">{nextLocked.maxLev}x unlocks at {nextLocked.name} · hold {fmtHold(nextLocked.hold)} {BRAND.ticker}</p>}
        </div>

        <div className="a1-tier">
          <div className="a1-tier-r">
            <span className="a1-k">Your tier</span>
            <select className="k-input" value={tierId} onChange={(e) => setTierId(+e.target.value)} aria-label="Preview a $BELL tier">
              {TIERS.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <p>
            Fee <b className="num">{fmtPct(tier.fee, 2, false)}</b> each way · up to <b className="num">{tier.maxLev}x</b>
            {tier.hold > 0 ? <> · hold {fmtHold(tier.hold)} {BRAND.ticker}</> : null}
          </p>
          <p>{!w.address ? <><button type="button" className="a1-link" onClick={() => w.openModal("list")}>Connect wallet</button> to read your tier.</> : live ? "Read from your wallet's $BELL balance." : "Preview. Your tier is read from your $BELL balance at launch."}</p>
        </div>

        <div className="a1-field">
          <label className="a1-k" htmlFor="a1-amt">{mode === "mint" ? "You pay" : `You redeem (${sym})`}</label>
          <div className="a1-amt">
            <input id="a1-amt" className="k-input" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.,]/g, ""))} aria-invalid={!valid} />
            <span className="num">{mode === "mint" ? "USDC" : sym}</span>
          </div>
          <div className="a1-quick">
            {(mode === "mint" ? [100, 1000, 10000, 50000] : [10, 100, 1000, 10000]).map((q) => (
              <button key={q} type="button" onClick={() => setAmt(String(q))} className="num">{mode === "mint" ? fmtUsd(q) : q.toLocaleString("en-US")}</button>
            ))}
          </div>
        </div>

        <dl className="a1-quote num">
          <div><dt>NAV per {sym}</dt><dd>—<small>coming soon</small></dd></div>
          <div><dt>Fee · {fmtPct(fee, 2, false)}</dt><dd key={tier.id} className="a1-pop">{mode === "mint" ? fmtUsd(feeUsd, 2) : "—"}</dd></div>
          <div className="is-out"><dt>{mode === "mint" ? "You receive" : "USDC out"}</dt><dd>{out == null ? "—" : `${out.toLocaleString("en-US", { maximumFractionDigits: 4 })}${mode === "mint" ? ` ${sym}` : ""}`}</dd></div>
        </dl>
        <p className="a1-formula num">{mode === "mint" ? "tokens = USDC × (1 − fee) ÷ NAV" : "USDC = tokens × NAV × (1 − fee)"} · no management fee</p>

        {reason && (
          <div className={`a1-guardbox ${reason === "anomaly" ? "is-trip" : "is-quiet"}`}>
            <Lamp tone={reason === "anomaly" ? "down" : "amber"}>{GUARD_LABEL[reason]}</Lamp>
            <span className="num">updated {fmtStale(market.guard.staleSec)} ago</span>
            {reason === "quiet" && <span className="a1-guard-why">No price update for over {PROTOCOL.guardStaleSec}s (common on weekends). Mint and redeem resume with fresh prices.</span>}
            {reason === "anomaly" && <span className="a1-guard-why">Mark vs oracle {fmtPct(market.guard.markOracleGap, 2, false)} · 5m move {fmtPct(market.guard.move5m)}. Mint and redeem pause until prices settle.</span>}
          </div>
        )}
        {locked && <div className="a1-warn">{sym} needs the {unlockAt.name} tier (hold {fmtHold(unlockAt.hold)} {BRAND.ticker}). Redeeming is never locked.</div>}
        {overCap && <div className="a1-warn">Above the launch cap of {fmtUsd(PROTOCOL.tokenTvlCapUsd)} per token.</div>}

        <div className="a1-cta">
          {!w.address ? (
            <button type="button" className="k-btn is-line" onClick={() => w.openModal("list")}>Connect wallet</button>
          ) : !w.onElysium ? (
            <button type="button" className="k-btn is-line" onClick={() => void w.switchToElysium()} disabled={w.switching}>{w.switching ? "Switching…" : "Switch to Elysium"}</button>
          ) : null}
          {live && <LaunchGate live={ready}>{reason ? GUARD_LABEL[reason] : `${mode === "mint" ? "Mint" : "Redeem"} ${sym}`}</LaunchGate>}
        </div>
      </div>
    </section>
  );
}

function LockIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2">
      <rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}
