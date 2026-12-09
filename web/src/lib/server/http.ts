// Small JSON response helpers shared by every /api route.

export function ok<T extends object>(body: T, maxAgeS = 5): Response {
  return Response.json(body, {
    headers: { "Cache-Control": `public, max-age=0, s-maxage=${maxAgeS}, stale-while-revalidate=${maxAgeS * 2}` },
  });
}

export function fail(error: string, status = 500): Response {
  return Response.json({ ok: false, error }, { status, headers: { "Cache-Control": "no-store" } });
}

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : "unavailable");

/** Parse an integer query param, clamped to [min, max]. */
export function intParam(v: string | null, def: number, min: number, max: number) {
  const n = v == null || v === "" ? def : Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
}
