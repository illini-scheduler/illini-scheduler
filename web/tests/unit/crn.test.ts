import { describe, expect, it } from "vitest";
import { looksLikeCrn, searchCrn, type CrnIndex } from "@/lib/crn";

const INDEX: CrnIndex = {
  "2027-sp": { "31152": ["CS", "124", "AL1", "Lecture"], "31153": ["CS", "124", "AYA", "Discussion/Recitation"], "40001": ["STAT", "107", "L1", "Lecture"] },
  "2026-fa": { "31152": ["MATH", "221", "AL1", "Lecture"], "31199": ["RHET", "105", "A", "Lecture-Discussion"] },
};

describe("search by CRN", () => {
  it("only digit queries (3-5 digits, optional 'CRN') look like CRNs", () => {
    expect(looksLikeCrn("31152")).toBe(true);
    expect(looksLikeCrn("crn 31152")).toBe(true);
    expect(looksLikeCrn("CRN: 311")).toBe(true);
    expect(looksLikeCrn("31")).toBe(false);
    expect(looksLikeCrn("cs124")).toBe(false);
    expect(looksLikeCrn("311525")).toBe(false);
  });
  it("an exact CRN comes first, next term before the current one", () => {
    const hits = searchCrn(INDEX, "31152");
    expect(hits.map((h) => `${h.term} ${h.s} ${h.n} ${h.code}`)).toEqual(["2027-sp CS 124 AL1", "2026-fa MATH 221 AL1"]);
    expect(hits.every((h) => h.exact)).toBe(true);
  });
  it("a partial CRN lists sections that start with it", () => {
    expect(searchCrn(INDEX, "3115").map((h) => h.crn)).toEqual(["31152", "31153", "31152"]);
    expect(searchCrn(INDEX, "311").map((h) => h.crn)).toContain("31199");
    expect(searchCrn(INDEX, "99999")).toEqual([]);
  });
});
