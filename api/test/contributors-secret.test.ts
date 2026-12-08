import { describe, expect, it } from "vitest";
import { contributorHash, parseContributors } from "../src/team";
// @ts-expect-error: a plain .mjs script, without types
import { contributors } from "../scripts/contributors-secret.mjs";

describe("contributors-secret.mjs (D149.2)", () => {
  it("makes the list the API reads, with the same hash", async () => {
    const list = contributors("# who\nNetID@Illinois.edu, someone, maintainer\n\nb@illinois.edu,b2 , viewer\n", "k");
    expect(parseContributors(JSON.stringify(list))).toEqual(list);
    expect(list[0]).toEqual({ hash: await contributorHash("k", "netid@illinois.edu"), handle: "someone", role: "maintainer" });
    expect(list[1].handle).toBe("b2");
  });

  it("refuses another domain, a missing field and an empty list", () => {
    expect(() => contributors("a@gmail.com, x, maintainer", "k")).toThrow(/line 1/);
    expect(() => contributors("a@illinois.edu, x", "k")).toThrow(/line 1/);
    expect(() => contributors("# nobody\n", "k")).toThrow(/empty/);
  });
});
