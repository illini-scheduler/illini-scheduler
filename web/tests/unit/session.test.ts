import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteMyReview, finishSignIn, loadMyData, PERSONAL_COLUMN, readSession, readToken, saveSession, SESSION_KEY, signOut, startSignIn } from "@/lib/session";

// The sign-in kept for one tab (#379, D105): read from the token, dropped when it expires, cleared on sign out.
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const token = (claims: Record<string, unknown>) => `${b64({ alg: "HS256" })}.${b64(claims)}.sig`;
const EXP = 2_000_000_000; // 2033, in seconds

let store: Record<string, string>;
let events: number;
beforeEach(() => {
  store = {};
  events = 0;
  vi.stubGlobal("window", {
    sessionStorage: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => (store[k] = v), removeItem: (k: string) => delete store[k] },
    dispatchEvent: () => void events++,
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("readToken", () => {
  it("reads the email and expiry from a Supabase access token", () => {
    expect(readToken(token({ email: "netid2@illinois.edu", exp: EXP }))).toEqual({ email: "netid2@illinois.edu", expires: EXP * 1000 });
  });
  it("gives null for anything else", () => {
    for (const t of ["test-token", "a.b.c", token({ exp: EXP }), token({ email: "x@illinois.edu" })]) expect(readToken(t), t).toBeNull();
  });
});

describe("the session", () => {
  it("is kept for the tab, announced, and read back until it expires", () => {
    const s = saveSession(token({ email: "netid2@illinois.edu", exp: EXP }));
    expect(s?.email).toBe("netid2@illinois.edu");
    expect(Object.keys(store)).toEqual([SESSION_KEY]);
    expect(events).toBe(1);
    expect(readSession(EXP * 1000 - 1)?.email).toBe("netid2@illinois.edu");
    expect(readSession(EXP * 1000)).toBeNull();
    expect(store[SESSION_KEY]).toBeUndefined(); // an expired one is removed
  });

  it("isn't kept when the token can't be read", () => {
    expect(saveSession("test-token")).toBeNull();
    expect(store).toEqual({});
  });

  it("signs out through the API, and forgets it here even when the API can't be reached", async () => {
    const t = token({ email: "netid2@illinois.edu", exp: EXP });
    saveSession(t);
    const fetcher = vi.fn(async () => new Response('{"status":"signed_out"}'));
    expect(await signOut(fetcher as unknown as typeof fetch)).toBe(true);
    expect(fetcher).toHaveBeenCalledWith(expect.stringMatching(/\/v1\/me\/signout$/), { method: "POST", headers: { Authorization: `Bearer ${t}` } });
    expect(store).toEqual({});
    saveSession(t);
    expect(await signOut((async () => Promise.reject(new Error("down"))) as unknown as typeof fetch)).toBe(false);
    expect(store).toEqual({});
  });
});

describe("the sign-in check", () => {
  it("accepts only the check this tab started, once", () => {
    const c = startSignIn();
    expect(c).toMatch(/^[0-9a-f]{32}$/);
    expect(startSignIn()).not.toBe(c);
    const d = startSignIn();
    expect(finishSignIn("someone-elses")).toBe(false);
    expect(finishSignIn(d)).toBe(false); // used up by the wrong one
    const e = startSignIn();
    expect(finishSignIn(e)).toBe(true);
    expect(finishSignIn(e)).toBe(false);
    expect(finishSignIn(null)).toBe(false);
  });
});

describe("the API calls", () => {
  it("send the token, and forget the sign-in when the API says it's no good", async () => {
    saveSession(token({ email: "netid2@illinois.edu", exp: EXP }));
    const ok = await loadMyData("t", (async () => new Response('{"email":"a","reviewer":"b","reviews":[],"reports":[],"deletions":[],"columns":{}}')) as unknown as typeof fetch);
    expect(ok.ok).toBe(true);
    const gone = await deleteMyReview("t", "id", (async () => new Response('{"error":{"message":"Your sign-in has expired."}}', { status: 401 })) as unknown as typeof fetch);
    expect(gone).toEqual({ ok: false, message: "Your sign-in has expired.", signIn: true });
    expect(store).toEqual({});
  });
});

describe("PERSONAL_COLUMN", () => {
  it("flags columns that would say who someone is, and not the review tables' own", () => {
    for (const c of ["email", "user_email", "full_name", "netid", "ip_address", "phone"]) expect(PERSONAL_COLUMN.test(c), c).toBe(true);
    for (const c of ["reviewer", "reporter", "professor", "number", "public_id", "comment", "status_reason", "moderated_at"]) expect(PERSONAL_COLUMN.test(c), c).toBe(false);
  });
});
