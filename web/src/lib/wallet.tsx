"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { BRAND } from "@/lib/brand";

/**
 * BELL wallet layer: EIP-1193 + EIP-6963 discovery, plus WalletConnect v2 (QR) when a project id is set.
 *
 * - Discovery: every EIP-6963 wallet + a legacy `window.ethereum` entry (deduped). We only talk to the wallet the
 *   user picked in the modal, never `window.ethereum` blindly.
 * - Remembers the last wallet and reconnects silently (`eth_accounts`, or the stored WalletConnect session).
 * - Network: wallet_switchEthereumChain → wallet_addEthereumChain fallback for Elysium (99901).
 * - Balance: HYPE on Elysium read through the connected wallet's own provider (eth_getBalance) while it is on Elysium.
 *   The browser never calls a third-party RPC directly.
 * - The same address is the Hyperliquid account: the shell scans it on /api/scan.
 * - Every wallet request times out; connect/switch are single-flight (no double prompts).
 */

export interface Eip1193 {
  request(args: { method: string; params?: unknown[] | Record<string, unknown> }): Promise<unknown>;
  on?(ev: string, fn: (...a: never[]) => void): void;
  removeListener?(ev: string, fn: (...a: never[]) => void): void;
}
export interface WalletInfo { id: string; name: string; icon: string; rdns?: string; provider: Eip1193; legacy?: boolean; kind: "injected" | "walletconnect" }
export type WalletError = null | "no-wallet" | "rejected" | "pending" | "timeout" | "unavailable" | "wc-failed" | "generic";
export type ModalView = "list" | "qr" | "account";

export const ELYSIUM = {
  chainId: BRAND.chainId,
  hex: "0x" + BRAND.chainId.toString(16),
  name: "Elysium",
  rpc: "https://rpc.elysium.kinetiq.xyz",
  explorer: "https://elysium.kinetiq.xyz/explorer",
  currency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
};

/** Set NEXT_PUBLIC_WC_PROJECT_ID (from WalletConnect Cloud) to enable the QR option for mobile wallets. */
export const WC_PROJECT_ID = process.env.NEXT_PUBLIC_WC_PROJECT_ID || "";

type W = {
  // compatibility API used across the app
  address: string | null;
  chainId: number | null;
  hasWallet: boolean;
  onElysium: boolean;
  connecting: boolean;
  error: WalletError;
  /** Opens the connect modal (or the account panel when already connected). */
  connect: () => Promise<void>;
  switchToElysium: () => Promise<void>;
  disconnect: () => Promise<void>;
  // full API
  wallets: WalletInfo[];
  ready: boolean;
  wallet: WalletInfo | null;
  connectingId: string | null;
  switching: boolean;
  lastWalletId: string | null;
  hype: number | null;
  wcEnabled: boolean;
  wcUri: string | null;
  modalOpen: boolean;
  view: ModalView;
  openModal: (v?: ModalView) => void;
  closeModal: () => void;
  setView: (v: ModalView) => void;
  connectWith: (id: string) => Promise<boolean>;
  connectWalletConnect: () => Promise<boolean>;
  refreshBalances: () => void;
  clearError: () => void;
};
const Ctx = createContext<W | null>(null);

const LAST_KEY = "phoenix-wallet";
const READ_MS = 15_000;
const PROMPT_MS = 120_000;
const ls = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  del: (k: string) => { try { localStorage.removeItem(k); } catch { /* private mode */ } },
};

function errCode(e: unknown): number | string | undefined {
  const x = e as { code?: number | string; data?: { originalError?: { code?: number } }; cause?: { code?: number } } | null;
  return x?.data?.originalError?.code ?? x?.code ?? x?.cause?.code;
}
const errMsg = (e: unknown) => String((e as { message?: string } | null)?.message ?? e ?? "");
const isReject = (e: unknown) => errCode(e) === 4001 || errCode(e) === "ACTION_REJECTED" || /user (rejected|denied|cancel)|rejected by user|closed modal/i.test(errMsg(e));
function classify(e: unknown): WalletError {
  if (isReject(e)) return "rejected";
  const c = errCode(e);
  if (c === -32002) return "pending";
  if (c === "TIMEOUT") return "timeout";
  return "generic";
}

function call<T>(p: Eip1193, method: string, params?: unknown[] | Record<string, unknown>, prompt = false): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "TIMEOUT" })), prompt ? PROMPT_MS : READ_MS);
    Promise.resolve()
      .then(() => p.request(params === undefined ? { method } : { method, params }))
      .then((v) => { clearTimeout(t); resolve(v as T); }, (e) => { clearTimeout(t); reject(e); });
  });
}

function legacyName(p: Record<string, unknown>): string {
  if (p.isRabby) return "Rabby";
  if (p.isOkxWallet || p.isOKExWallet) return "OKX Wallet";
  if (p.isCoinbaseWallet) return "Coinbase Wallet";
  if (p.isBitKeep || p.isBitgetWallet) return "Bitget Wallet";
  if (p.isTrust || p.isTrustWallet) return "Trust Wallet";
  if (p.isBraveWallet) return "Brave Wallet";
  if (p.isPhantom) return "Phantom";
  if (p.isMetaMask) return "MetaMask";
  return "Browser wallet";
}

function useSingleFlight() {
  const m = useRef(new Map<string, Promise<unknown>>());
  return useCallback(<T,>(key: string, fn: () => Promise<T>): Promise<T> => {
    const cur = m.current.get(key);
    if (cur) return cur as Promise<T>;
    const p = fn().finally(() => m.current.delete(key));
    m.current.set(key, p);
    return p;
  }, []);
}

type WcProvider = Eip1193 & {
  connect: (o?: unknown) => Promise<void>;
  enable: () => Promise<string[]>;
  disconnect: () => Promise<void>;
  session?: unknown;
  accounts: string[];
  chainId: number;
};

async function loadWc(): Promise<WcProvider> {
  const { EthereumProvider } = await import("@walletconnect/ethereum-provider");
  const origin = typeof location !== "undefined" ? location.origin : "https://phoenix.app";
  return (await EthereumProvider.init({
    projectId: WC_PROJECT_ID,
    showQrModal: false,
    optionalChains: [ELYSIUM.chainId],
    rpcMap: { [ELYSIUM.chainId]: ELYSIUM.rpc },
    metadata: { name: "BELL", description: "24/7 leveraged stock exposure on Elysium", url: origin, icons: [`${origin}/icon.svg`] },
  })) as unknown as WcProvider;
}

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const once = useSingleFlight();
  const [wallets, setWallets] = useState<WalletInfo[]>([]);
  const [ready, setReady] = useState(false);
  const [wallet, setWallet] = useState<WalletInfo | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<WalletError>(null);
  const [lastWalletId, setLastWalletId] = useState<string | null>(null);
  const [hype, setHype] = useState<number | null>(null);
  const [balTick, setBalTick] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [view, setView] = useState<ModalView>("list");
  const [wcUri, setWcUri] = useState<string | null>(null);

  const prov = useRef<Eip1193 | null>(null);
  const addrRef = useRef<string | null>(null);
  const detach = useRef<() => void>(() => {});
  const wcRef = useRef<WcProvider | null>(null);
  addrRef.current = address;

  /* ---------- account state ---------- */
  const clearWallet = useCallback(() => {
    detach.current();
    detach.current = () => {};
    prov.current = null;
    setWallet(null);
    setAddress(null);
    setChainId(null);
    setHype(null);
  }, []);

  const attach = useCallback((w: WalletInfo) => {
    detach.current();
    const p = w.provider;
    prov.current = p;
    setWallet(w);
    const onAccounts = (a: string[]) => {
      if (prov.current !== p) return;
      const next = Array.isArray(a) ? a[0] ?? null : null;
      if (!next) { clearWallet(); return; }
      setAddress(next);
    };
    const onChain = (id: string | number) => { if (prov.current === p) setChainId(typeof id === "number" ? id : parseInt(String(id), 16)); };
    const onDisconnect = (err?: { code?: number }) => {
      if (prov.current !== p || err?.code === 1013) return; // 1013: MetaMask reconnecting its RPC
      clearWallet();
    };
    p.on?.("accountsChanged", onAccounts as never);
    p.on?.("chainChanged", onChain as never);
    p.on?.("disconnect", onDisconnect as never);
    detach.current = () => {
      p.removeListener?.("accountsChanged", onAccounts as never);
      p.removeListener?.("chainChanged", onChain as never);
      p.removeListener?.("disconnect", onDisconnect as never);
    };
  }, [clearWallet]);
  useEffect(() => () => detach.current(), []);

  /* ---------- discovery ---------- */
  useEffect(() => {
    setLastWalletId(ls.get(LAST_KEY));
    const found = new Map<string, WalletInfo>();
    const publish = () => {
      const list = [...found.values()];
      const eth = (window as unknown as { ethereum?: Eip1193 & Record<string, unknown> }).ethereum;
      if (eth && typeof eth.request === "function" && !list.some((w) => w.provider === eth)) {
        const name = legacyName(eth);
        if (!list.some((w) => w.name.toLowerCase() === name.toLowerCase())) list.push({ id: "injected", name, icon: "", provider: eth, legacy: true, kind: "injected" });
      }
      setWallets(list);
    };
    const onAnnounce = (e: Event) => {
      const d = (e as CustomEvent<{ info?: { uuid?: string; name?: string; icon?: string; rdns?: string }; provider?: Eip1193 }>).detail;
      if (!d?.provider || typeof d.provider.request !== "function" || !d.info) return;
      const id = String(d.info.rdns || d.info.uuid || d.info.name || "wallet").slice(0, 120);
      const icon = typeof d.info.icon === "string" && d.info.icon.startsWith("data:image/") ? d.info.icon : "";
      found.set(id, { id, name: String(d.info.name || "Wallet").slice(0, 40), icon, rdns: d.info.rdns, provider: d.provider, kind: "injected" });
      publish();
    };
    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.addEventListener("ethereum#initialized", publish);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    publish();
    const t = setTimeout(() => { publish(); setReady(true); }, 350);
    return () => {
      clearTimeout(t);
      window.removeEventListener("eip6963:announceProvider", onAnnounce);
      window.removeEventListener("ethereum#initialized", publish);
    };
  }, []);

  /* ---------- silent reconnect ---------- */
  const tried = useRef(false);
  useEffect(() => {
    if (tried.current || prov.current || !ready) return;
    tried.current = true;
    const last = ls.get(LAST_KEY);
    if (!last) return;
    void (async () => {
      try {
        if (last === "walletconnect") {
          if (!WC_PROJECT_ID) return;
          const wc = await loadWc();
          wcRef.current = wc;
          if (!wc.session || !wc.accounts?.[0]) return;
          attach({ id: "walletconnect", name: "WalletConnect", icon: "", provider: wc, kind: "walletconnect" });
          setChainId(wc.chainId);
          setAddress(wc.accounts[0]);
          return;
        }
        const w = wallets.find((x) => x.id === last);
        if (!w) return;
        const accs = await call<string[]>(w.provider, "eth_accounts");
        if (!accs?.[0] || prov.current) return;
        attach(w);
        setChainId(parseInt(await call<string>(w.provider, "eth_chainId"), 16));
        setAddress(accs[0]);
      } catch { /* locked or not authorised: stay disconnected */ }
    })();
  }, [ready, wallets, attach]);

  /* ---------- balance (HYPE on Elysium, via the wallet's own provider) ---------- */
  useEffect(() => {
    if (!address || chainId !== ELYSIUM.chainId) { setHype(null); return; }
    let dead = false;
    const load = async () => {
      const p = prov.current;
      if (!p) return;
      try {
        const hex = await call<string>(p, "eth_getBalance", [address, "latest"]);
        if (!dead) setHype(Number(BigInt(hex)) / 1e18);
      } catch { /* keep last */ }
    };
    void load();
    const t = setInterval(load, 20_000);
    return () => { dead = true; clearInterval(t); };
  }, [address, chainId, balTick]);

  /* ---------- network ---------- */
  const switchToElysium = useCallback((): Promise<void> => once("switch", async () => {
    const p = prov.current;
    if (!p) { setView("list"); setModalOpen(true); return; }
    setSwitching(true);
    setError(null);
    try {
      try {
        await call(p, "wallet_switchEthereumChain", [{ chainId: ELYSIUM.hex }], true);
      } catch (err) {
        const c = errCode(err);
        const unknownChain = c === 4902 || (c === -32603 && /unrecogni[sz]ed|not (been )?added|unknown chain|4902|chain.*not.*(found|supported)/i.test(errMsg(err)));
        if (!unknownChain) throw err;
        await call(p, "wallet_addEthereumChain", [{
          chainId: ELYSIUM.hex, chainName: ELYSIUM.name, nativeCurrency: ELYSIUM.currency, rpcUrls: [ELYSIUM.rpc], blockExplorerUrls: [ELYSIUM.explorer],
        }], true);
      }
      setChainId(parseInt(await call<string>(p, "eth_chainId"), 16));
    } catch (e) {
      setError(classify(e));
    } finally {
      setSwitching(false);
    }
  }), [once]);

  /* ---------- connect ---------- */
  const finishConnect = useCallback(async (w: WalletInfo, accs: string[], cid: number) => {
    attach(w);
    setChainId(cid);
    setAddress(accs[0]);
    ls.set(LAST_KEY, w.id);
    setLastWalletId(w.id);
    setView("account");
    if (cid !== ELYSIUM.chainId) void switchToElysium();
  }, [attach, switchToElysium]);

  const connectWith = useCallback((id: string): Promise<boolean> => once("connect", async () => {
    const w = wallets.find((x) => x.id === id);
    if (!w) { setError("unavailable"); return false; }
    setConnectingId(id);
    setError(null);
    try {
      const accs = await call<string[]>(w.provider, "eth_requestAccounts", undefined, true);
      if (!accs?.[0]) throw new Error("no account");
      const cid = parseInt(await call<string>(w.provider, "eth_chainId"), 16);
      await finishConnect(w, accs, cid);
      return true;
    } catch (e) {
      setError(classify(e));
      return false;
    } finally {
      setConnectingId(null);
    }
  }), [once, wallets, finishConnect]);

  const connectWalletConnect = useCallback((): Promise<boolean> => once("connect", async () => {
    if (!WC_PROJECT_ID) { setError("wc-failed"); return false; }
    setConnectingId("walletconnect");
    setError(null);
    setWcUri(null);
    setView("qr");
    try {
      const wc = wcRef.current ?? (await loadWc());
      wcRef.current = wc;
      const onUri = (uri: string) => setWcUri(uri);
      wc.on?.("display_uri", onUri as never);
      try {
        if (!wc.session) await wc.connect({ optionalChains: [ELYSIUM.chainId], rpcMap: { [ELYSIUM.chainId]: ELYSIUM.rpc } });
      } finally {
        wc.removeListener?.("display_uri", onUri as never);
      }
      const accs = wc.accounts?.length ? wc.accounts : await wc.enable();
      await finishConnect({ id: "walletconnect", name: "WalletConnect", icon: "", provider: wc, kind: "walletconnect" }, accs, wc.chainId);
      return true;
    } catch (e) {
      setError(isReject(e) ? "rejected" : "wc-failed");
      setView("list");
      return false;
    } finally {
      setConnectingId(null);
      setWcUri(null);
    }
  }), [once, finishConnect]);

  const disconnect = useCallback(async () => {
    const w = wallet;
    const p = prov.current;
    if (w?.kind === "walletconnect") await wcRef.current?.disconnect().catch(() => {});
    else if (p) void call(p, "wallet_revokePermissions", [{ eth_accounts: {} }]).catch(() => {}); // best effort
    clearWallet();
    ls.del(LAST_KEY);
    setLastWalletId(null);
    setView("list");
    setModalOpen(false);
  }, [wallet, clearWallet]);

  /* ---------- modal ---------- */
  const openModal = useCallback((v?: ModalView) => {
    setError(null);
    setView(v ?? (addrRef.current ? "account" : "list"));
    setModalOpen(true);
  }, []);
  const closeModal = useCallback(() => { setModalOpen(false); setError(null); }, []);
  const connect = useCallback(async () => { openModal(); }, [openModal]);
  const refreshBalances = useCallback(() => setBalTick((n) => n + 1), []);
  const clearError = useCallback(() => setError(null), []);

  const v = useMemo<W>(() => ({
    address, chainId, hasWallet: wallets.length > 0, onElysium: chainId === ELYSIUM.chainId, connecting: !!connectingId, error,
    connect, switchToElysium, disconnect,
    wallets, ready, wallet, connectingId, switching, lastWalletId, hype,
    wcEnabled: !!WC_PROJECT_ID, wcUri, modalOpen, view, openModal, closeModal, setView, connectWith, connectWalletConnect, refreshBalances, clearError,
  }), [address, chainId, wallets, connectingId, error, connect, switchToElysium, disconnect, ready, wallet, switching, lastWalletId, hype,
    wcUri, modalOpen, view, openModal, closeModal, connectWith, connectWalletConnect, refreshBalances, clearError]);

  return (
    <Ctx.Provider value={v}>
      {children}
    </Ctx.Provider>
  );
}

export function useWallet(): W {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWallet outside WalletProvider");
  return v;
}

export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
