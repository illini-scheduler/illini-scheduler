import { describe, expect, it } from "vitest";
import { evaluate, trackOf, tracksOf, withTrack, type Degree, type DegreeGroup } from "@/lib/degree";
import { decodeTracks, pickedTracks, setTrack } from "@/lib/mycourses";

// Tracks: pick one, see only its requirements (the Economics minor's shape).
const g = (id: string, name: string, p: Partial<DegreeGroup> = {}): DegreeGroup => ({
  id, name, section: "Requirements", kind: "program", rule: "all", n: null, hours: null, items: [], from: [], eligible: [], exclude: [],
  max_hours: {}, min_from: {}, not_with: [], exclusive: null, source: null, notes: [], ...p,
});
const ECON: Degree = {
  id: "economics-minor", type: "minor", program: "Economics Minor", college: "LAS", catalog_year: "2026-2027", source: "", read_on: "", total_hours: 18,
  notes: [], double_counting: [], courses: {}, unknown: [],
  groups: [
    g("core", "Core Economics Requirements", { items: [[["ECON 102"]]] }),
    g("pick", "Core Economics Requirements", { rule: "manual", notes: ["Students will select one of the following tracks:"] }),
    g("micro", "Microeconomics Track", { items: [[["ECON 411"]]] }),
    g("macro-1", "Macroeconomics Track", { items: [[["ECON 303"]]] }),
    g("macro-2", "Macroeconomics Track", { items: [[["ECON 420"]]] }),
  ],
};

describe("tracks", () => {
  it("finds the tracks, ignoring a trailing note in brackets, and only when there is a choice", () => {
    expect(trackOf({ name: "Computer Science Technical Track (two options)" })).toBe("Computer Science Technical Track");
    expect(trackOf({ name: "Track Option Electives" })).toBeNull();
    expect(tracksOf(ECON)).toEqual(["Microeconomics Track", "Macroeconomics Track"]);
    expect(tracksOf({ groups: [g("a", "Specialization Track")] })).toEqual([]);
  });

  it("shows one placeholder until a track is picked, then only that track", () => {
    const none = withTrack(ECON, []);
    expect(none.groups.map((x) => x.id)).toEqual(["core", "track"]);
    expect(evaluate(none, [{ s: "ECON", n: "102", status: "done" }]).results.map((r) => r.status)).toEqual(["done", "open"]);
    const macro = withTrack(ECON, ["macroeconomics-track"]);
    expect(macro.groups.map((x) => x.id)).toEqual(["core", "macro-1", "macro-2"]);
    expect(macro.choices).toEqual([{ label: "Track", options: ["Microeconomics Track", "Macroeconomics Track"], picked: "Macroeconomics Track" }]);
    expect(withTrack(ECON, ["no-such-track"]).choices?.[0].picked).toBeNull();
  });

  it("keeps one pick per program in the link", () => {
    const t = setTrack(decodeTracks("economics-minor:micro,physics-bs:astrophysics-track,BAD"), "economics-minor", "macroeconomics-track");
    expect(t).toEqual(["physics-bs:astrophysics-track", "economics-minor:macroeconomics-track"]);
    expect(pickedTracks(t, "economics-minor")).toEqual(["macroeconomics-track"]);
    expect(setTrack(t, "physics-bs", "")).toEqual(["economics-minor:macroeconomics-track"]);
  });

  // Civil Engineering's shape (D181): a primary and a secondary field, or the General Option instead of both
  const CIVIL: Degree = {
    ...ECON,
    id: "civil",
    groups: [
      g("core", "Technical Core"),
      g("p-water", "Water Primary", { items: [[["CEE 350"]]] }),
      g("p-roads", "Roads Primary", { items: [[["CEE 310"]]] }),
      g("s-water", "Water Secondary", { items: [[["CEE 450"]]] }),
      g("s-roads", "Roads Secondary", { items: [[["CEE 415"]]] }),
      g("general", "General Option Track", { items: [[["CEE 300"]]] }),
    ],
  };
  const ids = (slugs: string[]) => withTrack(CIVIL, slugs).groups.map((x) => x.id);

  it("asks for a primary and a different secondary field", () => {
    expect(ids([])).toEqual(["core", "track", "track-2"]);
    const one = withTrack(CIVIL, ["water-primary"]);
    expect(one.groups.map((x) => x.id)).toEqual(["core", "p-water", "track-2"]);
    expect(one.choices).toEqual([
      { label: "Primary field", options: ["Water Primary", "Roads Primary", "General Option Track"], picked: "Water Primary" },
      { label: "Secondary field", options: ["Roads Secondary"], picked: null },
    ]);
    expect(ids(["water-primary", "roads-secondary"])).toEqual(["core", "p-water", "s-roads"]);
    expect(ids(["water-primary", "water-secondary"])).toEqual(["core", "p-water", "track-2"]);
  });

  it("asks for no secondary field when the first pick stands in for both", () => {
    expect(ids(["general-option-track", "roads-secondary"])).toEqual(["core", "general"]);
  });

  it("keeps a primary and a secondary pick side by side", () => {
    const t = setTrack(setTrack([], "civil", "water-primary"), "civil", "roads-secondary", true);
    expect(decodeTracks(t.join(","))).toEqual(["civil:water-primary", "civil:roads-secondary"]);
    expect(setTrack(t, "civil", "roads-primary")).toEqual(["civil:roads-secondary", "civil:roads-primary"]);
    expect(setTrack(t, "civil", "", true)).toEqual(["civil:water-primary"]);
  });

  it("never uses one course for two items of the same requirement, and doesn't call that unclear", () => {
    const areas: Degree = { ...ECON, groups: [g("areas", "Areas", { rule: "n_of", n: 2, items: [[["CEE 405"], ["CEE 407"]], [["CEE 407"], ["CEE 415"]]] })] };
    const [r] = evaluate(areas, [{ s: "CEE", n: "407", status: "done" }]).results;
    expect([r.have, r.blocked]).toEqual([1, []]);
  });
});
