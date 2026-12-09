"use client";

import Link from "next/link";
import TokenLogo from "@/components/brand/TokenLogo";
import { Badge, Chg, Empty, Kpi, KpiRow, PageHeader, Source } from "@/components/ui/kit";
import { marketHref, useBoard, useWatchlist } from "@/components/app/shell/BoardContext";
import { AddrAvatar } from "@/components/app/wallet/WalletModal";
import { BRAND, isLive, TIERS } from "@/lib/brand";
import { fmtPct, fmtPx } from "@/lib/model";
import { ELYSIUM, short, useWallet } from "@/lib/wallet";

function Checklist() {
  const w = useWallet();
  const items = [
    { done: !!w.address, label: "Connect an EVM wallet", act: !w.address ? <button type="button" className="a1-link" onClick={() => w.openModal("list")}>Connect</button> : null },
    { done: !!w.address && w.onElysium, label: `Switch to ${ELYSIUM.name} (chain ${ELYSIUM.chainId})`, act: w.address && !w.onElysium ? <button type="button" className="a1-link" onClick={() => void w.switchToElysium()}>{w.switching ? "Switching…" : "Switch"}</button> : null },
    { done: (w.hype ?? 0) > 0, label: "Hold a little HYPE on Elysium for gas", act: null },
    { done: isLive(), label: "Mint and redeem · coming soon", act: null },
  ];
  return (
    <ol className="a1-check">
      {items.map((it, i) => (
        <li key={it.label} className={it.done ? "done" : ""}>
          <span className="num">{it.done ? "✓" : `0${i + 1}`}</span>
          <b>{it.label}</b>
          {it.act}
        </li>
      ))}
    </ol>
  );
}

function Watchlist() {
  const { data } = useBoard();
  const watch = useWatchlist();
  const rows = data ? data.markets.filter((m) => watch.ids.includes(m.id)) : [];
  return (
    <section className="a1-mod">
      <div className="a1-mod-h"><h3>Watchlist</h3><span className="a1-mod-r">{data && <Source source={data.source} at={data.at} />}</span></div>
      {rows.length ? (
        <ul className="a1-wl">
          {rows.map((m) => (
            <li key={m.id}>
              <Link href={marketHref(m.id)}>
                <TokenLogo coin={m.id} size={22} />
                <b>{m.symbol}</b>
                <span className="a1-wl-n">{m.name}</span>
                <span className="num">{fmtPx(m.markPx)}</span>
                <Chg v={m.change24h} />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty title="No starred markets" sub="Star markets on the Board to follow them here. Stars are saved in this browser." action={<Link className="k-btn is-line" href="/app">Open the Board</Link>} />
      )}
    </section>
  );
}

export default function PortfolioView() {
  const w = useWallet();
  const live = isLive();

  if (!w.address) {
    return (
      <div className="a1-page">
        <PageHeader title="Portfolio" sub="Your BELL tokens, what they are worth at NAV, and your mint and redeem history, in one place." />
        <section className="a1-gate">
          <div className="a1-gate-l">
            <span className="a1-k">Wallet required</span>
            <h2>Connect to see your tokens</h2>
            <p>BELL tokens live on {BRAND.chain}. Connect the EVM wallet you want to hold them with. Your Hyperliquid address works too: it is the same kind of address.</p>
            <button type="button" className="k-btn is-signal" onClick={() => w.openModal("list")} disabled={w.connecting}>{w.connecting ? "Connecting…" : "Connect wallet"}</button>
          </div>
          <div className="a1-gate-r"><Checklist /></div>
        </section>
        <Watchlist />
      </div>
    );
  }

  return (
    <div className="a1-page">
      <PageHeader
        title="Portfolio"
        sub="Your BELL tokens, what they are worth at NAV, and your mint and redeem history, in one place."
        right={<span className="a1-acct"><AddrAvatar address={w.address} size={28} /><b className="num">{short(w.address)}</b><button type="button" className="a1-link is-alu" onClick={() => w.openModal("account")}>Account</button></span>}
      />
      <KpiRow>
        <Kpi label="Token value" value="—" sub={live ? "Sum of holdings at NAV" : "Coming soon"} />
        <Kpi label="Tokens held" value="—" sub={live ? "Distinct BELL tokens" : "Coming soon"} />
        <Kpi label="HYPE on Elysium" value={w.hype == null ? "—" : w.hype.toLocaleString("en-US", { maximumFractionDigits: 4 })} sub={w.onElysium ? "Read through your wallet" : "Switch to Elysium to read it"} />
        <Kpi label="Network" tone={w.onElysium ? "up" : "amber"} value={w.onElysium ? "Elysium" : "Wrong network"} sub={w.onElysium ? `Chain ${ELYSIUM.chainId}` : `Connected to chain ${w.chainId ?? "—"}`} />
      </KpiRow>

      <div className="a1-pgrid">
        <section className="a1-mod">
          <div className="a1-mod-h"><h3>Holdings</h3>{!live && <Badge tone="amber">Coming soon</Badge>}</div>
          <div className="a1-tw">
            <table className="a1-table is-static">
              <thead><tr><th>Token</th><th className="r">Balance</th><th className="r">NAV</th><th className="r">Value</th><th className="r hide-sm">Since mint</th></tr></thead>
              <tbody><tr><td colSpan={5}><Empty title="No BELL tokens yet" sub="BELL tokens you hold appear here after launch, with their live NAV and value." action={<Link className="k-btn is-line" href="/app">Browse markets</Link>} /></td></tr></tbody>
            </table>
          </div>
        </section>
        <section className="a1-mod">
          <div className="a1-mod-h"><h3>Ready for launch</h3></div>
          <div className="a1-mod-b"><Checklist /></div>
          <p className="a1-mod-f">Mint and redeem at NAV with a {fmtPct(TIERS[0].fee, 2, false)} fee each way, down to {fmtPct(TIERS[TIERS.length - 1].fee, 2, false)} with a higher <Link href="/app/token">{BRAND.ticker} tier</Link>. No management fee.</p>
        </section>
      </div>

      <section className="a1-mod">
        <div className="a1-mod-h"><h3>Activity</h3></div>
        <Empty title="No mints or redeems" sub="Your mint and redeem transactions on Elysium appear here after launch, each with an explorer link." />
      </section>

      <Watchlist />
    </div>
  );
}
