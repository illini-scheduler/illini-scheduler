/**
 * At most `limit` requests per `periodMs` from each address, counted in this instance's memory. Every running instance
 * counts on its own, so it's a guard against a script calling in a loop, not an exact quota. At `maxKeys` addresses
 * the expired ones are dropped first, then the half with the fewest requests, so a flood of new addresses can't reset
 * the count of an address that's calling a lot.
 */
export function memoryLimiter(limit = 60, periodMs = 60_000, now: () => number = Date.now, maxKeys = 10_000): (key: string) => boolean {
  const seen = new Map<string, { start: number; n: number }>();
  return (key) => {
    const t = now();
    let e = seen.get(key);
    if (!e || t - e.start >= periodMs) {
      seen.delete(key);
      if (seen.size >= maxKeys) {
        for (const [k, v] of seen) if (t - v.start >= periodMs) seen.delete(k);
        // still full: drop the half with the fewest requests in one pass, so a flood costs one sort per maxKeys / 2
        if (seen.size >= maxKeys) for (const [k] of [...seen].sort((a, b) => a[1].n - b[1].n).slice(0, Math.ceil(seen.size / 2))) seen.delete(k);
      }
      e = { start: t, n: 0 };
      seen.set(key, e);
    }
    e.n += 1;
    return e.n <= limit;
  };
}
