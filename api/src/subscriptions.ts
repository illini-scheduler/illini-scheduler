// What the alert server (docs/PUSH.md, #91) accepts at POST /subscriptions, checked before anything is stored or sent
// (#277). The server later POSTs to `endpoint`, so it must be a browser's push service and nothing else: any other
// URL would let a caller make the server send requests where they choose.

/**
 * The push services browsers use, by host, from each one's own documentation (read 2026-11-29). A leading "*." allows
 * any subdomain.
 * - Chrome and other Chromium browsers: fcm.googleapis.com (developer.chrome.com/blog/web-push-interop-wins)
 * - Firefox: updates.push.services.mozilla.com (mozilla-services.github.io/autopush-rs)
 * - Safari: *.push.apple.com (developer.apple.com, "Sending web push notifications in web apps and browsers")
 * - Edge: *.notify.windows.com (learn.microsoft.com, Windows Push Notification Services)
 */
export const PUSH_HOSTS = ["fcm.googleapis.com", "updates.push.services.mozilla.com", "*.push.apple.com", "*.notify.windows.com"];

/** The most sections one subscription may ask about: the site's own limit on watched sections (web/lib/watch.ts). */
export const MAX_SECTIONS = 40;
const MAX_ENDPOINT = 2048;
const SECTION = /^\d{4}-(sp|su|fa|wi)\.\d{5}$/; // term.CRN, "2027-sp.31152"

export type Subscription = { endpoint: string; keys: { p256dh: string; auth: string }; sections: string[] };
export type Checked = { ok: true; value: Subscription } | { ok: false; status: 400; message: string };

const fail = (message: string): Checked => ({ ok: false, status: 400, message });

export function allowedHost(host: string): boolean {
  const h = host.toLowerCase();
  return PUSH_HOSTS.some((p) => (p.startsWith("*.") ? h.endsWith(p.slice(1)) && h.length > p.length - 1 : h === p));
}

/** Bytes in a base64url string (RFC 8291 sends the keys this way), or -1 when it isn't base64url. */
function base64urlBytes(s: string): number {
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(s)) return -1;
  const n = s.replace(/=+$/, "").length;
  return n % 4 === 1 ? -1 : Math.floor((n * 3) / 4);
}

/** The body of POST /subscriptions, or why it's refused. */
export function checkSubscription(body: unknown): Checked {
  if (typeof body !== "object" || body === null) return fail("The body must be a JSON object with endpoint, keys and sections.");
  const { endpoint, keys, sections } = body as Record<string, unknown>;
  if (typeof endpoint !== "string" || endpoint.length > MAX_ENDPOINT) return fail("endpoint must be your browser's push subscription URL.");
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return fail("endpoint must be your browser's push subscription URL.");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return fail("endpoint must be an https URL with no port or credentials.");
  if (!allowedHost(url.hostname)) return fail(`endpoint must be on a browser's push service (${PUSH_HOSTS.join(", ")}).`);
  const k = (keys ?? {}) as Record<string, unknown>;
  // RFC 8291: p256dh is an uncompressed P-256 public key (65 bytes), auth a 16-byte secret
  if (typeof k.p256dh !== "string" || base64urlBytes(k.p256dh) !== 65) return fail("keys.p256dh must be the subscription's 65-byte public key, base64url.");
  if (typeof k.auth !== "string" || base64urlBytes(k.auth) !== 16) return fail("keys.auth must be the subscription's 16-byte secret, base64url.");
  if (!Array.isArray(sections)) return fail("sections must be a list of term.CRN, like 2027-sp.31152.");
  if (sections.length > MAX_SECTIONS) return fail(`At most ${MAX_SECTIONS} sections per subscription.`);
  const bad = sections.find((s) => typeof s !== "string" || !SECTION.test(s));
  if (bad !== undefined) return fail(`sections must be term.CRN, like 2027-sp.31152 (not ${JSON.stringify(bad)}).`);
  return { ok: true, value: { endpoint, keys: { p256dh: k.p256dh, auth: k.auth }, sections: [...new Set(sections as string[])] } };
}
