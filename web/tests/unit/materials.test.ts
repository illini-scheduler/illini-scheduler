import { describe, expect, it } from "vitest";
import { day1Confirmed, day1Mismatches, iclickerOption, materialsCost, materialsView } from "@/lib/materials";
import type { Material, Section } from "@/lib/types";

const sec = (crn: string, code: string) => ({ crn, code }) as Section;
const item = (m: Partial<Material>): Material => ({ kind: "textbook", title: "Textbook", source: "Course page", quote: "q", read_on: "2026-12-22", ...m });

describe("day1Mismatches", () => {
  const day1 = (price: string, crns?: string[]) => item({ kind: "day1access", price, crns });
  const fin = [sec("1", "AL1"), sec("2", "AL2"), sec("3", "ONL"), sec("4", "AD1")];

  it("says both prices, for the sections the bookstore names", () => {
    const items = [day1("$45.88", ["1", "2"]), day1("$171.78", ["3"])];
    const text = "Course Explorer says $45.88. The bookstore's list says $133.12 for sections AL1, AL2 and AL3.";
    expect(day1Mismatches("FIN 221", "2026-fa", items, fin)).toEqual([text]);
    // in a schedule, only when it has one of those sections
    expect(day1Mismatches("FIN 221", "2026-fa", items, fin, ["1", "4"])).toEqual([text]);
    expect(day1Mismatches("FIN 221", "2026-fa", items, fin, ["3"])).toEqual([]);
  });

  it("covers a course only one of the two has, and a list that names no section", () => {
    expect(day1Mismatches("FSHN 101", "2027-sp", undefined, [sec("1", "ONL")])).toEqual(["Course Explorer says nothing. The bookstore's list says $39.99 for section ONL."]);
    expect(day1Mismatches("BUS 101", "2026-fa", [day1("$43.07", ["1"])], [sec("1", "AL1"), sec("2", "B1")])).toEqual(["Course Explorer says $43.07. The bookstore's list doesn't have this course."]);
    expect(day1Mismatches("CHEM 101", "2027-sp", [day1("$56.32", ["1"])], [sec("1", "AL1")])).toEqual(["Course Explorer says $56.32. The bookstore's list says $72.27."]);
  });

  it("says nothing once the two agree, for another term, or for a course that isn't listed", () => {
    expect(day1Mismatches("FIN 221", "2026-fa", [day1("$133.12", ["1", "2"]), day1("$171.78", ["3"])], fin)).toEqual([]);
    // the same items in another order are the same price
    expect(day1Mismatches("IS 581", "2027-sp", [day1("$22.06 and $13.72", ["1"])], [sec("1", "DCE")], ["1"])).toEqual([]);
    expect(day1Mismatches("FIN 221", "2027-sp", [day1("$45.88")], fin)).toEqual([]);
    expect(day1Mismatches("STAT 107", "2027-sp", [day1("$45.88")], fin)).toEqual([]);
  });
});

describe("day1Confirmed", () => {
  const day1 = (price: string, crns?: string[]) => item({ kind: "day1access", price, crns });
  const fin = [sec("1", "AL1"), sec("2", "AL2"), sec("3", "AL3"), sec("4", "AD1")];

  it("is true when the bookstore has the same price for every section the item covers", () => {
    expect(day1Confirmed("FIN 221", "2027-sp", day1("$45.88", ["1", "2", "3"]), fin)).toBe(true);
    // a list that names no section covers the course, and the same items in another order are the same price
    expect(day1Confirmed("CMN 101", "2027-sp", day1("$68.25"), fin)).toBe(true);
    expect(day1Confirmed("IS 581", "2027-sp", day1("$22.06 and $13.72", ["1"]), [sec("1", "DCE")])).toBe(true);
  });

  it("is false for another price, a section the bookstore doesn't name, or a course only one of them has", () => {
    expect(day1Confirmed("FIN 221", "2026-fa", day1("$45.88", ["1"]), fin)).toBe(false);
    expect(day1Confirmed("FIN 221", "2027-sp", day1("$45.88", ["1", "4"]), fin)).toBe(false);
    expect(day1Confirmed("BUS 101", "2026-fa", day1("$43.07"), fin)).toBe(false);
    expect(day1Confirmed("STAT 107", "2027-sp", day1("$45.88"), fin)).toBe(false);
    // CHEM 232: the bookstore has $129.41 for AL1 and AL2 but $29.41 for CL1
    const chem = [sec("1", "AL1"), sec("2", "CL1")];
    expect(day1Confirmed("CHEM 232", "2027-sp", day1("$129.41", ["1", "2"]), chem)).toBe(false);
    expect(day1Confirmed("CHEM 232", "2027-sp", day1("$129.41", ["1", "2"]), chem, ["1"])).toBe(true);
  });
});

describe("materialsView", () => {
  it("is null when the export has nothing for the term", () => {
    expect(materialsView(undefined, [])).toBeNull();
    expect(materialsView([], [])).toBeNull();
  });

  it("labels the need, the price with its read date, and the sections by code", () => {
    const v = materialsView(
      [
        item({ kind: "day1access", title: "Day1Access course materials", price: "$55.36", crns: ["36109", "36148"] }),
        item({ kind: "calculator", title: "Calculator", need: "required" }),
        item({ kind: "platform", title: "WebAssign", price: "free", need: "choose-one", crns: ["99999"] }),
      ],
      [sec("36109", "AL1"), sec("36148", "AL2")],
    )!;
    // every-section items come first, then section by section in the export's order
    expect(v.rows.map((r) => r.item.title)).toEqual(["Calculator", "Day1Access course materials", "WebAssign"]);
    expect(v.rows[0]).toMatchObject({ need: "Required", price: null, sections: null, icon: "calculator" });
    expect(v.rows[1]).toMatchObject({ need: null, price: "$55.36, as of Dec 22, 2026", sections: "For sections AL1 and AL2", icon: "book" });
    // a CRN the term no longer lists is named by its CRN
    expect(v.rows[2]).toMatchObject({ need: "Choose one", price: "Free, as of Dec 22, 2026", sections: "For section CRN 99999", icon: "laptop" });
    expect(v.sectionsDiffer).toBe(true);
    expect(v.iclicker).toBeNull();
  });

  it("says when nothing differs by section, and names three or more sections in order, with commas", () => {
    expect(materialsView([item({})], [])!.sectionsDiffer).toBe(false);
    const v = materialsView([item({ crns: ["1", "2", "3"] })], [sec("1", "Y10"), sec("2", "Y2"), sec("3", "L1")])!;
    expect(v.rows[0].sections).toBe("For sections L1, Y2 and Y10");
  });

  it("shows an unknown kind or need without guessing", () => {
    const v = materialsView([item({ kind: "something-new", need: "maybe" })], [])!;
    expect(v.rows[0]).toMatchObject({ icon: "book", need: null });
  });
});

describe("iclickerOption", () => {
  it("names the option the course accepts", () => {
    expect(iclickerOption([item({ kind: "iclicker-remote" })])).toBe("The iClicker remote");
    expect(iclickerOption([item({ kind: "iclicker-subscription" })])).toBe("The iClicker Student app (a subscription)");
    expect(iclickerOption([item({ kind: "iclicker-remote" }), item({ kind: "iclicker-subscription" })])).toBe("The iClicker remote or the iClicker Student app");
    expect(iclickerOption([item({ kind: "iclicker" })])).toBe("The course doesn't say whether it's the remote or the app");
  });

  it("is null for a course that doesn't use iClicker", () => {
    expect(iclickerOption([item({ kind: "laptop" })])).toBeNull();
  });
});

describe("materialsCost (#63)", () => {
  const day1 = (price: string, crns?: string[]) => item({ kind: "day1access", title: "Day1Access course materials", price, ...(crns ? { crns } : {}) });
  const remote = (need = "required") => item({ kind: "iclicker-remote", title: "iClicker remote", need });
  const app = (need = "required") => item({ kind: "iclicker-subscription", title: "iClicker app subscription", need });

  it("follows the chosen section when sections have different lists", () => {
    const items = [day1("$45.88", ["1"]), day1("$171.78", ["2"])];
    expect(materialsCost([{ course: "FIN 221", crns: ["1"], items }]).total).toBe(45.88);
    expect(materialsCost([{ course: "FIN 221", crns: ["2", "9"], items }]).total).toBe(171.78);
    expect(materialsCost([{ course: "FIN 221", crns: ["3"], items }])).toEqual({ total: null, lines: [], unlisted: ["FIN 221"] });
  });

  it("counts one iClicker for every course that needs it", () => {
    const c = materialsCost([
      { course: "PHYS 213", crns: [], items: [item({ kind: "iclicker", title: "iClicker", need: "required" })] },
      { course: "PHYS 211", crns: [], items: [remote()] },
      { course: "PHYS 102", crns: [], items: [remote("choose-one"), app("choose-one")] },
    ]);
    expect(c.lines).toHaveLength(1);
    expect(c.lines[0]).toMatchObject({ title: "iClicker remote", amount: null });
    expect([...c.lines[0].courses].sort()).toEqual(["PHYS 102", "PHYS 211", "PHYS 213"]);
    // no course needs a certain option: either one does for both
    const any = materialsCost([
      { course: "PHYS 213", crns: [], items: [item({ kind: "iclicker", title: "iClicker", need: "required" })] },
      { course: "PHYS 102", crns: [], items: [remote("choose-one"), app("choose-one")] },
    ]);
    expect(any.lines.map((l) => l.title)).toEqual(["iClicker remote or iClicker app subscription"]);
    // one course rules out the app and another the remote: two purchases
    expect(materialsCost([{ course: "A 1", crns: [], items: [remote()] }, { course: "B 1", crns: [], items: [app()] }]).lines).toHaveLength(2);
  });

  it("takes the cheapest of choose one, and nothing when one of them is free", () => {
    const pick = (...prices: (string | undefined)[]) =>
      materialsCost([{ course: "A 1", crns: [], items: prices.map((price, i) => item({ title: `Option ${i}`, need: "choose-one", price })) }]);
    expect(pick("$89.40", "$1,020", "$61", undefined).lines).toMatchObject([{ title: "Option 2", amount: 61 }]);
    expect(pick("$89.40", "free")).toMatchObject({ total: null, lines: [] });
  });

  it("reports a required item without a price, never as $0", () => {
    const c = materialsCost([{ course: "PHYS 101", crns: [], items: [item({ kind: "lab-kit", title: "IOLab device", need: "required" })] }]);
    expect(c).toMatchObject({ total: null, lines: [{ title: "IOLab device", price: null, amount: null }], unlisted: [] });
  });

  it("adds up a price that names several items, and counts Day1Access once a course", () => {
    expect(materialsCost([{ course: "A 1", crns: [], items: [day1("$32.94 and $44.72 and $40.28")] }]).total).toBeCloseTo(117.94);
    // the lecture and its discussion each print the charge
    expect(materialsCost([{ course: "HDFS 105", crns: ["1", "2"], items: [day1("$45.75", ["1"]), day1("$45.88", ["2"])] }]).total).toBe(45.88);
  });

  it("leaves out what isn't required, and says which courses have nothing to count", () => {
    const items = [item({ need: "recommended", price: "$50" }), item({ need: "none" }), item({ kind: "platform", title: "Canvas", price: "free" })];
    expect(materialsCost([{ course: "A 1", crns: [], items }, { course: "B 1", crns: [], items: undefined }])).toEqual({ total: null, lines: [], unlisted: ["A 1", "B 1"] });
  });
});
