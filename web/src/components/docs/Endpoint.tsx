"use client";

import { useEffect, useState } from "react";
import { Highlight } from "./Inline";
import { CopyButton } from "./CodeBlock";

type Props = {
  method: "GET" | "POST";
  path: string;
  desc: string;
  params?: { name: string; type: string; desc: string }[];
  cache?: string;
  type: string;
  tryPath?: string;
};

/** Trim long arrays so a live response stays readable. */
function trimJson(v: unknown, depth = 0): unknown {
  if (Array.isArray(v)) {
    const head = v.slice(0, depth === 0 ? 3 : 4).map((x) => trimJson(x, depth + 1));
    return v.length > head.length ? [...head, `… ${v.length - head.length} more`] : head;
  }
  if (v && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) o[k] = trimJson(x, depth + 1);
    return o;
  }
  return v;
}

export default function Endpoint({ method, path, desc, params, cache, type, tryPath }: Props) {
  const [origin, setOrigin] = useState("");
  const [res, setRes] = useState<{ status: number; ms: number; body: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setOrigin(window.location.origin); }, []);

  const curl = `curl -s "${origin}${path}"`;

  const run = async () => {
    if (!tryPath) return;
    setBusy(true);
    const t0 = performance.now();
    try {
      const r = await fetch(tryPath, { cache: "no-store" });
      const text = await r.text();
      let body = text;
      try { body = JSON.stringify(trimJson(JSON.parse(text)), null, 2); } catch { /* not json */ }
      setRes({ status: r.status, ms: Math.round(performance.now() - t0), body });
    } catch {
      setRes({ status: 0, ms: Math.round(performance.now() - t0), body: "Request failed: route unavailable." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="dc-ep">
      <div className="dc-ep-head">
        <span className={`dc-ep-m is-${method.toLowerCase()}`}>{method}</span>
        <code className="dc-ep-path">{path}</code>
        {cache ? <span className="dc-ep-cache">cache {cache}</span> : null}
      </div>
      <p className="dc-ep-desc">{desc}</p>
      {params?.length ? (
        <div className="dc-ep-params">
          {params.map((x) => (
            <div key={x.name} className="dc-ep-param">
              <code>{x.name}</code>
              <span className="dc-ep-pt">{x.type}</span>
              <span className="dc-ep-pd">{x.desc}</span>
            </div>
          ))}
        </div>
      ) : null}
      <div className="dc-ep-grid">
        <div className="dc-ep-pane">
          <div className="dc-ep-bar"><span>Request</span><CopyButton text={curl} /></div>
          <pre><code><Highlight src={curl} lang="bash" /></code></pre>
          <div className="dc-ep-bar"><span>Response type</span><CopyButton text={type} /></div>
          <pre><code><Highlight src={type} lang="ts" /></code></pre>
        </div>
        {tryPath ? (
          <div className="dc-ep-pane dc-ep-live">
            <div className="dc-ep-bar">
              <span>Live response</span>
              {res ? <span className={`dc-ep-status${res.status >= 200 && res.status < 300 ? " ok" : ""}`}>{res.status || "—"} · {res.ms} ms</span> : null}
              <button type="button" className="dc-ep-try" onClick={run} disabled={busy}>{busy ? "Sending…" : res ? "Send again" : "Send request"}</button>
            </div>
            <pre className="dc-ep-out"><code>{res ? <Highlight src={res.body} lang="json" /> : <span className="dc-ep-hint">GET {tryPath}{"\n"}Press "Send request" to call the route from this page.</span>}</code></pre>
          </div>
        ) : null}
      </div>
    </div>
  );
}
