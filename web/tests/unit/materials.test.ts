import { describe, expect, it } from "vitest";
import { iclickerOption, materialsView } from "@/lib/materials";
import type { Material, Section } from "@/lib/types";

const sec = (crn: string, code: string) => ({ crn, code }) as Section;
const item = (m: Partial<Material>): Material => ({ kind: "textbook", title: "Textbook", source: "Course page", quote: "q", read_on: "2026-12-22", ...m });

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
