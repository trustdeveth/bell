"use client";

import { useEffect } from "react";
import BellMark from "@/components/brand/BellMark";
import "@/styles/status-page.css";

export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="sp">
      <BellMark size={72} />
      <p className="sp-k">Something went wrong</p>
      <h1>We couldn&rsquo;t load this page.</h1>
      <p className="sp-s">No transaction was sent. Try again; if it keeps happening, reload the page.{error.digest ? ` Ref ${error.digest}.` : ""}</p>
      <div className="sp-a">
        <button type="button" className="sp-btn is-p" onClick={reset}>Try again</button>
        <a className="sp-btn" href="/">Home</a>
      </div>
    </main>
  );
}
