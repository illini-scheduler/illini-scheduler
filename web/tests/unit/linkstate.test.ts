import { describe, expect, it } from "vitest";
import { hashParams, linkWithState, readLinkState } from "@/lib/linkstate";

describe("link state after #", () => {
  it("reads key=value pairs after # and ignores anchors and the old-site handover", () => {
    expect(hashParams("#m=CS124-A&p=computer-science-bs")?.get("m")).toBe("CS124-A");
    expect(hashParams("")).toBeNull();
    expect(hashParams("#sections")).toBeNull();
    expect(hashParams("#old-site=eyJ2IjoxfQ")).toBeNull();
  });

  it("prefers the fragment and still reads an old ? link", () => {
    expect(readLinkState({ search: "?m=STAT107", hash: "" }).get("m")).toBe("STAT107");
    expect(readLinkState({ search: "?m=STAT107", hash: "#m=CS124" }).get("m")).toBe("CS124");
    expect(readLinkState({ search: "", hash: "#crn-12345" }).toString()).toBe("");
  });

  it("writes the state after # with no query, and the bare page when it's empty", () => {
    expect(linkWithState("/degree/", new URLSearchParams("m=STAT107&a=CALCAB-5"))).toBe("/degree/#m=STAT107&a=CALCAB-5");
    expect(linkWithState("/degree/", new URLSearchParams())).toBe("/degree/");
  });
});
