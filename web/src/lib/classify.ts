// Symbol → asset class, human name and home market session. Pure; usable on server and client.
// Symbols are the part after the venue prefix ("xyz:NVDA" → "NVDA"). Unknown symbols → class "other", name = symbol.
//
// Home session decides `lastClose` (see lib/server/board.ts):
//   US   → NYSE regular-session close (16:00 ET, 13:00 on early-close days, NYSE holidays skipped)
//   KRX  → 15:30 Asia/Seoul · TSE → 15:30 Asia/Tokyo · HKEX → 16:00 Asia/Hong_Kong
//   SSE  → 15:00 Asia/Shanghai · NSE → 15:30 Asia/Kolkata  (weekdays; no local holiday calendar)
//   FUT  → futures / FX week (metals, energy, FX): only during the Fri 17:00 → Sun 18:00 ET break
//   none → no listed underlying session (pre-IPO or unknown): lastClose is null
// The non-US assignments were checked against Hyperliquid hourly activity: those perps move and trade
// most during their home exchange's hours.

import type { AssetClass } from "./brand";

export type Home = "US" | "KRX" | "TSE" | "HKEX" | "SSE" | "NSE" | "FUT" | "none";

type Row = [cls: AssetClass, name: string, home?: Home];

const T: Record<string, Row> = {
  // ---- indices (and broad index / sector ETFs) ----
  XYZ100: ["index", "Tech 100"],
  SP500: ["index", "S&P 500"],
  US500: ["index", "S&P 500"],
  USTECH: ["index", "Tech 100"],
  SMALL2000: ["index", "US small caps 2000"],
  JP225: ["index", "Japan 225", "TSE"],
  JPN225: ["index", "Japan 225", "TSE"],
  KR200: ["index", "Korea 200", "KRX"],
  NIFTY: ["index", "India Nifty 50", "NSE"],
  EWY: ["index", "South Korea ETF"],
  EWJ: ["index", "Japan ETF"],
  EWZ: ["index", "Brazil ETF"],
  EWT: ["index", "Taiwan ETF"],
  SMH: ["index", "Semiconductor ETF"],
  SEMI: ["index", "Semiconductors"],
  XLE: ["index", "Energy sector ETF"],
  USENERGY: ["index", "US energy sector"],
  XBI: ["index", "Biotech ETF"],
  MAGS: ["index", "Magnificent Seven ETF"],
  URNM: ["index", "Uranium miners ETF"],
  GLDMINE: ["index", "Gold miners"],
  TLT: ["index", "20Y+ Treasury ETF"],
  USBOND: ["index", "US Treasuries"],
  SOXL: ["index", "Semis 3x bull ETF"],
  SOXS: ["index", "Semis 3x bear ETF"],
  TQQQ: ["index", "Tech 100 3x ETF"],
  KORU: ["index", "South Korea 3x ETF"],
  DRAM: ["index", "Memory chips ETF"],
  // ---- metals ----
  GOLD: ["metal", "Gold", "FUT"],
  SILVER: ["metal", "Silver", "FUT"],
  PLATINUM: ["metal", "Platinum", "FUT"],
  PALLADIUM: ["metal", "Palladium", "FUT"],
  COPPER: ["metal", "Copper", "FUT"],
  // ---- energy ----
  CL: ["energy", "WTI crude", "FUT"],
  USOIL: ["energy", "WTI crude", "FUT"],
  BRENTOIL: ["energy", "Brent crude", "FUT"],
  NATGAS: ["energy", "Natural gas", "FUT"],
  HO: ["energy", "Heating oil", "FUT"],
  // ---- fx ----
  EUR: ["fx", "EUR/USD", "FUT"],
  GBP: ["fx", "GBP/USD", "FUT"],
  JPY: ["fx", "USD/JPY", "FUT"],
  // ---- US stocks ----
  NVDA: ["stock", "NVIDIA"],
  TSLA: ["stock", "Tesla"],
  AAPL: ["stock", "Apple"],
  MSFT: ["stock", "Microsoft"],
  GOOGL: ["stock", "Alphabet"],
  AMZN: ["stock", "Amazon"],
  META: ["stock", "Meta Platforms"],
  MU: ["stock", "Micron"],
  AMD: ["stock", "AMD"],
  TSM: ["stock", "TSMC"],
  INTC: ["stock", "Intel"],
  COIN: ["stock", "Coinbase"],
  MSTR: ["stock", "Strategy"],
  STRC: ["stock", "Strategy Stretch preferred"],
  HOOD: ["stock", "Robinhood"],
  CRCL: ["stock", "Circle"],
  PLTR: ["stock", "Palantir"],
  ORCL: ["stock", "Oracle"],
  NFLX: ["stock", "Netflix"],
  COST: ["stock", "Costco"],
  LLY: ["stock", "Eli Lilly"],
  SNDK: ["stock", "SanDisk"],
  RIVN: ["stock", "Rivian"],
  BABA: ["stock", "Alibaba"],
  USAR: ["stock", "USA Rare Earth"],
  CRWV: ["stock", "CoreWeave"],
  GME: ["stock", "GameStop"],
  HIMS: ["stock", "Hims & Hers"],
  DKNG: ["stock", "DraftKings"],
  LITE: ["stock", "Lumentum"],
  BX: ["stock", "Blackstone"],
  MRVL: ["stock", "Marvell"],
  RKLB: ["stock", "Rocket Lab"],
  CBRS: ["stock", "Cerebras"],
  ZM: ["stock", "Zoom"],
  EBAY: ["stock", "eBay"],
  ARM: ["stock", "Arm Holdings"],
  ASML: ["stock", "ASML"],
  BB: ["stock", "BlackBerry"],
  DELL: ["stock", "Dell"],
  IBM: ["stock", "IBM"],
  AVGO: ["stock", "Broadcom"],
  NOW: ["stock", "ServiceNow"],
  NBIS: ["stock", "Nebius"],
  WDC: ["stock", "Western Digital"],
  NOK: ["stock", "Nokia"],
  BE: ["stock", "Bloom Energy"],
  QCOM: ["stock", "Qualcomm"],
  AMAT: ["stock", "Applied Materials"],
  GEV: ["stock", "GE Vernova"],
  IREN: ["stock", "IREN"],
  NET: ["stock", "Cloudflare"],
  CRWD: ["stock", "CrowdStrike"],
  RDDT: ["stock", "Reddit"],
  AAOI: ["stock", "Applied Optoelectronics"],
  MRNA: ["stock", "Moderna"],
  BMNR: ["stock", "BitMine"],
  CVX: ["stock", "Chevron"],
  LRCX: ["stock", "Lam Research"],
  UMC: ["stock", "UMC"],
  TWST: ["stock", "Twist Bioscience"],
  GLW: ["stock", "Corning"],
  TTWO: ["stock", "Take-Two"],
  ICE: ["stock", "Intercontinental Exchange"],
  PANW: ["stock", "Palo Alto Networks"],
  SNOW: ["stock", "Snowflake"],
  SMCI: ["stock", "Supermicro"],
  RBLX: ["stock", "Roblox"],
  WULF: ["stock", "TeraWulf"],
  RTX: ["stock", "RTX"],
  // ---- Asia-listed stocks ----
  SKHX: ["stock", "SK hynix", "KRX"],
  SMSN: ["stock", "Samsung Electronics", "KRX"],
  HYUNDAI: ["stock", "Hyundai Motor", "KRX"],
  SOFTBANK: ["stock", "SoftBank Group", "TSE"],
  KIOXIA: ["stock", "Kioxia", "TSE"],
  ZHIPU: ["stock", "Zhipu AI", "HKEX"],
  MINIMAX: ["stock", "MiniMax", "HKEX"],
  TENCENT: ["stock", "Tencent", "HKEX"],
  XIAOMI: ["stock", "Xiaomi", "HKEX"],
  CXMT: ["stock", "CXMT", "SSE"],
  CAMBRICON: ["stock", "Cambricon", "SSE"],
  GIGADEV: ["stock", "GigaDevice", "SSE"],
  UNITREE: ["stock", "Unitree Robotics", "SSE"],
  RELIANCE: ["stock", "Reliance Industries", "NSE"],
};

/** Strip the venue prefix: "xyz:NVDA" → "NVDA". */
export const symbolOf = (id: string) => (id.includes(":") ? id.slice(id.indexOf(":") + 1) : id);

export function classify(idOrSymbol: string): { cls: AssetClass; name: string; home: Home } {
  const sym = symbolOf(idOrSymbol);
  const r = T[sym];
  if (!r) return { cls: "other", name: sym, home: "none" };
  const [cls, name, home] = r;
  return { cls, name, home: home ?? (cls === "stock" || cls === "index" ? "US" : "none") };
}

export const classOf = (idOrSymbol: string): AssetClass => classify(idOrSymbol).cls;
export const nameOf = (idOrSymbol: string): string => classify(idOrSymbol).name;
