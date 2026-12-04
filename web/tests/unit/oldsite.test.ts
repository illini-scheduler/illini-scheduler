import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { OLD_SITE_HASH, OLD_SITE_KEYS, readOldSite, whatMoves } from "@/lib/oldsite";
import { MAX_PLANS } from "@/lib/plans";

// The old address (#334): tools/old-address.js runs on kamransingri.github.io's 404 page and lib/oldsite.ts reads what
// it passes on. These run the real script against a stand-in browser and read its redirect back.
const SCRIPT = readFileSync(path.join(__dirname, "..", "..", "..", "tools", "old-address.js"), "utf8");
const CART = "illini-scheduler:cart:v1";
const PLANS = "illini-scheduler:plans:v1";
const PREFS = "illini-scheduler:prefs:v1";
const MINE = "illini-scheduler:mycourses:v1";
const WATCH = "illini-scheduler:watch:v1";

type Old = { path: string; search?: string; hash?: string; saved?: Record<string, string>; now?: string; blocked?: boolean };

/** Where the old address sends this visitor, or null when the script leaves the page alone. */
function redirect({ path: pathname, search = "", hash = "", saved = {}, now = "2026-12-01", blocked = false }: Old): string | null {
  let to: string | null = null;
  const location = { pathname, search, hash, replace: (u: string) => void (to = u) };
  const localStorage = {
    getItem: (k: string) => {
      if (blocked) throw new Error("SecurityError");
      return saved[k] ?? null;
    },
  };
  const FakeDate = { now: () => Date.parse(now), UTC: Date.UTC };
  new Function("location", "localStorage", "Date", SCRIPT)(location, localStorage, FakeDate);
  return to;
}

const hashOf = (url: string) => url.slice(url.indexOf("#"));
const store = (o: Record<string, string>) => (k: string) => o[k] ?? null;
const plans = (...carts: string[]) => JSON.stringify({ active: "p1", plans: carts.map((cart, i) => ({ id: `p${i + 1}`, name: `Plan ${"ABCDEFGHIJKL"[i]}`, cart, prefs: null })) });

describe("the old address's redirect", () => {
  it("sends an old link to the same page, query and fragment, with what was saved", () => {
    const saved = { [CART]: "CS124!31152,MATH241", [MINE]: "c=CS124", "illini-scheduler:alerts:v1": "2027-sp.31152", "someone-else": "x" };
    const to = redirect({ path: "/illini-scheduler/course/CS/124/", search: "?t=2027-sp", hash: "#crn-31152", saved })!;
    expect(to.startsWith(`https://illini-scheduler.github.io/illini-scheduler/course/CS/124/?t=2027-sp${OLD_SITE_HASH}`)).toBe(true);
    expect(to).toMatch(/^[^#]*#old-site=[A-Za-z0-9_-]+$/); // base64url: nothing a URL changes
    expect(readOldSite(hashOf(to))).toEqual({ hash: "#crn-31152", saved: { [CART]: "CS124!31152,MATH241", [MINE]: "c=CS124" } });
  });

  it("keeps text that isn't ASCII, such as a plan's name", () => {
    const saved = { [PLANS]: plans("CS124").replace("Plan A", "Café plan ✓") };
    expect(readOldSite(hashOf(redirect({ path: "/illini-scheduler/schedule/", saved })!))?.saved[PLANS]).toContain("Café plan ✓");
  });

  it("only redirects when nothing was saved, storage is blocked, or it's 2027-06-01 or later", () => {
    const saved = { [CART]: "CS124" };
    expect(redirect({ path: "/illini-scheduler/opened/", hash: "#x" })).toBe("https://illini-scheduler.github.io/illini-scheduler/opened/#x");
    expect(redirect({ path: "/illini-scheduler/opened/", saved, blocked: true })).toBe("https://illini-scheduler.github.io/illini-scheduler/opened/");
    expect(redirect({ path: "/illini-scheduler/opened/", saved, now: "2027-06-01" })).toBe("https://illini-scheduler.github.io/illini-scheduler/opened/");
    expect(redirect({ path: "/illini-scheduler/opened/", saved, now: "2027-05-31T23:59:00Z" })).toContain(OLD_SITE_HASH);
  });

  it("handles the bare old address, and leaves the owner's own pages alone", () => {
    expect(redirect({ path: "/illini-scheduler" })).toBe("https://illini-scheduler.github.io/illini-scheduler/");
    expect(redirect({ path: "/illini-scheduler/" })).toBe("https://illini-scheduler.github.io/illini-scheduler/");
    expect(redirect({ path: "/projects/missing" })).toBeNull();
    expect(redirect({ path: "/illini-schedulerx/" })).toBeNull();
  });

  it("passes on the same keys this site reads back", () => {
    const listed = [...SCRIPT.matchAll(/^\s+"(illini-[^"]+)",\r?$/gm)].map((m) => m[1]);
    expect(listed).toEqual([...OLD_SITE_KEYS]);
  });
});

describe("reading what the old address passed on", () => {
  const encode = (o: unknown) => OLD_SITE_HASH + btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

  it("ignores other fragments and anything it can't read", () => {
    expect(readOldSite("")).toBeNull();
    expect(readOldSite("#crn-31152")).toBeNull();
    expect(readOldSite(OLD_SITE_HASH + "%%%")).toBeNull();
    expect(readOldSite(encode({ v: 2, h: "", k: { [CART]: "CS124" } }))).toBeNull();
    expect(readOldSite(encode([1, 2]))).toBeNull();
  });

  it("keeps only the keys it knows, as strings, and only a fragment of the link's own", () => {
    const got = readOldSite(encode({ v: 1, h: `${OLD_SITE_HASH}loop`, k: { [CART]: "CS124", [MINE]: "", "illini-scheduler:alerts:v1": "x", other: "y" } }));
    expect(got).toEqual({ hash: "", saved: { [CART]: "CS124" } });
    // the watch list the old address still sends is dropped: the site has none since #409
    expect(readOldSite(encode({ v: 1, h: "", k: { [WATCH]: "2027-sp.CS124.AL1.31152" } }))?.saved).toEqual({});
    expect(readOldSite(encode({ v: 1, h: "prof-x", k: {} }))).toEqual({ hash: "", saved: {} });
  });
});

describe("what bringing it over changes", () => {
  const saved = { [CART]: "CS124", [PREFS]: "e=600", [PLANS]: plans("CS124", "MATH241"), [MINE]: "c=CS124" };

  it("fills an empty browser with all of it", () => {
    expect(whatMoves(saved, store({}))).toEqual({ keys: [MINE, CART, PREFS, PLANS], plans: [] });
  });

  it("never replaces something saved here", () => {
    expect(whatMoves(saved, store({ [MINE]: "c=STAT107" })).keys).toEqual([CART, PREFS, PLANS]);
  });

  it("brings the schedule over whole when the schedule here has no courses, even with the empty plan a visit makes", () => {
    const here = { [PLANS]: plans(""), [PREFS]: "e=480" };
    expect(whatMoves(saved, store(here)).keys).toEqual([MINE, CART, PREFS, PLANS]);
  });

  it("adds the old plans next to a schedule here, skipping one that's already a plan", () => {
    const here = { [CART]: "MATH241", [PLANS]: plans("MATH241") };
    const move = whatMoves(saved, store(here));
    expect(move.keys).toEqual([MINE]);
    expect(move.plans.map((p) => [p.name, p.cart])).toEqual([["Plan A (2)", "CS124"]]); // MATH241 with no must-haves is here already
  });

  it("adds a schedule saved before named plans as one plan", () => {
    const move = whatMoves({ [CART]: "CS124" }, store({ [CART]: "MATH241" }));
    expect(move).toEqual({ keys: [], plans: [{ id: "p2", name: "Plan A (2)", cart: "CS124", prefs: null }] });
  });

  it("stops at the most plans a browser keeps", () => {
    const full = plans(...Array.from({ length: MAX_PLANS }, (_, i) => `CS${100 + i}`));
    expect(whatMoves(saved, store({ [CART]: "CS100", [PLANS]: full })).plans).toEqual([]);
  });

  it("asks nothing when everything is here already", () => {
    expect(whatMoves({ [MINE]: "c=CS124" }, store({ [MINE]: "c=STAT107" }))).toEqual({ keys: [], plans: [] });
  });
});
