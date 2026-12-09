// SOLAR SVG diagrams (theme variables + city colours) for the docs. Every number printed comes from brand.ts.
import { BRAND, FEE_SPLIT, PROTOCOL, TIERS } from "@/lib/brand";
import type { DiagramKind } from "./content/types";
import { Inline } from "./Inline";

const pct = (v: number) => `${+(v * 100).toFixed(2)}%`;

/** One module: a solid tinted card with a coloured title rule. tone picks the rule colour; "v2" draws a dashed outline. */
function Mod({ x, y, w, h, title, lines, tone = "ink" }: { x: number; y: number; w: number; h: number; title: string; lines: string[]; tone?: "ink" | "signal" | "amber" | "alu" }) {
  const t = tone === "alu" ? "v2" : tone === "signal" ? "sun" : tone === "amber" ? "ny" : "ink";
  return (
    <g transform={`translate(${x},${y})`}>
      <rect width={w} height={h} rx="10" className={`dg-mod is-${t}`} />
      <rect x="14" y="30" width={w - 28} height="1" className="dg-rule" />
      <circle cx="18" cy="17" r="3.5" className={`dg-pip is-${t}`} />
      <text x="28" y="21" className="dg-t">{title}</text>
      {lines.map((l, i) => (
        <text key={i} x="14" y={50 + i * 18} className="dg-l">{l}</text>
      ))}
    </g>
  );
}

function Arrow({ x1, y1, x2, y2, label, dashed, dy = -8 }: { x1: number; y1: number; x2: number; y2: number; label?: string; dashed?: boolean; dy?: number }) {
  return (
    <g>
      <line x1={x1} y1={y1} x2={x2} y2={y2} className={`dg-ar${dashed ? " is-dash" : ""}`} markerEnd="url(#dg-head)" />
      {label ? <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 + dy} textAnchor="middle" className="dg-al">{label}</text> : null}
    </g>
  );
}

const Defs = () => (
  <defs>
    <linearGradient id="dg-perp" x1="0" x2="1" y1="0" y2="0">
      <stop offset="0" stopColor="var(--tokyo)" />
      <stop offset="0.5" stopColor="var(--london)" />
      <stop offset="1" stopColor="var(--newyork)" />
    </linearGradient>
    <marker id="dg-head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M0 0 10 5 0 10Z" className="dg-head" />
    </marker>
  </defs>
);

function Backing() {
  return (
    <svg viewBox="0 0 860 250" role="img" aria-label="Token, vault and perp position">
      <Defs />
      <text x="20" y="22" className="dg-zone">{BRAND.chain.toUpperCase()} · CHAIN {BRAND.chainId}</text>
      <text x="470" y="22" className="dg-zone">HYPERCORE</text>
      <line x1="440" y1="10" x2="440" y2="240" className="dg-div" />
      <Mod x={20} y={44} w={180} h={110} title="YOU" lines={["USDC in → mint", "bNVDA2 out", "redeem → USDC"]} />
      <Mod x={240} y={44} w={180} h={110} title="TOKEN · ERC-20" lines={["bNVDA2", "minted / burned", "at NAV only"]} tone="signal" />
      <Mod x={470} y={44} w={170} h={110} title="VAULT" lines={[`margin ${pct(1 - PROTOCOL.marginBuffer)}`, `buffer ${pct(PROTOCOL.marginBuffer)}`, "agent key: trade"]} />
      <Mod x={670} y={44} w={170} h={110} title="HIP-3 PERP" lines={["xyz:NVDA", "long 2 × NAV", `rebal ${String(PROTOCOL.rebalanceUtcHour).padStart(2, "0")}:00 UTC`]} tone="amber" />
      <Arrow x1={200} y1={86} x2={238} y2={86} />
      <Arrow x1={420} y1={86} x2={468} y2={86} label="bridge" dashed />
      <Arrow x1={640} y1={86} x2={668} y2={86} />
      <Arrow x1={470} y1={130} x2={422} y2={130} label="NAV post" dashed dy={18} />
      <text x="20" y="196" className="dg-note">Solid: enforced by contracts / HyperCore. Dashed: keeper-operated in v1.</text>
      <text x="20" y="216" className="dg-note">NAV = (margin + uPnL + funding + buffer) / supply</text>
    </svg>
  );
}

function Trust() {
  return (
    <svg viewBox="0 0 860 270" role="img" aria-label="Trust model">
      <Defs />
      <Mod x={20} y={30} w={200} h={120} title="CONTRACTS" lines={["mint / burn at NAV", "fees · caps · guard", `NAV age ≤ ${PROTOCOL.navMaxAgeSec}s`]} tone="signal" />
      <Mod x={330} y={30} w={200} h={120} title="KEEPER" lines={[`posts NAV (≤ ${pct(PROTOCOL.navMaxStep)}/step)`, "rebalances vaults", "bridges USDC (v1)"]} tone="amber" />
      <Mod x={640} y={30} w={200} h={120} title="VAULT · HYPERCORE" lines={["agent key: trade only", "cannot withdraw", "HIP-3 perp position"]} />
      <Arrow x1={330} y1={70} x2={222} y2={70} label="NAV post" dashed />
      <Arrow x1={530} y1={70} x2={638} y2={70} label="orders" />
      <Arrow x1={530} y1={120} x2={638} y2={120} label="bridge (v1)" dashed dy={18} />
      <Mod x={330} y={180} w={200} h={70} title="V2 · PRECOMPILE" lines={["NAV read on-chain"]} tone="alu" />
      <Arrow x1={330} y1={215} x2={222} y2={140} />
      <Arrow x1={638} y1={145} x2={532} y2={208} />
    </svg>
  );
}

function GapTimeline() {
  const days = ["FRI", "SAT", "SUN", "MON"];
  return (
    <svg viewBox="0 0 860 210" role="img" aria-label="Weekend gap timeline">
      <Defs />
      {days.map((d, i) => (
        <g key={d}>
          <rect x={20 + i * 205} y={30} width={200} height={34} rx="8" className={i === 1 || i === 2 ? "dg-day is-amber" : "dg-day"} />
          <text x={120 + i * 205} y={52} textAnchor="middle" className="dg-t">{d}</text>
        </g>
      ))}
      <rect x={20} y={80} width={130} height={14} rx="4" className="dg-sess" />
      <rect x={635} y={80} width={60} height={14} rx="4" className="dg-sess" />
      <text x={240} y={92} className="dg-l">NYSE regular session (New York gold)</text>
      <rect x={20} y={128} width={820} height={8} rx="4" className="dg-perp" />
      <text x={240} y={154} className="dg-l">HIP-3 perp: trades every hour</text>
      <line x1="150" y1="72" x2="150" y2="180" className="dg-mark" />
      <text x="156" y="176" className="dg-al">last close</text>
      <line x1="520" y1="72" x2="520" y2="180" className="dg-mark is-amber" />
      <text x="526" y="176" className="dg-al is-amber">now: gap = mark / close − 1</text>
      <line x1="635" y1="72" x2="635" y2="200" className="dg-mark" />
      <text x="641" y="196" className="dg-al">next open</text>
    </svg>
  );
}

function FeeSplit() {
  let x = 20;
  const W = 820;
  return (
    <svg viewBox="0 0 860 120" role="img" aria-label="Fee split">
      <Defs />
      {FEE_SPLIT.map((f, i) => {
        const w = (W * f.pct) / 100;
        const g = (
          <g key={f.label}>
            <rect x={x} y={20} width={w - 4} height={44} rx="8" className={i === 0 ? "dg-bar is-signal" : "dg-bar is-blue"} />
            <text x={x + 14} y={48} className={i === 0 ? "dg-bt is-ink" : "dg-bt is-light"}>{f.pct}%</text>
            <text x={x} y={90} className="dg-l">{f.label}</text>
          </g>
        );
        x += w;
        return g;
      })}
    </svg>
  );
}

function Rebalance() {
  // Effective leverage of a 2x token along an illustrative price path, resetting when it leaves the band or at the daily mark.
  const L = 2, band = PROTOCOL.driftBand;
  const path = [0, 0.02, 0.05, 0.03, 0.09, 0.11, 0.07, 0.02, -0.03, -0.06, -0.04, -0.01, 0.02, 0.01];
  const pts: { x: number; y: number; reb: boolean }[] = [];
  let base = 1 + path[0];
  let lev = L;
  path.forEach((p, i) => {
    const r = (1 + p) / base - 1;
    lev = (L * (1 + r)) / (1 + L * r);
    let reb = false;
    if (Math.abs(lev / L - 1) > band || i % 7 === 6) { reb = true; base = 1 + p; }
    pts.push({ x: 40 + i * 60, y: 120 - (lev - L) * 160, reb });
    if (reb) lev = L;
  });
  const top = 120 - L * band * 160, bot = 120 + L * band * 160;
  return (
    <svg viewBox="0 0 860 230" role="img" aria-label="Leverage drift and rebalances">
      <Defs />
      <rect x="30" y={top} width="800" height={bot - top} className="dg-band" />
      <line x1="30" y1="120" x2="830" y2="120" className="dg-div" />
      <text x="826" y="108" className="dg-al" textAnchor="end">target {L.toFixed(2)}x</text>
      <text x="34" y={top - 6} className="dg-al">+{pct(band)} band</text>
      <text x="34" y={bot + 16} className="dg-al">−{pct(band)} band</text>
      <polyline points={pts.map((p) => `${p.x},${p.y}`).join(" ")} className="dg-line" />
      {pts.filter((p) => p.reb).map((p, i) => <g key={i}><line x1={p.x} y1={p.y} x2={p.x} y2={120} className="dg-reb" /><circle cx={p.x} cy={120} r="4" className="dg-dot" /></g>)}
      <text x="30" y="220" className="dg-note">Illustrative path for a 2x long. Gold dots: a rebalance resets leverage to target.</text>
    </svg>
  );
}

function Flywheel() {
  const lo = pct(TIERS[TIERS.length - 1].fee), hi = pct(TIERS[0].fee);
  const k = (v: number) => (v >= 1e6 ? `${v / 1e6}M` : `${v / 1e3}k`);
  return (
    <svg viewBox="0 0 860 300" role="img" aria-label="Fee flywheel">
      <Defs />
      <Mod x={20} y={30} w={210} h={92} title="USERS" lines={["mint and redeem tokens", `pay ${lo}–${hi} each way`]} />
      <Mod x={325} y={30} w={210} h={92} title="TREASURY" lines={["receives fees in USDC", "split fixed on-chain"]} />
      <Mod x={630} y={30} w={210} h={92} title={`${FEE_SPLIT[0].pct}% · BUYBACK + BURN`} lines={[`buys ${BRAND.ticker} on the pool`, "burns it: supply goes down"]} tone="signal" />
      <Mod x={325} y={170} w={210} h={92} title={`${FEE_SPLIT[1].pct}% · RESERVE`} lines={["held in USDC", "covers tracking incidents"]} />
      <Mod x={630} y={170} w={210} h={92} title={`${BRAND.ticker} HOLDERS`} lines={["higher tier, lower fee", `3x from ${k(TIERS[1].hold)} ${BRAND.ticker}`]} tone="amber" />
      <Arrow x1={230} y1={76} x2={323} y2={76} label="fees" />
      <Arrow x1={535} y1={76} x2={628} y2={76} label={`${FEE_SPLIT[0].pct}%`} />
      <Arrow x1={430} y1={122} x2={430} y2={168} />
      <text x={438} y={150} className="dg-al">{FEE_SPLIT[1].pct}%</text>
      <Arrow x1={735} y1={122} x2={735} y2={168} dashed />
      <text x={743} y={150} className="dg-al is-amber">scarcer {BRAND.ticker}</text>
      <path d="M735 262 V284 H125 V126" fill="none" className="dg-ar is-dash" markerEnd="url(#dg-head)" />
      <text x={135} y={278} className="dg-al is-amber">lower fees bring more use</text>
      {/* Flow dots: decorative, hidden under prefers-reduced-motion (sky-docs.css). */}
      <g className="dg-flow" aria-hidden="true">
        {[
          { d: "M230 76 H323", dur: 2.4, b: 0 },
          { d: "M535 76 H628", dur: 2.4, b: 0.8 },
          { d: "M430 122 V168", dur: 1.6, b: 1.2 },
          { d: "M735 122 V168", dur: 1.6, b: 1.8 },
          { d: "M735 262 V284 H125 V126", dur: 5.2, b: 2.4 },
        ].map((f, i) => (
          <circle key={i} r="3.2" className="dg-flow-dot">
            <animateMotion dur={`${f.dur}s`} begin={`${f.b}s`} repeatCount="indefinite" path={f.d} />
          </circle>
        ))}
      </g>
    </svg>
  );
}

export function Diagram({ kind, caption }: { kind: DiagramKind; caption?: string }) {
  return (
    <figure className="dc-diagram">
      <div className="dc-diagram-in">
        {kind === "backing" ? <Backing /> : kind === "trust" ? <Trust /> : kind === "gap-timeline" ? <GapTimeline /> : kind === "fee-split" ? <FeeSplit /> : kind === "flywheel" ? <Flywheel /> : <Rebalance />}
      </div>
      {caption ? <figcaption><Inline text={caption} /></figcaption> : null}
    </figure>
  );
}
