import { BELL_PATH, CLAPPER } from "@/components/brand/BellMark";

// App brand mark (SOLAR): the BELL silhouette knocked out of a low sun disc. Used by the app shell and wallet modal.
export default function Mark({ size = 30, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`as-mark ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 64 64">
        <defs>
          <radialGradient id="as-mark-sun" cx="38%" cy="30%" r="80%">
            <stop offset="0" stopColor="#ffd77a" />
            <stop offset=".55" stopColor="#ffb21a" />
            <stop offset="1" stopColor="#ff8a3d" />
          </radialGradient>
        </defs>
        <circle cx="32" cy="32" r="30" fill="url(#as-mark-sun)" />
        <g transform="translate(32 33) scale(.78) translate(-32 -32)" fill="#1a1206">
          <path d={BELL_PATH} />
          <circle {...CLAPPER} />
        </g>
      </svg>
    </span>
  );
}
