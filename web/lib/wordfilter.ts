// The review comment filter (#376, DECISIONS D106.3): curse words are starred out ("shit" shows as "sh*t") and slurs
// are starred out completely ("f*****"), so a review still posts at once but never shows the word. The form shows the
// starred comment before posting, and the API stars it again before saving, so the database never holds the word.
// The words come from Google's list as coffee-and-fun/google-profanity-words keeps it (google-profanity-words.ts),
// without the ALLOWED words, plus our own CURSES and SLURS. Matching is by whole word after lower case, accents and
// look-alike digits ("sh1t"), with letters stretched three or more times read as one or two ("shiiit"), a few roots
// found inside longer words ("clusterfuck"), and the list's phrases word by word ("blow job"). Nothing fuzzier: a word
// that only starts like one ("assignment", "Dickinson", "cocktail") is left alone.
// The slurs are kept ROT13-encoded so this file doesn't read as a list of them; `rot13` turns them back.
import { GOOGLE_PROFANITY_WORDS_ROT13 } from "./google-profanity-words";

/**
 * Words on Google's list that are ordinary in a course review: anatomy and sex education, history and law, names,
 * music and engineering terms, and mild words ("sucks", "hell", "dumb"). They aren't starred.
 */
const ALLOWED = `
  anal anus balls breasts bum butt clitoris ejaculate ejaculated ejaculates ejaculating ejaculation erotic erotism
  autoerotic homoerotic genitals labia nipple nipples orgasm orgasms penis rectum scrotum semen testicle testical vagina
  vulva sex sexo sexy intercourse incest nude nudity porn porno pornos pornography rape raping rapist pedophile
  paedophile sadism sadist masochist sodomy voyeur topless undressing lust lusting lovemaking kinky viagra vibrator
  nazi neonazi swastika negro eunuch bastinado strappado gringo ruski
  cox fanny guido pollock santorum wang willy willies lolita playboy
  dike flange fingering scat pawn knob muff shag skeet snatch swinger twinkie domination hardcore boner screwing
  hell bloody dumb fool jerk suck sucks sucker poo poop fart farted farting fecal ho hoe homo hooker escort grope cum xx
  dick poof
`;
/** Phrases on Google's list that are ordinary in a course review ("tied up", "how to kill", "make me come"). */
const ALLOWED_PHRASES = [
  "big black", "girl on", "girl on top", "taste my", "tongue in a", "tied up", "tight white", "how to kill", "how to murder",
  "hot chick", "huge fat", "sultry women", "spread legs", "jelly donut", "pleasure chest", "hard core", "group sex",
  "gay sex", "phone sex", "date rape", "tainted love", "violet wand", "white power", "deep throat", "strip club",
  "missionary position", "make me come", "barely legal", "ball kicking", "auto erotic", "prince albert piercing",
  "alaskan pipeline", "wrapping men", "s hit",
];

/** Curse words, whole words only (ours, on top of Google's list). */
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

/** Slurs, whole words only, ROT13. Google's list doesn't say which of its words are slurs, so these are ours. */
const SLURS = `
  avttre avttref avttn avttnf avttnm avtthu avttnu avtyrg snttbg snttbgf snt sntf snttl sntt snttvg snttvgg sntbg sntbgf
  snttvat snttf sntont sntgneq tnlgneq qlxr qlxrf ohyyqlxr genaal genaavrf furznyr furznyrf ergneq ergneqf ergneqrq gneq
  gneqf fcnm puvax puvaxf puvap tbbx tbbxf fcvp fcvpf fcvpx jrgonpx jrgonpxf ornare ornaref xvxr xvxrf xlxr pbba pbbaf
  wvtnobb wvtnobbf wvttnobb wvttreobb cbepuzbaxrl fnzob qnexvr qnexvrf qnexl enturnq enturnqf gbjryurnq gbjryurnqf
  fnaqavttre cnxv cnxvf wnc wncf jbc jbcf qntb qntbf tlc tlccrq zbatbybvq puvanzna mvccreurnq unysoerrq erqfxva erqfxvaf
  fdhnj vawha xenhg xenhgf ubaxl ubaxvrf ubaxrl yrfob yrfobf cbbsgre pbbyvr fynagrlr fynagrlrf tbyyvjbt ulzvr urro urrof
  lvq lvqf pnecrgzhapure shqtrcnpxre dhrreonvg dhrreubyr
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

const LOOK_ALIKE: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "@": "a", "5": "s", $: "s", "7": "t", "8": "b" };
/** How a word is compared: lower case, no accents, look-alike digits and symbols as letters. */
export function normalWord(token: string): string {
  return token
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[0134@5$78]/g, (c) => LOOK_ALIKE[c]);
}

/** The words of a text as they're compared: runs of letters, digits, @ or $. */
const TOKEN = /[\p{L}\p{N}@$]+/gu;
const tokens = (text: string) => (text.match(TOKEN) ?? []).map(normalWord);

const allowed = new Set(tokens(ALLOWED));
const allowedPhrases = new Set(ALLOWED_PHRASES.map((p) => tokens(p).join(" ")));
const curses = new Set(tokens(CURSES));
/** Google's phrases, as lists of words; each word of a match is starred. */
const phrases: string[][] = [];
for (const entry of GOOGLE_PROFANITY_WORDS_ROT13) {
  const w = tokens(rot13(entry));
  if (w.length === 1 && !allowed.has(w[0])) curses.add(w[0]);
  else if (w.length > 1 && !allowedPhrases.has(w.join(" "))) phrases.push(w);
}
const slurs = new Set(tokens(rot13(SLURS)));
const slursInside = SLURS_INSIDE.map(rot13);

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
  const found = [...comment.matchAll(TOKEN)].map((m) => ({ at: m.index, token: m[0], word: normalWord(m[0]), kind: kindOf(m[0]) }));
  // a phrase counts only with spaces or hyphens between its words ("blow job", "mo-fo")
  for (let i = 0; i < found.length; i++) {
    for (const p of phrases) {
      const run = found.slice(i, i + p.length);
      if (run.length < p.length || run.some((t, j) => t.word !== p[j])) continue;
      const joined = run.every((t, j) => j === 0 || /^[\s-]+$/.test(comment.slice(run[j - 1].at + run[j - 1].token.length, t.at)));
      if (joined) for (const t of run) t.kind ??= "curse";
    }
  }
  let text = "";
  let last = 0;
  const n = { curses: 0, slurs: 0 };
  for (const t of found) {
    if (!t.kind) continue;
    text += comment.slice(last, t.at) + star(t.token, t.kind);
    last = t.at + t.token.length;
    if (t.kind === "slur") n.slurs++;
    else n.curses++;
  }
  return { text: text + comment.slice(last), ...n };
}
