// Server-only Hyperliquid client: POST /info with an in-memory TTL cache, in-flight dedupe,
// timeouts, 429 backoff and a shared weight budget (token bucket) that keeps every caller in this
// process well inside Hyperliquid's 1200 weight/min per-IP limit.
//
// Budget: BUDGET_PER_MIN refills continuously. Requests wait in one fair queue, served in order
// fg (a visitor waiting on /api/scan, /api/candles) > warm (first vol of each market after boot) >
// bg (radar, ashes) > low (30-min vol refresh), FIFO within
// a class. bg must leave BG_RESERVE in the bucket and low LOW_RESERVE, so visitors stay fast while
// trackers run.


export const HL_INFO = "https://api.hyperliquid.xyz/info";
export const HL_LEADERBOARD = "https://stats-data.hyperliquid.xyz/Mainnet/leaderboard";

const BUDGET_PER_MIN = 900; // of Hyperliquid's 1200/min, leaves headroom for retries and other clients on the IP
const BG_RESERVE = 200;
const LOW_RESERVE = 400;
const LOW_AGE_MS = 45_000;
const WARM_RESERVE = 100;
const RANK = { fg: 0, warm: 1, bg: 2, low: 3 } as const;

export type Priority = "fg" | "warm" | "bg" | "low";

type Waiter = { weight: number; prio: Priority; seq: number; at: number; deadline: number; resolve: () => void; reject: (e: Error) => void };

type CacheEntry = { at: number; exp: number; value: unknown };

type HlState = {
  tokens: number;
  last: number;
  pausedUntil: number;
  backoffMs: number;
  cache: Map<string, CacheEntry>;
  inflight: Map<string, Promise<unknown>>;
  spent: { t: number; w: number }[];
  lastOkAt: number;
  lastErrAt: number;
  queue: Waiter[];
  seq: number;
  pumping: boolean;
};

const g = globalThis as unknown as { __bellHl?: HlState };
const S: HlState = (g.__bellHl ??= {
  queue: [],
  seq: 0,
  pumping: false,
  // Start partly filled: a full bucket plus a full minute of refill could burst past Hyperliquid's 1200/min on a cold start.
  tokens: 200,
  last: Date.now(),
  pausedUntil: 0,
  backoffMs: 0,
  cache: new Map(),
  inflight: new Map(),
  spent: [],
  lastOkAt: 0,
  lastErrAt: 0,
});

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function refill() {
  const now = Date.now();
  S.tokens = Math.min(BUDGET_PER_MIN, S.tokens + ((now - S.last) * BUDGET_PER_MIN) / 60_000);
  S.last = now;
}

// fields added after a hot reload of an older state object
S.queue ??= [];
S.seq ??= 0;
S.pumping = false;

function pump() {
  refill();
  const now = Date.now();
  // aging: a "low" request that has waited over LOW_AGE_MS is served like "bg", so refreshes never starve
  const cls = (w: Waiter): Priority => (w.prio === "low" && now - (w.at ?? now) > LOW_AGE_MS ? "bg" : w.prio);
  S.queue.sort((x, y) => RANK[cls(x)] - RANK[cls(y)] || x.seq - y.seq);
  for (let i = S.queue.length - 1; i >= 0; i--) {
    const w = S.queue[i];
    if (now > w.deadline) { S.queue.splice(i, 1); w.reject(new Error("Hyperliquid rate budget busy")); }
  }
  while (S.queue.length && now >= S.pausedUntil) {
    const w = S.queue[0];
    const c = cls(w);
    const need = w.weight + (c === "warm" ? WARM_RESERVE : c === "bg" ? BG_RESERVE : c === "low" ? LOW_RESERVE : 0);
    if (S.tokens < need) break; // strict order: the head waits, nobody jumps it
    S.queue.shift();
    S.tokens -= w.weight;
    record(w.weight);
    w.resolve();
  }
  if (S.queue.length) setTimeout(pump, 100);
  else S.pumping = false;
}

function acquire(weight: number, priority: Priority, deadline: number): Promise<void> {
  return new Promise((resolve, reject) => {
    S.queue.push({ weight, prio: priority, seq: S.seq++, at: Date.now(), deadline, resolve, reject });
    if (!S.pumping) { S.pumping = true; pump(); }
  });
}

function record(w: number) {
  const now = Date.now();
  S.spent.push({ t: now, w });
  while (S.spent.length && S.spent[0].t < now - 60_000) S.spent.shift();
}

/** Charge extra weight after the fact (Hyperliquid adds weight per returned item on some endpoints). */
function charge(w: number) {
  if (w <= 0) return;
  refill();
  S.tokens -= w;
  record(w);
}

/** Weight spent in the last 60 s by this process (for diagnostics). */
export function weightLastMinute() {
  const now = Date.now();
  return S.spent.filter((s) => s.t >= now - 60_000).reduce((a, s) => a + s.w, 0);
}

export const hlHealthy = () => S.lastOkAt > Date.now() - 60_000 && S.lastOkAt >= S.lastErrAt;
export const hlLastOk = () => S.lastOkAt;

/** Base weight per Hyperliquid docs. */
function baseWeight(type: string) {
  switch (type) {
    case "clearinghouseState":
    case "allMids":
    case "l2Book":
    case "orderStatus":
    case "spotClearinghouseState":
    case "exchangeStatus":
      return 2;
    case "userRole":
      return 60;
    default:
      return 20;
  }
}

/** Extra weight charged per returned item. */
function itemWeight(type: string, n: number) {
  if (type === "candleSnapshot") return Math.floor(n / 60);
  if (type === "userFills" || type === "userFillsByTime" || type === "historicalOrders" || type === "userFunding" || type === "fundingHistory")
    return Math.floor(n / 20);
  return 0;
}

export type InfoOpts = {
  priority?: Priority;
  /** cache lifetime; 0 = no cache (still deduped while in flight) */
  ttlMs?: number;
  timeoutMs?: number;
  /** how long to wait for budget before giving up */
  waitMs?: number;
};

/** POST /info. Throws on network error, timeout, non-2xx or budget exhaustion. */
export async function info<T>(body: Record<string, unknown>, opts: InfoOpts = {}): Promise<T> {
  const { priority = "fg", ttlMs = 0, timeoutMs = 8000 } = opts;
  const waitMs = opts.waitMs ?? (priority === "fg" ? 6000 : 120_000);
  const key = JSON.stringify(body);
  const now = Date.now();
  if (ttlMs > 0) {
    const hit = S.cache.get(key);
    if (hit && hit.exp > now) return hit.value as T;
  }
  const running = S.inflight.get(key);
  if (running) return running as Promise<T>;

  const type = String(body.type);
  const p = (async () => {
    const deadline = Date.now() + waitMs;
    for (let attempt = 0; ; attempt++) {
      await acquire(baseWeight(type), priority, deadline);
      let res: Response;
      try {
        res = await fetch(HL_INFO, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: key,
          cache: "no-store",
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (e) {
        S.lastErrAt = Date.now();
        if (attempt < 1 && Date.now() + 500 < deadline) { await sleep(400); continue; }
        throw new Error(`Hyperliquid unreachable (${(e as Error).name})`);
      }
      if (res.status === 429) {
        S.backoffMs = Math.min(60_000, S.backoffMs ? S.backoffMs * 2 : 2000);
        S.pausedUntil = Date.now() + S.backoffMs;
        S.lastErrAt = Date.now();
        if (attempt < 3 && S.pausedUntil < deadline) continue;
        throw new Error("Hyperliquid rate limited");
      }
      if (!res.ok) {
        S.lastErrAt = Date.now();
        const txt = (await res.text().catch(() => "")).slice(0, 120);
        throw new Error(`Hyperliquid ${res.status}${txt ? `: ${txt}` : ""}`);
      }
      const value = (await res.json()) as T;
      S.backoffMs = 0;
      S.lastOkAt = Date.now();
      if (Array.isArray(value)) charge(itemWeight(type, value.length));
      if (ttlMs > 0) S.cache.set(key, { at: Date.now(), exp: Date.now() + ttlMs, value });
      return value;
    }
  })();
  S.inflight.set(key, p);
  try {
    return await p;
  } finally {
    S.inflight.delete(key);
    if (S.cache.size > 2000) {
      const t = Date.now();
      for (const [k, v] of S.cache) if (v.exp <= t) S.cache.delete(k);
    }
  }
}

// ---------- typed shapes (subset of fields we read) ----------

export type HlMeta = { universe: { name: string; szDecimals: number; maxLeverage: number; isDelisted?: boolean; onlyIsolated?: boolean }[] };
export type HlAssetCtx = {
  funding: string;
  openInterest: string;
  prevDayPx: string;
  dayNtlVlm: string;
  markPx: string;
  midPx: string | null;
  oraclePx: string;
};
export type HlCandle = { t: number; T: number; s: string; i: string; o: string; c: string; h: string; l: string; v: string; n: number };
export type HlPosition = {
  coin: string;
  szi: string;
  leverage: { type: "cross" | "isolated"; value: number; rawUsd?: string };
  entryPx: string;
  positionValue: string;
  unrealizedPnl: string;
  returnOnEquity: string;
  liquidationPx: string | null;
  marginUsed: string;
  maxLeverage: number;
};
export type HlClearinghouse = {
  marginSummary: { accountValue: string; totalNtlPos: string; totalRawUsd: string; totalMarginUsed: string };
  crossMarginSummary: { accountValue: string };
  withdrawable: string;
  assetPositions: { type: string; position: HlPosition }[];
  time: number;
};
export type HlFill = {
  coin: string;
  px: string;
  sz: string;
  side: "A" | "B";
  time: number;
  startPosition: string;
  dir: string;
  closedPnl: string;
  hash: string;
  oid: number;
  crossed: boolean;
  fee: string;
  tid: number;
  liquidation?: { liquidatedUser: string; markPx: string; method: "market" | "backstop" };
};

export const isAddress = (a: string | null | undefined): a is string => !!a && /^0x[0-9a-fA-F]{40}$/.test(a);

export const num = (s: string | number | null | undefined) => {
  const n = typeof s === "number" ? s : parseFloat(s ?? "");
  return Number.isFinite(n) ? n : NaN;
};
