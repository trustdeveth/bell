"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import Mark from "@/components/app/shell/Mark";
import { BRAND, TIERS } from "@/lib/brand";
import { ELYSIUM, short, useWallet, type WalletError, type WalletInfo } from "@/lib/wallet";

/** Popular EVM wallets with their official logos (public/wallets, each wallet's own site icon). */
type Known = { rdns: string[]; name: string; logo: string; install: string; open?: (url: string) => string };
const KNOWN: Known[] = [
  { rdns: ["io.metamask", "io.metamask.flask"], name: "MetaMask", logo: "metamask.io", install: "https://metamask.io/download/", open: (u) => `https://metamask.app.link/dapp/${u.replace(/^https?:\/\//, "")}` },
  { rdns: ["io.rabby"], name: "Rabby", logo: "rabby.io", install: "https://rabby.io/" },
  { rdns: ["com.okex.wallet"], name: "OKX Wallet", logo: "okx.com", install: "https://www.okx.com/web3", open: (u) => `okx://wallet/dapp/url?dappUrl=${encodeURIComponent(u)}` },
  { rdns: ["com.coinbase.wallet"], name: "Coinbase Wallet", logo: "coinbase.com", install: "https://www.coinbase.com/wallet/downloads", open: (u) => `https://go.cb-w.com/dapp?cb_url=${encodeURIComponent(u)}` },
  { rdns: ["app.phantom"], name: "Phantom", logo: "phantom.com", install: "https://phantom.com/download", open: (u) => `https://phantom.app/ul/browse/${encodeURIComponent(u)}?ref=${encodeURIComponent(new URL(u).origin)}` },
  { rdns: ["me.rainbow"], name: "Rainbow", logo: "rainbow.me", install: "https://rainbow.me/download" },
  { rdns: ["com.trustwallet.app"], name: "Trust Wallet", logo: "trustwallet.com", install: "https://trustwallet.com/download", open: (u) => `https://link.trustwallet.com/open_url?coin_id=60&url=${encodeURIComponent(u)}` },
  { rdns: ["app.backpack"], name: "Backpack", logo: "backpack.app", install: "https://backpack.app/downloads" },
];
const knownFor = (w: { name: string; rdns?: string }) =>
  KNOWN.find((k) => (w.rdns && k.rdns.includes(w.rdns)) || k.name.toLowerCase() === w.name.toLowerCase());

const ERRORS: Record<Exclude<WalletError, null>, string> = {
  "no-wallet": "No wallet found in this browser.",
  rejected: "Request rejected in your wallet.",
  pending: "A request is already open in your wallet. Open the extension to finish it.",
  timeout: "Your wallet didn't respond. Open it and approve or reject the pending request.",
  unavailable: "That wallet is no longer available. Reload the page.",
  "wc-failed": "WalletConnect couldn't start. Try again.",
  generic: "Wallet error. Try again.",
};

const STEPS = ["Connect an EVM wallet", "Switch to Elysium", "Mint and redeem · coming soon"];

/** Deterministic identity tile for an address: a 5×5 flap grid, no external avatar service. */
export function AddrAvatar({ address, size = 40 }: { address: string; size?: number }) {
  const cells = useMemo(() => {
    const h = address.toLowerCase().slice(2).padEnd(40, "0");
    return Array.from({ length: 25 }, (_, i) => {
      const col = i % 5, row = Math.floor(i / 5);
      const src = row * 3 + Math.min(col, 4 - col); // mirrored
      return parseInt(h[src % 40], 16) || 0;
    });
  }, [address]);
  return (
    <span className="bw-avatar" style={{ width: size, height: size }} aria-hidden="true">
      {cells.map((v, i) => (
        <i key={i} style={{ background: v > 11 ? "var(--sun)" : v > 6 ? "var(--london)" : v > 3 ? "var(--text)" : "transparent" }} />
      ))}
    </span>
  );
}

/** Official logo: the wallet's own EIP-6963 icon (data: URI), else our copy of its site icon, else its initial. */
function Logo({ src, name, logo, size = 34 }: { src?: string; name: string; logo?: string; size?: number }) {
  const [bad, setBad] = useState(false);
  const url = !bad && (logo ? `/wallets/${logo}.png` : src || null);
  // eslint-disable-next-line @next/next/no-img-element
  if (url) return <img className="bw-wicon" src={url} alt="" width={size} height={size} onError={() => setBad(true)} />;
  if (src && bad) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="bw-wicon" src={src} alt="" width={size} height={size} />;
  }
  return <span className="bw-wicon bw-wicon-txt" aria-hidden="true">{name.slice(0, 1)}</span>;
}

function WalletIcon({ w }: { w: WalletInfo }) {
  return <Logo src={w.icon} name={w.name} logo={knownFor(w)?.logo} />;
}

function Qr({ uri }: { uri: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let dead = false;
    import("qrcode")
      .then((q) => q.toDataURL(uri, { margin: 1, width: 560, errorCorrectionLevel: "M", color: { dark: "#0d1424", light: "#ffffff" } }))
      .then((d) => { if (!dead) setSrc(d); })
      .catch(() => {});
    return () => { dead = true; };
  }, [uri]);
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img className="bw-qr-img" src={src} alt="WalletConnect QR code" /> : <span className="bw-qr-img bw-qr-load" />;
}

function useCopy() {
  const [done, setDone] = useState(false);
  const copy = (s: string) => {
    navigator.clipboard?.writeText(s).then(() => { setDone(true); setTimeout(() => setDone(false), 1400); }).catch(() => {});
  };
  return { done, copy };
}

export default function WalletModal() {
  const w = useWallet();
  const [mounted, setMounted] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);
  const addrCopy = useCopy();
  const linkCopy = useCopy();
  const [mobile, setMobile] = useState(false);

  useEffect(() => { setMounted(true); setMobile(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)); }, []);

  useEffect(() => {
    if (!w.modalOpen) return;
    lastFocus.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const id = requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>("button, a")?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); w.closeModal(); }
      if (e.key === "Tab" && panel.current) {
        const f = [...panel.current.querySelectorAll<HTMLElement>("button:not([disabled]), a[href], input")];
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      lastFocus.current?.focus?.();
    };
  }, [w.modalOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!mounted || !w.modalOpen) return null;

  const sorted = [...w.wallets].sort((a, b) => (a.id === w.lastWalletId ? -1 : b.id === w.lastWalletId ? 1 : 0));
  const view = w.view === "account" && !w.address ? "list" : w.view;
  const step = !w.address ? 0 : !w.onElysium ? 1 : 2;
  const installedNames = new Set(sorted.map((x) => knownFor(x)?.name ?? x.name));
  const more = KNOWN.filter((k) => !installedNames.has(k.name));
  const here = typeof window !== "undefined" ? window.location.href : "";

  return createPortal(
    <div className="bw-root" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) w.closeModal(); }}>
      <div className="bw-panel" role="dialog" aria-modal="true" aria-labelledby="bw-title" ref={panel}>
        <aside className="bw-side">
          <div className="bw-brand"><Mark size={28} /><span>{BRAND.project}</span><small className="num">{BRAND.ticker}</small></div>
          <div className="bw-chain">
            <span className="bw-k">Settlement network</span>
            <b className="bw-chain-name">{ELYSIUM.name}</b>
            <ul className="num">
              <li><span>Chain ID</span><b>{ELYSIUM.chainId}</b></li>
              <li><span>Gas</span><b>HYPE</b></li>
              <li><span>Blocks</span><b>{BRAND.blockMs} ms</b></li>
              <li><span>Mint fee</span><b>{(TIERS[TIERS.length - 1].fee * 100).toFixed(2)}–{(TIERS[0].fee * 100).toFixed(2)}%</b></li>
            </ul>
          </div>
          <ol className="bw-steps">
            {STEPS.map((s, i) => (
              <li key={s} className={i < step ? "done" : i === step ? "now" : ""}>
                <span className="bw-step-n num">{i < step ? "✓" : `0${i + 1}`}</span>{s}
              </li>
            ))}
          </ol>
          <p className="bw-terms">Your Hyperliquid address is an EVM address, so the same wallet works on Elysium. BELL never asks for your seed phrase, and every transaction is shown in your wallet before you sign.</p>
        </aside>

        <section className="bw-main" key={view}>
          <header className="bw-head">
            <div>
              <div className="bw-k">{view === "account" ? "Account" : view === "qr" ? "WalletConnect" : "Connect"}</div>
              <h2 id="bw-title" className="bw-title">{view === "account" ? "Your wallet" : view === "qr" ? "Scan with your phone" : `Connect to ${BRAND.project}`}</h2>
              {view === "list" && <p className="bw-sub">Pick a wallet. BELL settles on Elysium, so your wallet will be asked to add or switch to it.</p>}
              {view === "qr" && <p className="bw-sub">Open your mobile wallet, choose WalletConnect / scan, and point it at this code.</p>}
            </div>
            <button type="button" className="bw-x" onClick={w.closeModal} aria-label="Close">✕</button>
          </header>

          {w.error && w.error !== "no-wallet" && (
            <div className="bw-error" role="alert">
              <span>{ERRORS[w.error]}</span>
              <button type="button" onClick={w.clearError} aria-label="Dismiss">✕</button>
            </div>
          )}

          {view === "list" && (
            <div className="bw-body">
              {!w.ready ? (
                <div className="bw-skel"><i /><i /><i /></div>
              ) : sorted.length ? (
                <>
                  <span className="bw-k">Detected in this browser</span>
                  <ul className="bw-list">
                    {sorted.map((x, i) => {
                      const busy = w.connectingId === x.id;
                      return (
                        <li key={x.id} style={{ animationDelay: `${i * 50}ms` }}>
                          <button type="button" className={`bw-wallet${busy ? " is-busy" : ""}`} onClick={() => void w.connectWith(x.id)} disabled={w.connecting}>
                            <WalletIcon w={x} />
                            <span className="bw-wname">{x.name}</span>
                            {x.id === w.lastWalletId && <span className="bw-tag">Last used</span>}
                            <span className="bw-wstate">{busy ? <><i className="bw-spin" />Approve in wallet…</> : "→"}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : (
                <div className="bw-empty">
                  <b>No browser wallet found</b>
                  <p>{mobile ? "Open BELL inside your wallet app's browser, or use WalletConnect." : "Install any EVM wallet extension, then reload this page."}</p>
                </div>
              )}

              {w.ready && more.length > 0 && (
                <>
                  <span className="bw-k bw-k-gap">{sorted.length ? "More wallets" : mobile ? "Open BELL in your wallet app" : "Get a wallet"}</span>
                  <ul className="bw-grid">
                    {more.map((k) => {
                      const inApp = mobile && k.open && here;
                      return (
                        <li key={k.name}>
                          <a className="bw-tile" href={inApp ? k.open!(here) : k.install} target={inApp ? "_self" : "_blank"} rel="noopener noreferrer">
                            <Logo name={k.name} logo={k.logo} size={30} />
                            <b>{k.name}</b>
                            <small>{inApp ? "Open in app" : "Install"} ↗</small>
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}

              {w.wcEnabled && (
                <>
                  <span className="bw-k bw-k-gap">Mobile and other wallets</span>
                  <button type="button" className={`bw-wallet bw-wc${w.connectingId === "walletconnect" ? " is-busy" : ""}`} onClick={() => void w.connectWalletConnect()} disabled={w.connecting}>
                    <span className="bw-wicon bw-wicon-wc" aria-hidden="true">
                      <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M5.9 8.4a8.6 8.6 0 0 1 12.2 0l.4.4a.4.4 0 0 1 0 .6l-1.4 1.4a.2.2 0 0 1-.3 0l-.6-.6a6 6 0 0 0-8.5 0l-.6.6a.2.2 0 0 1-.3 0L5.4 9.4a.4.4 0 0 1 0-.6zm15.1 2.8 1.3 1.2a.4.4 0 0 1 0 .6l-5.8 5.7a.4.4 0 0 1-.6 0l-4.1-4a.1.1 0 0 0-.2 0l-4.1 4a.4.4 0 0 1-.6 0L1.1 13a.4.4 0 0 1 0-.6l1.3-1.2a.4.4 0 0 1 .6 0l4.1 4a.1.1 0 0 0 .2 0l4.1-4a.4.4 0 0 1 .6 0l4.1 4a.1.1 0 0 0 .2 0l4.1-4a.4.4 0 0 1 .5 0z" /></svg>
                    </span>
                    <span className="bw-wname">WalletConnect<small>Scan a QR code with any mobile wallet</small></span>
                    <span className="bw-wstate">→</span>
                  </button>
                </>
              )}
              <p className="bw-safe">Connecting shares only your address. BELL never asks for a seed phrase or private key.</p>
            </div>
          )}

          {view === "qr" && (
            <div className="bw-body bw-qr">
              <div className="bw-qr-frame">
                {w.wcUri ? <Qr uri={w.wcUri} /> : <span className="bw-qr-img bw-qr-load" />}
                <span className="bw-qr-mark"><Mark size={30} /></span>
              </div>
              {!w.wcUri && <p className="bw-sub">Generating secure link…</p>}
              <div className="bw-row">
                <button type="button" className="bw-btn" onClick={() => w.setView("list")}>← Back</button>
                <button type="button" className="bw-btn" disabled={!w.wcUri} onClick={() => w.wcUri && linkCopy.copy(w.wcUri)}>{linkCopy.done ? "Copied" : "Copy link"}</button>
              </div>
            </div>
          )}

          {view === "account" && w.address && (
            <div className="bw-body bw-acct">
              <div className="bw-id">
                <AddrAvatar address={w.address} size={52} />
                <div className="bw-id-txt">
                  <b className="bw-addr num">{short(w.address)}</b>
                  <span className="bw-via">{w.wallet && <Logo src={w.wallet.icon} name={w.wallet.name} logo={knownFor(w.wallet)?.logo} size={18} />}Connected with {w.wallet?.name ?? "wallet"}</span>
                </div>
              </div>
              <div className="bw-row">
                <button type="button" className="bw-btn" onClick={() => addrCopy.copy(w.address!)}>{addrCopy.done ? "Copied" : "Copy address"}</button>
                <a className="bw-btn" href={`${ELYSIUM.explorer}/address/${w.address}`} target="_blank" rel="noopener noreferrer">Explorer ↗</a>
              </div>

              <div className={`bw-net ${w.onElysium ? "ok" : "bad"}`}>
                <span className="bw-k">Network</span>
                <b><i />{w.onElysium ? "Elysium · ready" : `Wrong network${w.chainId ? ` (chain ${w.chainId})` : ""}`}</b>
                {!w.onElysium && (
                  <button type="button" className="bw-btn bw-btn-sig" onClick={() => void w.switchToElysium()} disabled={w.switching}>
                    {w.switching ? "Switching…" : "Switch to Elysium"}
                  </button>
                )}
              </div>

              <div className="bw-bal">
                <div className="bw-bal-head">
                  <span className="bw-k">HYPE on Elysium</span>
                  {w.onElysium && <button type="button" className="bw-link" onClick={w.refreshBalances}>Refresh</button>}
                </div>
                <b className="bw-bal-v num">{w.hype == null ? "—" : w.hype.toLocaleString("en-US", { maximumFractionDigits: 4 })}</b>
                <small>{w.onElysium ? "Read through your wallet. Pays gas on Elysium." : "Switch to Elysium to read it."}</small>
              </div>

              <div className="bw-row">
                <Link className="bw-btn bw-btn-sig" href="/app/portfolio" onClick={w.closeModal}>Open portfolio</Link>
              </div>
              <p className="bw-note">Mint and redeem: coming soon. Your wallet is ready.</p>
              <div className="bw-row">
                <button type="button" className="bw-btn" onClick={() => w.setView("list")}>Change wallet</button>
                <button type="button" className="bw-btn bw-btn-danger" onClick={() => void w.disconnect()}>Disconnect</button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>,
    document.body,
  );
}
