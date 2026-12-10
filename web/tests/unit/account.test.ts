import { describe, expect, it } from "vitest";
import { fingerprint, mergeMine, mergePlans, mergeSnapshots, retryDelay, snapshot, syncNow } from "@/lib/account";
import { CART_KEY } from "@/lib/cart";
import { EMPTY, MYCOURSES_KEY, type MyState } from "@/lib/mycourses";
import { MAX_PLANS, PLANS_KEY, type Plan, type Plans } from "@/lib/plans";
import { PREFS_KEY } from "@/lib/prefs";
import { ABOUT_YOU_KEY } from "@/lib/restrictions";
import { checkSaved, SYNC_KEYS, type Snapshot } from "@/lib/saved";
import { WEIGHTS_KEY } from "@/lib/weights";

const plan = (id: string, name: string, cart: string, prefs: string | null = null): Plan => ({ id, name, cart, prefs });
const plans = (active: string, ...list: Plan[]): Plans => ({ active, plans: list });

/** A Storage over a Map, like the browser's. */
function memory(init: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

describe("what an account keeps (#153)", () => {
  it("is the keys the modules write, and never where you live", () => {
    expect([...SYNC_KEYS].sort()).toEqual([PLANS_KEY, CART_KEY, PREFS_KEY, MYCOURSES_KEY, ABOUT_YOU_KEY, WEIGHTS_KEY].sort());
  });

  it("takes only those keys, as strings", () => {
    expect(checkSaved({ data: { [PLANS_KEY]: "{}" } })).toEqual({ ok: true, data: { [PLANS_KEY]: "{}" } });
    expect(checkSaved({ data: { "illini-scheduler:home:v1": "{}" } }).ok).toBe(false);
    expect(checkSaved({ data: { [PLANS_KEY]: 1 } }).ok).toBe(false);
    expect(checkSaved({ data: [] }).ok).toBe(false);
    expect(checkSaved(null).ok).toBe(false);
  });
});

describe("merging this browser's plans into an account", () => {
  it("takes the browser's into an empty account, and the account's into an empty browser", () => {
    const mine = plans("p1", plan("p1", "Plan A", "CS124"));
    const empty = plans("p1", plan("p1", "Plan A", ""));
    expect(mergePlans(empty, mine).plans).toEqual(mine);
    expect(mergePlans(mine, empty).plans).toEqual(mine);
  });

  it("keeps a plan with the same courses once, and brings one with the same name and other courses in as (this device)", () => {
    const server = plans("p2", plan("p1", "Plan A", "CS124"), plan("p2", "Spring", "MATH231"));
    const local = plans("p1", plan("p1", "Plan A", "CS124"), plan("p2", "Spring", "STAT100"), plan("p3", "Easy", "PSYC100"));
    const { plans: out, dropped } = mergePlans(server, local);
    expect(out.active).toBe("p2");
    expect(out.plans.map((p) => [p.name, p.cart])).toEqual([
      ["Plan A", "CS124"],
      ["Spring", "MATH231"],
      ["Spring (this device)", "STAT100"],
      ["Easy", "PSYC100"],
    ]);
    expect(new Set(out.plans.map((p) => p.id)).size).toBe(4);
    expect(dropped).toBe(0);
  });

  it("stays within the 10-plan cap, the account's first, and counts what didn't fit", () => {
    const server = plans("s0", ...Array.from({ length: 8 }, (_, i) => plan(`s${i}`, `Server ${i}`, `CS${100 + i}`)));
    const local = plans("l0", ...Array.from({ length: 4 }, (_, i) => plan(`l${i}`, `Local ${i}`, `MATH${200 + i}`)));
    const { plans: out, dropped } = mergePlans(server, local);
    expect(out.plans).toHaveLength(MAX_PLANS);
    expect(out.plans.slice(0, 8)).toEqual(server.plans);
    expect(dropped).toBe(2);
  });

  it("merges the same way twice without adding anything", () => {
    const server = plans("p1", plan("p1", "Plan A", "CS124"));
    const local = plans("p1", plan("p1", "Plan A", "CS128"));
    const once = mergePlans(server, local).plans;
    expect(mergePlans(once, once).plans).toEqual(once);
  });
});

describe("merging My courses", () => {
  const st = (o: Partial<MyState>): MyState => ({ ...EMPTY, ...o });
  it("keeps every course from both, the account's status for one in both, and the account's major", () => {
    const server = st({ program: "cs-bs", courses: [{ s: "CS", n: "124", status: "done" }] });
    const local = st({ program: "math-bs", courses: [{ s: "CS", n: "124", status: "in_progress" }, { s: "MATH", n: "231", status: "done" }], minors: ["stat-minor"] });
    const out = mergeMine(server, local);
    expect(out.courses).toEqual([
      { s: "CS", n: "124", status: "done" },
      { s: "MATH", n: "231", status: "done" },
    ]);
    expect(out.program).toBe("cs-bs");
    expect(out.minors).toEqual(["stat-minor"]);
    expect(mergeMine(EMPTY, local)).toEqual(local);
  });
});

describe("syncing with the account", () => {
  const LOCAL = { [PLANS_KEY]: JSON.stringify(plans("p1", plan("p1", "Plan A", "CS124"))), [CART_KEY]: "CS124" };

  /** GET and PUT /v1/me/saved over a variable, with the requests made. */
  function account(start: { data: Snapshot; updated_at: string } | null) {
    let saved = start;
    let n = 0;
    const calls: string[] = [];
    const fetcher = (async (_url: string, init?: RequestInit) => {
      calls.push(init?.method ?? "GET");
      if (init?.method === "PUT") {
        saved = { data: (JSON.parse(String(init.body)) as { data: Snapshot }).data, updated_at: `t${++n}` };
        return new Response(JSON.stringify({ updated_at: saved.updated_at }));
      }
      return new Response(JSON.stringify(saved ?? { data: null, updated_at: null }));
    }) as unknown as typeof fetch;
    return { fetcher, calls, get: () => saved };
  }

  it("uploads this browser's copy to an empty account, then does nothing while neither changes", async () => {
    const acct = account(null);
    const store = memory(LOCAL);
    const tab = memory();
    expect(await syncNow("t", { fetcher: acct.fetcher, store, tab })).toMatchObject({ ok: true, at: "t1" });
    expect(acct.get()?.data[CART_KEY]).toBe("CS124");
    acct.calls.length = 0;
    await syncNow("t", { fetcher: acct.fetcher, store, tab });
    expect(acct.calls).toEqual(["GET"]);
  });

  it("brings an account's plans to a second device, and its change back to the first", async () => {
    const acct = account(null);
    const first = { store: memory(LOCAL), tab: memory() };
    await syncNow("t", { fetcher: acct.fetcher, ...first });
    const second = { store: memory(), tab: memory() };
    await syncNow("t", { fetcher: acct.fetcher, ...second });
    expect(second.store.getItem(CART_KEY)).toBe("CS124");
    // the second device adds a course; the first picks it up and keeps nothing extra
    second.store.setItem(CART_KEY, "CS124,MATH231");
    await syncNow("t", { fetcher: acct.fetcher, ...second });
    await syncNow("t", { fetcher: acct.fetcher, ...first });
    expect(first.store.getItem(CART_KEY)).toBe("CS124,MATH231");
    expect((JSON.parse(first.store.getItem(PLANS_KEY)!) as Plans).plans).toHaveLength(1);
  });

  it("merges when both changed since the last sync, keeping both", async () => {
    const acct = account(null);
    const a = { store: memory(LOCAL), tab: memory() };
    const b = { store: memory(), tab: memory() };
    await syncNow("t", { fetcher: acct.fetcher, ...a });
    await syncNow("t", { fetcher: acct.fetcher, ...b });
    a.store.setItem(CART_KEY, "CS124,STAT100");
    b.store.setItem(CART_KEY, "CS124,MATH231");
    await syncNow("t", { fetcher: acct.fetcher, ...b });
    await syncNow("t", { fetcher: acct.fetcher, ...a });
    const carts = (JSON.parse(a.store.getItem(PLANS_KEY)!) as Plans).plans.map((p) => p.cart);
    expect(carts).toEqual(["CS124,MATH231", "CS124,STAT100"]);
    expect(fingerprint(snapshot(a.store))).toBe(fingerprint(acct.get()!.data));
  });

  it("keeps the browser's copy when the account can't be reached", async () => {
    const down = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    const store = memory(LOCAL);
    const r = await syncNow("t", { fetcher: down, store, tab: memory() });
    expect(r.ok).toBe(false);
    expect(store.getItem(CART_KEY)).toBe("CS124");
  });

  it("merges snapshots with the account's settings first", () => {
    const { data } = mergeSnapshots({ [WEIGHTS_KEY]: "server" }, { [WEIGHTS_KEY]: "local", [ABOUT_YOU_KEY]: "local" });
    expect(data[WEIGHTS_KEY]).toBe("server");
    expect(data[ABOUT_YOU_KEY]).toBe("local");
  });
});

describe("after a failed sync", () => {
  it("waits 30 seconds, doubling to 10 minutes at most, and not at all after a success", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 50].map(retryDelay)).toEqual([0, 30_000, 60_000, 120_000, 240_000, 480_000, 600_000, 600_000]);
  });

  it("says when the sign-in is no good, so the tab stops trying", async () => {
    const refused = (async () => new Response(JSON.stringify({ error: { status: 401, message: "Sign in." } }), { status: 401 })) as unknown as typeof fetch;
    expect(await syncNow("t", { fetcher: refused, store: memory(), tab: memory() })).toMatchObject({ ok: false, signIn: true });
  });
});
