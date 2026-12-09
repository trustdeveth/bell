import Link from "next/link";
import BellMark from "@/components/brand/BellMark";
import "@/styles/status-page.css";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="sp">
      <BellMark size={72} />
      <p className="sp-k">404</p>
      <h1>This page rang out.</h1>
      <p className="sp-s">The link is old or mistyped. The markets are still open.</p>
      <div className="sp-a">
        <Link className="sp-btn is-p" href="/app">Open the app</Link>
        <Link className="sp-btn" href="/">Home</Link>
        <Link className="sp-btn" href="/docs">Docs</Link>
      </div>
    </main>
  );
}
