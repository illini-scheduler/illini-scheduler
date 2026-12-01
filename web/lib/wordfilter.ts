// The review comment filter (#376, DECISIONS D106.3): curse words are starred out ("shit" shows as "sh*t") and slurs
// are starred out completely ("f*****"), so a review still posts at once but never shows the word. The form shows the
// starred comment before posting, and the API stars it again before saving, so the database never holds the word.
// Matching is by whole word after lower case, accents and look-alike digits ("sh1t"), with letters stretched three or
// more times read as one or two ("shiiit"), plus a few roots found inside longer words ("clusterfuck"). Nothing
// fuzzier: a word that only starts like one ("assignment", "Dickinson", "cocktail") is left alone, and so are words
// with an everyday meaning too ("Moby Dick", "poof", "cracker").
// The slurs are kept ROT13-encoded so this file doesn't read as a list of them; `rot13` turns them back.

/** Curse words, whole words only. */
const CURSES = `
  ass asses arse arses asshole assholes arsehole dumbass dumbasses jackass jackasses smartass badass
  bitch bitches bitchy bitching bitched bastard bastards crap crappy craps damn damned damnit dammit goddamn goddamned goddammit
  dickhead dickheads douche douches douchebag douchebags piss pissed pissing pisses
  cunt cunts cock cocks cocksucker cocksuckers twat twats wanker wankers bollocks bugger slut sluts slutty whore whores
  tits titties pussy pussies jizz wtf stfu bullshit horseshit dipshit apeshit batshit clusterfuck mindfuck
`;
/** Curse words that also match longer words starting with them ("fucking", "shitty"). */
const CURSE_ROOTS = ["fuck", "shit", "motherfuck", "bitch", "slut", "damn", "goddamn", "bullshit"];
/** Curse roots found anywhere in a word ("clusterfuck", "unfuckingbelievable"). */
const CURSE_INSIDE = ["fuck", "shit"];

/** Slurs, whole words only, ROT13. */
const SLURS = `
  avttre avttref avttn avttnf avttnm avtthu snttbg snttbgf snt sntf snttl sntt qlxr qlxrf genaal genaavrf furznyr
  furznyrf ergneq ergneqf ergneqrq gneq gneqf fcnm puvax puvaxf tbbx tbbxf fcvp fcvpf fcvpx jrgonpx jrgonpxf ornare
  ornaref xvxr xvxrf pbba pbbaf wvtnobb wvtnobbf cbepuzbaxrl fnzob qnexvr qnexvrf qnexl enturnq enturnqf gbjryurnq
  gbjryurnqf fnaqavttre cnxv cnxvf wnc wncf jbc jbcf qntb qntbf tlc tlccrq zbatbybvq puvanzna mvccreurnq unysoerrq
  erqfxva erqfxvaf fdhnj vawha xenhg xenhgf ubaxl ubaxvrf yrfob yrfobf cbbsgre pbbyvr fynagrlr fynagrlrf tbyyvjbt
  ulzvr urro urrof lvq lvqf
`;
/** Slur roots found anywhere in a word, ROT13. */
const SLURS_INSIDE = ["avttre", "avttn", "snttbg"];

/** ROT13: letters move 13 places, so the same function encodes and decodes. */
export function rot13(s: string): string {
  return s.replace(/[a-z]/gi, (c) => {
    const base = c <= "Z" ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
  });
}

const words = (list: string) => list.split(/\s+/).filter(Boolean);
const curses = new Set(words(CURSES));
const slurs = new Set(words(rot13(SLURS)));
const slursInside = SLURS_INSIDE.map(rot13);

const LOOK_ALIKE: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "@": "a", "5": "s", $: "s", "7": "t", "8": "b" };
/** How a word is compared: lower case, no accents, look-alike digits and symbols as letters. */
export function normalWord(token: string): string {
  return token
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[0134@5$78]/g, (c) => LOOK_ALIKE[c]);
}

/** The word as written, and with letters stretched three or more times read once and twice ("shiiit": "shit", "shiit"). */
function forms(w: string): string[] {
  if (!/(.)\1\1/.test(w)) return [w];
  return [w, w.replace(/(.)\1{2,}/g, "$1"), w.replace(/(.)\1{2,}/g, "$1$1")];
}

export type Kind = "curse" | "slur" | null;

/** Whether one word (a run of letters, digits, @ or $) is a curse word, a slur or neither. */
export function kindOf(token: string): Kind {
  // digits alone are a number ("room 455"), not a word written with look-alikes
  if (!/\p{L}/u.test(token)) return null;
  const all = forms(normalWord(token));
  if (all.some((w) => slurs.has(w) || slursInside.some((s) => w.includes(s)))) return "slur";
  if (all.some((w) => curses.has(w) || CURSE_ROOTS.some((r) => w.startsWith(r)) || CURSE_INSIDE.some((r) => w.includes(r)))) return "curse";
  return null;
}

/** "shit" as "sh*t", "ass" as "a**", "fucking" as "fu****g"; a slur keeps only its first letter. */
export function star(token: string, kind: Exclude<Kind, null>): string {
  const c = [...token];
  if (kind === "slur" || c.length <= 3) return c[0] + "*".repeat(c.length - 1);
  return c.slice(0, 2).join("") + "*".repeat(c.length - 3) + c[c.length - 1];
}

export type Filtered = { text: string; curses: number; slurs: number };

/** The comment with every curse word and slur starred out, and how many of each it had. Everything else is unchanged. */
export function filterComment(comment: string): Filtered {
  let n = { curses: 0, slurs: 0 };
  const text = comment.replace(/[\p{L}\p{N}@$]+/gu, (token) => {
    const kind = kindOf(token);
    if (!kind) return token;
    n = kind === "slur" ? { ...n, slurs: n.slurs + 1 } : { ...n, curses: n.curses + 1 };
    return star(token, kind);
  });
  return { text, ...n };
}
