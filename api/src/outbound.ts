// A cap on live reads of other sites across every running instance of the API (#467, D149.3): each read of Course
// Explorer or MTD first takes a slot from public.take_outbound, a per-minute counter in the database. The per-address
// limit (10 a minute) stops one caller; this stops many callers together from getting the project blocked.

/** Live reads allowed a minute across every instance, by site. */
export const OUTBOUND_PER_MINUTE = { course_explorer: 30, mtd: 12 } as const;
export type OutboundKind = keyof typeof OUTBOUND_PER_MINUTE;

/**
 * `take(kind, perMinute)`: true when a read may go ahead. When the database can't be reached it answers true, so the
 * live checks keep working on the per-instance limits alone; a database outage shouldn't also stop seat checks.
 */
export function outboundCap(projectUrl: string, serviceKey: string, fetcher: typeof fetch = fetch): (kind: OutboundKind, perMinute: number) => Promise<boolean> {
  const base = projectUrl.replace(/\/+$/, "");
  const headers: Record<string, string> = { apikey: serviceKey, "Content-Type": "application/json" };
  if (serviceKey.startsWith("eyJ")) headers.Authorization = `Bearer ${serviceKey}`;
  return async (kind, perMinute) => {
    try {
      const res = await fetcher(`${base}/rest/v1/rpc/take_outbound`, { method: "POST", headers, body: JSON.stringify({ kind, per_minute: perMinute }) });
      if (!res.ok) return true;
      return (await res.json()) !== false;
    } catch {
      return true;
    }
  };
}
