import { BRAND } from "@/lib/brand";
import { CONTRACT_ROWS } from "./content/numbers";
import { Inline } from "./Inline";

/** Contract / role / address table. Addresses come from CONTRACTS in brand.ts; empty = "Published at deployment". */
export default function Addresses() {
  return (
    <figure className="dc-tablefig">
      <div className="k-table-wrap">
        <table className="k-table dc-table dc-addr">
          <thead><tr><th>Contract</th><th>Role</th><th>Address</th></tr></thead>
          <tbody>
            {CONTRACT_ROWS.map(([name, role, addr]) => {
              const raw = addr.startsWith("`") ? addr.slice(1, -1) : "";
              const derived = addr === "Deployed by BellFactory";
              return (
                <tr key={name}>
                  <td><b className="dc-addr-n">{name}</b></td>
                  <td><Inline text={role} /></td>
                  <td>
                    {raw ? (
                      <a className="dc-link num" href={`${BRAND.explorer}/address/${raw}`} target="_blank" rel="noreferrer noopener">{raw}</a>
                    ) : derived ? (
                      <span className="dc-addr-pending is-derived">{addr}</span>
                    ) : (
                      <span className="dc-addr-pending"><i className="lamp" aria-hidden="true" /><Inline text={addr} /></span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <figcaption>Chain: {BRAND.chain} ({BRAND.chainId}). Verify every address on the <a className="dc-link" href={BRAND.explorer} target="_blank" rel="noreferrer noopener">{BRAND.chain} explorer</a> before you sign.</figcaption>
    </figure>
  );
}
