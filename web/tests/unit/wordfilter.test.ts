import { describe, expect, it } from "vitest";
import { filterComment, kindOf, rot13, star } from "@/lib/wordfilter";

// The comment filter (#376, D106.3). Slurs are written ROT13 here too, so the tests don't spell them out.
const slur = (s: string) => rot13(s);

describe("filterComment", () => {
  it("stars out curse words, keeping the first two letters and the last", () => {
    expect(filterComment("This class is shit.").text).toBe("This class is sh*t.");
    expect(filterComment("Fucking hard exams, what the fuck").text).toBe("Fu****g hard exams, what the fu*k");
    expect(filterComment("Total bullshit, the TA was a bitch").text).toBe("Total bu*****t, the TA was a bi**h");
    expect(filterComment("Don't be a dumbass").text).toBe("Don't be a du****s");
    expect(filterComment("ass").text).toBe("a**");
  });

  it("catches look-alike digits, accents, stretched letters and roots inside a word", () => {
    for (const c of ["sh1t", "5hit", "SHIIIT", "fuuuuck", "clusterfuck", "unfuckingbelievable", "$hit"]) expect(kindOf(c), c).toBe("curse");
    expect(filterComment("this is SHIIIT").text).toBe("this is SH***T");
  });

  it("stars a slur completely, keeping only its first letter", () => {
    const word = slur("snttbg");
    expect(kindOf(word)).toBe("slur");
    expect(kindOf(word.toUpperCase() + "s")).toBe("slur");
    const f = filterComment(`The prof called him a ${word}.`);
    expect(f.text).toBe(`The prof called him a ${word[0]}${"*".repeat(word.length - 1)}.`);
    expect(f).toMatchObject({ slurs: 1, curses: 0 });
    expect(kindOf(slur("ergneqrq"))).toBe("slur");
    expect(kindOf(slur("avttnm"))).toBe("slur");
  });

  it("counts what it starred and leaves everything else alone", () => {
    const f = filterComment("Damn, the shit exams.");
    expect(f).toEqual({ text: "Da*n, the sh*t exams.", curses: 2, slurs: 0 });
    const clean = "Take CS 124 in room 455; the assignment and the class assessment were fair. Read Moby Dick, Emily Dickinson and Hitchcock. A cocktail of topics; sauerkraut in the Scunthorpe cafe; Niger and Nigeria; poof, it's gone.";
    expect(filterComment(clean)).toEqual({ text: clean, curses: 0, slurs: 0 });
  });

  it("stars words from Google's list and its phrases, word by word", () => {
    for (const c of ["tosser", "bellend", "wanky", "shitbag", "b00bs"]) expect(kindOf(c), c).toBe("curse");
    expect(filterComment("a blow job joke").text).toBe("a bl*w j** joke");
    expect(filterComment("mo-fo").text).toBe("m*-f*");
    // a phrase needs its words next to each other
    expect(filterComment("blow the whistle, then the job").text).toBe("blow the whistle, then the job");
  });

  it("leaves words that are ordinary in a course review, even where Google's list has them", () => {
    const clean =
      "GWS 201 covers sex, rape culture and consent; the bio exam had the penis, vagina and testicle diagrams. " +
      "The history unit on Nazi propaganda and the swastika was hard. Prof. Wang is great, the class sucks less than it sounds, hell of a lab. " +
      "XX and XY chromosomes. Guitar fingering. Make me come to office hours. It's hit or miss. Tied up all week. How to kill a mockingbird.";
    expect(filterComment(clean)).toEqual({ text: clean, curses: 0, slurs: 0 });
  });

  it("star keeps the first letter for short words and slurs", () => {
    expect(star("crap", "curse")).toBe("cr*p");
    expect(star("wtf", "curse")).toBe("w**");
    expect(star("abcdef", "slur")).toBe("a*****");
  });
});
