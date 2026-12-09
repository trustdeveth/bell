// Tiny SVG sparkline with a baseline at the first value (NAV paths start at 1).
export default function Spark({ data, w = 160, h = 44, tone }: { data: number[]; w?: number; h?: number; tone?: "up" | "down" | "muted" }) {
  if (data.length < 2) return <svg className="a1-spark is-empty" width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true"><line x1="0" x2={w} y1={h / 2} y2={h / 2} /></svg>;
  const lo = Math.min(...data), hi = Math.max(...data);
  const span = hi - lo || 1;
  const x = (i: number) => (i / (data.length - 1)) * w;
  const y = (v: number) => 3 + (1 - (v - lo) / span) * (h - 6);
  const d = data.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const t = tone ?? (data[data.length - 1] >= data[0] ? "up" : "down");
  return (
    <svg className={`a1-spark is-${t}`} width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <line className="a1-spark-base" x1="0" x2={w} y1={y(data[0])} y2={y(data[0])} />
      <path d={`${d}L${w},${h}L0,${h}Z`} className="a1-spark-fill" />
      <path d={d} className="a1-spark-line" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
