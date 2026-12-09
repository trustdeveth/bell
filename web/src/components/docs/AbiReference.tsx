// Function / event / error reference generated from the contract ABI (src/lib/contracts/abi.ts, written by the CONTRACTS build).
// Server component: the ABI never ships to the browser.

import { EVENT_TOPICS, FACTORY_ABI, ORACLE_ABI, SELECTORS, TOKEN_ABI, TREASURY_ABI } from "@/lib/contracts/abi";

type Param = { name: string; type: string; internalType?: string; indexed?: boolean; components?: readonly Param[] };
type Item = { type: string; name?: string; inputs?: readonly Param[]; outputs?: readonly Param[]; stateMutability?: string };

const SRC = [
  { name: "BellFactory", blurb: "Creates token variants, mints and redeems at NAV, reads the caller's $BELL tier (fee and max leverage), holds the redemption buffer.", abi: FACTORY_ABI as readonly Item[], sel: SELECTORS.BellFactory as Record<string, string>, topics: EVENT_TOPICS.BellFactory as Record<string, string> },
  { name: "NavOracle", blurb: "Keeper-posted NAV with step and age limits, the per-market guard flag, and the timelocked force-set.", abi: ORACLE_ABI as readonly Item[], sel: SELECTORS.NavOracle as Record<string, string>, topics: EVENT_TOPICS.NavOracle as Record<string, string> },
  { name: "BellToken", blurb: "One per variant (e.g. bNVDA3). ERC-20 plus immutable market metadata. Standard ERC-20 functions are not repeated here.", abi: TOKEN_ABI as readonly Item[], sel: SELECTORS.BellToken as Record<string, string>, topics: EVENT_TOPICS.BellToken as Record<string, string> },
  { name: "Treasury", blurb: "Receives fees and splits them into buyback and reserve balances, withdrawn by pull.", abi: TREASURY_ABI as readonly Item[], sel: SELECTORS.Treasury as Record<string, string>, topics: EVENT_TOPICS.Treasury as Record<string, string> },
];

/** Inherited plumbing that is not part of the BELL surface. */
const HIDE = new Set(["acceptOwnership", "renounceOwnership", "transferOwnership", "owner", "pendingOwner", "OwnershipTransferStarted", "OwnershipTransferred", "allowance", "approve", "transfer", "transferFrom", "balanceOf", "totalSupply", "name", "symbol", "decimals", "Approval", "Transfer"]);

const canon = (p: Param): string => (p.type.startsWith("tuple") ? `(${(p.components ?? []).map(canon).join(",")})${p.type.slice(5)}` : p.type);
const shortType = (p: Param): string => (p.type.startsWith("tuple") ? (p.internalType?.replace(/^struct\s+/, "").split(".").pop() ?? "tuple") + p.type.slice(5) : p.type);
const sig = (it: Item) => `${it.name}(${(it.inputs ?? []).map(canon).join(",")})`;
const params = (ps: readonly Param[] | undefined, ev = false) =>
  (ps ?? []).map((p) => `${shortType(p)}${ev && p.indexed ? " indexed" : ""}${p.name ? ` ${p.name}` : ""}`).join(", ");

function access(contract: string, name: string, mut: string): string {
  if (mut === "view" || mut === "pure") return "read";
  if (["postNav", "postNavs", "sweepBuffer"].includes(name)) return "keeper";
  if (name === "setGuard") return "keeper · guardian (trip only)";
  if (["proposeForceNav", "executeForceNav", "cancelForceNav"].includes(name)) return "guardian · 1 h timelock";
  if (name === "setMintPaused") return "owner · guardian (pause only)";
  if (name === "claimBuyback") return "buyback payee";
  if (name === "claimReserve") return "reserve payee";
  if (name === "initNav" || name === "recordFee" || (contract === "BellToken" && (name === "mint" || name === "burn"))) return "factory only";
  if (/^(set|create)/.test(name)) return "owner";
  return mut === "payable" ? "anyone · payable" : "anyone";
}

function FnTable({ c, list, title }: { c: (typeof SRC)[number]; list: Item[]; title: string }) {
  if (!list.length) return null;
  return (
    <figure className="dc-tablefig">
      <div className="k-table-wrap">
        <table className="k-table dc-table dc-abi">
          <thead><tr><th>{title}</th><th>Returns</th><th className="r">Access · selector</th></tr></thead>
          <tbody>
            {list.map((f) => (
              <tr key={sig(f)}>
                <td><code className="dc-abi-fn"><b>{f.name}</b>({params(f.inputs)})</code></td>
                <td><code className="dc-abi-ret">{params(f.outputs) || "—"}</code></td>
                <td className="r"><span className="dc-abi-acc">{access(c.name, f.name!, f.stateMutability ?? "")}</span><code className="dc-abi-sel">0x{c.sel[sig(f)] ?? "—"}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

export default function AbiReference() {
  return (
    <div className="dc-abiref">
      {SRC.map((c) => {
        const items = c.abi.filter((x) => x.name && !HIDE.has(x.name));
        const fns = items.filter((x) => x.type === "function");
        const isRead = (f: Item) => f.stateMutability === "view" || f.stateMutability === "pure";
        const writes = fns.filter((f) => !isRead(f));
        const reads = fns.filter((f) => isRead(f) && !/^[A-Z0-9_]+$/.test(f.name!));
        const consts = fns.filter((f) => /^[A-Z0-9_]+$/.test(f.name!));
        const events = items.filter((x) => x.type === "event");
        const errors = items.filter((x) => x.type === "error");
        return (
          <section key={c.name} className="dc-abi-c" id={`abi-${c.name.toLowerCase()}`}>
            <div className="dc-abi-h">
              <b className="num">{c.name}</b>
              <span>{c.blurb}</span>
            </div>
            <FnTable c={c} list={writes} title="Write" />
            <FnTable c={c} list={reads} title="Read" />
            {consts.length ? (
              <p className="dc-abi-consts"><span>Constants</span>{consts.map((f) => <code key={f.name}>{f.name}</code>)}</p>
            ) : null}
            {events.length ? (
              <figure className="dc-tablefig">
                <div className="k-table-wrap">
                  <table className="k-table dc-table dc-abi">
                    <thead><tr><th>Event</th><th className="r">topic0</th></tr></thead>
                    <tbody>
                      {events.map((e) => (
                        <tr key={sig(e)}>
                          <td><code className="dc-abi-fn"><b>{e.name}</b>({params(e.inputs, true)})</code></td>
                          <td className="r"><code className="dc-abi-sel" title={c.topics[sig(e)]}>{(c.topics[sig(e)] ?? "—").slice(0, 10)}…</code></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </figure>
            ) : null}
            {errors.length ? (
              <p className="dc-abi-consts"><span>Errors</span>{errors.map((e) => <code key={sig(e)}>{e.name}{e.inputs?.length ? `(${params(e.inputs)})` : ""}</code>)}</p>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
