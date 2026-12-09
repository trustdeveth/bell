import { BRAND } from "@/lib/brand";

/** Round X (Twitter) icon link for the headers. Inherits the header's text colour, so it follows day/night themes. */
export default function XLink({ className = "" }: { className?: string }) {
  const href = BRAND.links.x;
  if (!href) return null;
  const handle = href.replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//, "@");
  return (
    <a className={`bx-x${className ? ` ${className}` : ""}`} href={href} target="_blank" rel="noopener noreferrer" aria-label={`${BRAND.project} on X (${handle})`} title={`${handle} on X`}>
      <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
        <path fill="currentColor" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    </a>
  );
}
