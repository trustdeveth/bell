"use client";

import { useState } from "react";
import { Badge, Card, Kpi, PageHeader } from "@/components/ui/kit";
import { BRAND, FEE_SPLIT, TIERS, TOKEN, isLive } from "@/lib/brand";
import { fmtUsd } from "@/lib/model";
import { useWallet } from "@/lib/wallet";
import { CountUp } from "./ui";

const pct = (f: number) => `${(f * 100).toFixed(2)}%`;
const BASE = TIERS[0];

export default function TokenView() {
  const w = useWallet();
  const live = isLive();
  const [copied, setCopied] = useState(false);
  const [preview, setPreview] = useState<number>(TIERS[0].id);
  const [vol, setVol] = useState("50000");
  const [trips, setTrips] = useState("4");
  const tier = TIERS.find((t) => t.id === preview) ?? BASE;

  const v = Math.max(0, parseFloat(vol) || 0);
  const n = Math.max(0, parseFloat(trips) || 0);
  // one round trip = a mint plus a redeem on notional v
  const base = n * v * BASE.fee * 2;
  const withTier = n * v * tier.fee * 2;
  const save = base - withTier;

  const copy = async () => {
    if (!BRAND.ca) return;
    try { await navigator.clipboard.writeText(BRAND.ca); setCopied(true); setTimeout(() => setCopied(false), 1400); } catch { /* clipboard blocked */ }
  };

  return (
    <div className="a2 tk">
      <PageHeader
        title={BRAND.ticker}
        sub={`The protocol token. Holding it lowers your mint and redeem fee and unlocks 3x tokens, and every fee buys back and burns ${BRAND.ticker}.`}
        right={<Badge tone={BRAND.ca ? "up" : "amber"}>{BRAND.ca ? `Live on ${BRAND.chain}` : "Launches on Montra"}</Badge>}
      />

      <div className="tk-top">
        <Kpi label="Total supply" value={<CountUp value={TOKEN.supply / 1e9} fmt={(x) => `${x.toFixed(0)}B`} />} sub={`${TOKEN.supply.toLocaleString("en-US")} · fixed, no minting`} />
        <Kpi label="Launch" value={<span className="k-kpi-txt">{BRAND.launchpad}</span>} sub={`${TOKEN.launch}, one bonding curve for everyone`} />
        <Kpi label="Team allocation" value={<CountUp value={0} fmt={(x) => `${x.toFixed(0)}%`} />} sub="No team tokens, no presale" />
        <Kpi label={`Contract · ${BRAND.chain}`} value={<span className="k-kpi-txt">{BRAND.ca ? "Live" : "Coming soon"}</span>} tone={BRAND.ca ? "up" : undefined}
          sub={BRAND.ca ? <span className="tk-ca"><button type="button" className="tk-ca-v num" onClick={copy} title="Copy address">{BRAND.ca}<span className="a2-cap">{copied ? "Copied" : "Copy"}</span></button></span> : "Coming soon"} />
      </div>

      <Card title="Holder tiers" right={<span className="a2-cap">The more {BRAND.ticker} in the minting wallet, the lower the fee</span>} pad={false}>
        <div className="tk-you">
          <div className="tk-you-l">
            <b>Your tier: {w.address && live ? tier.name : "not read yet"}</b>
            <span>{!w.address ? "Connect a wallet. Your tier is read from its $BELL balance at launch." : live ? "Read from your wallet's $BELL balance at each mint and redeem." : "Tier is read from your $BELL balance at launch. Pick a tier below to preview it."}</span>
          </div>
          <div className="tk-you-r">
            <div className="k-seg tk-seg" role="radiogroup" aria-label="Preview a tier">
              {TIERS.map((t) => <button key={t.id} type="button" role="radio" aria-checked={preview === t.id} className={preview === t.id ? "on" : ""} onClick={() => setPreview(t.id)}>{t.name}</button>)}
            </div>
            {!w.address && <button type="button" className="k-btn is-signal" onClick={() => w.openModal("list")} disabled={w.connecting}>{w.connecting ? "Connecting…" : "Connect wallet"}</button>}
          </div>
        </div>
        <div className="tk-ladder" role="list">
          {TIERS.map((t, i) => (
            <button key={t.id} type="button" role="listitem" className={`tk-tier${preview === t.id ? " on" : ""}`} style={{ ["--i" as string]: i }} onClick={() => setPreview(t.id)} aria-pressed={preview === t.id}>
              <div className="tk-tier-h"><span className="tk-tier-n">{t.name}</span><span className="tk-tier-step">Tier {i + 1}</span></div>
              <div className="tk-bar" aria-hidden="true"><i style={{ ["--w" as string]: `${((i + 1) / TIERS.length) * 100}%` }} /></div>
              <div className="tk-tier-hold">{t.hold > 0 ? <>Hold <b>{t.hold.toLocaleString("en-US")}</b> {BRAND.ticker}</> : <>No {BRAND.ticker} needed</>}</div>
              <dl>
                <div><dt>Fee each way</dt><dd>{pct(t.fee)}</dd></div>
                <div><dt>Max leverage</dt><dd>{t.maxLev}x</dd></div>
              </dl>
              <ul>{t.perks.map((p) => <li key={p}>{p}</li>)}</ul>
            </button>
          ))}
        </div>
        <p className="tk-ladder-f">Redeeming is never blocked by tier: you can always redeem any token you hold. Tiers are checked on-chain at mint and redeem time from the minting wallet&apos;s balance.</p>
      </Card>

      <div className="k-grid-2">
        <Card title="Where fees go" right={<span className="a2-cap">Fixed in the contracts</span>}>
          <div className="tk-split" role="img" aria-label={FEE_SPLIT.map((f) => `${f.label} ${f.pct}%`).join(", ")}>
            {FEE_SPLIT.map((f, i) => <span key={f.label} className={i === 0 ? "is-a" : "is-b"} style={{ flexBasis: `${f.pct}%` }}>{f.pct}%</span>)}
          </div>
          <ol className="tk-flow">
            <li><i>1</i><span>You <b>mint or redeem</b> a BELL token and pay your tier&apos;s fee.</span><span>{pct(TIERS[TIERS.length - 1].fee)}–{pct(BASE.fee)}</span></li>
            <li><i>2</i><span><b>{FEE_SPLIT[0].label}.</b> The treasury buys {BRAND.ticker} on the market and burns it, so supply only goes down.</span><span>{FEE_SPLIT[0].pct}%</span></li>
            <li><i>3</i><span><b>{FEE_SPLIT[1].label}.</b></span><span>{FEE_SPLIT[1].pct}%</span></li>
          </ol>
          <p className="a2-note">No management fee. Funding on the underlying perp is passed through in NAV.</p>
        </Card>

        <Card title="What your tier saves" right={<span className="a2-cap">vs {BASE.name} at {pct(BASE.fee)}</span>}>
          <div className="tk-calc">
            <label className="a2-field"><span className="a2-lbl">Size per round trip (USDC)</span><input className="k-input" inputMode="decimal" value={vol} onChange={(e) => setVol(e.target.value.replace(/[^0-9.]/g, ""))} /></label>
            <label className="a2-field"><span className="a2-lbl">Round trips per month</span><input className="k-input" inputMode="numeric" value={trips} onChange={(e) => setTrips(e.target.value.replace(/[^0-9.]/g, ""))} /></label>
          </div>
          <div className="tk-calc-out">
            <div><span>{BASE.name} fees / month</span><b>{fmtUsd(base, 2)}</b></div>
            <div><span>{tier.name} fees / month ({pct(tier.fee)})</span><b>{fmtUsd(withTier, 2)}</b></div>
            <div className="is-save"><span>You keep</span><b>{fmtUsd(save, 2)}<small> / month · {fmtUsd(save * 12, 0)} / year</small></b></div>
          </div>
          <p className="a2-note">A round trip is one mint plus one redeem. Excludes funding and slippage, and the price risk of holding {BRAND.ticker}.</p>
        </Card>
      </div>

      <div className="k-grid-2">
        <Card title="Distribution" pad={false}>
          <table className="k-table a2-tbl a2-wrap">
            <tbody>
              {TOKEN.rows.map((r) => (
                <tr key={r.label}><td><b>{r.label}</b><div className="a2-sub a2-sub-wrap">{r.note}</div></td><td className={`r ${r.pct > 0 ? "" : "a2-mute"}`}><b>{r.pct}%</b></td></tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card title="Burn tracker" right={<Badge tone="amber">Coming soon</Badge>}>
          <div className="tk-burn">
            <div><div className="a2-lbl">{BRAND.ticker} burned</div><b>—</b></div>
            <div><div className="a2-lbl">Share of supply</div><b>—</b></div>
            <div><div className="a2-lbl">Fees to buyback</div><b>—</b></div>
            <div><div className="a2-lbl">Reserve</div><b>—</b></div>
          </div>
          <p className="a2-plain">{live ? "Read from the treasury contract." : `Once the contracts are live on ${BRAND.chain}, every buyback and burn is read from the treasury contract. Nothing has been burned yet, so nothing is shown.`}</p>
        </Card>
      </div>
    </div>
  );
}

