// What this site keeps in the browser, for the privacy page (#142). tests/unit/privacy.test.ts fails when the code
// writes a storage key that isn't listed here, or this lists one the code no longer writes.
import { readSession, signOut } from "./session";

/** `tab`: kept in sessionStorage, for this tab only, instead of localStorage (the sign-in, lib/session.ts; GitHub's answers, lib/team.ts). */
export type Stored = { key: string; what: string; where: string; tab?: true };

export const STORED: Stored[] = [
  { key: "illini-scheduler:cart:v1", what: "The courses in your schedule and the sections you locked", where: "Schedule builder" },
  { key: "illini-scheduler:prefs:v1", what: "Your must-haves (times, days off, blocked times) and what matters to you", where: "Schedule builder" },
  { key: "illini-scheduler:plans:v1", what: "Your named plans, each with its courses, locks and rules", where: "Schedule builder" },
  { key: "illini-scheduler:about-you:v1", what: "Your level (undergraduate, graduate), class standing, and whether you have no major or minors, to check section restrictions", where: "About you" },
  { key: "illini-scheduler:home:v1", what: "Where you live: the hall or building you picked (its name), or the pin you dropped, rounded to about 100 m", where: "Schedule builder, Getting there" },
  { key: "illini-score-weights", what: "How much GPA, ratings and the other factors count in the best-pick score", where: "Every page that ranks courses" },
  {
    key: "illini-scheduler:mycourses:v1",
    what: "My courses (taken, credit, in progress), AP and IB scores, your major and minors, boxes you ticked, and your four-year plan",
    where: "Degree checklist",
  },
  { key: "illini-scheduler:banner-hidden:v1", what: "Which status banners you hid, so they stay hidden (no more than 20)", where: "The banner at the top of every page" },
  {
    key: "illini-scheduler:account-notice:v1",
    what: "That you ticked \"Don't show this again\" on the notice about what an account keeps",
    where: "Signing in",
  },
  { key: "illini-scheduler:reviews:v1", what: "Your reviews (course, term, answers and comment) and whether each was posted", where: "Reviews" },
  {
    key: "illini-scheduler:sign-in:v1",
    what: "Your Illinois sign-in while you're signed in: its token, your address and when it expires. This tab only, gone when you close it",
    where: "Signing in to post, report or see Your data",
    tab: true,
  },
  {
    key: "illini-scheduler:sign-in-check:v1",
    what: "A random check made when you start signing in, so only a sign-in you started is used. Gone once you're back",
    where: "Signing in",
    tab: true,
  },
  {
    key: "illini-scheduler:plans-overflow:v1",
    what: "Plans from this browser that didn't fit when it was merged with your account (more than 10 together), until you bring them back or delete them",
    where: "Your data",
  },
  {
    key: "illini-scheduler:account-sync:v1",
    what: "When this tab last saved to your account and a fingerprint of what it saved, so it knows what changed since. Gone when you sign out",
    where: "Saving to your account",
    tab: true,
  },
  {
    key: "illini-scheduler:github-cache:v1",
    what: "GitHub's public answers about issues, pull requests and checks, kept 10 minutes. Nothing about you",
    where: "The contributors' page",
    tab: true,
  },
];

/**
 * What the site saved before and no longer does. Seat tracking came down on 2026-12-04 (#409, DECISIONS D114), and
 * with it the watch list and seat alerts: `forgetRetired` deletes these from every browser that still has them.
 */
export const RETIRED: (Stored & { removed: string })[] = [
  { key: "illini-scheduler:watch:v1", what: "The sections you watched (term, course, section, CRN)", where: "Course pages and Just opened", removed: "2026-12-04" },
  { key: "illini-scheduler:alerts:v1", what: "The watched sections you turned seat alerts on for (term and CRN)", where: "Just opened", removed: "2026-12-04" },
];

/** Delete the RETIRED keys. Every page does it once on load (components/ForgetRetired.tsx). */
export function forgetRetired(): void {
  try {
    for (const s of RETIRED) window.localStorage.removeItem(s.key);
  } catch {
    /* storage blocked: nothing was saved */
  }
}

/** The storage a key lives in: sessionStorage for the sign-in, localStorage for the rest. */
export function storageFor(s: Stored): Storage | null {
  try {
    return s.tab ? window.sessionStorage : window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Delete everything this site saved in this browser: every key above and the retired ones, the sign-in (the API
 * deletes it first, lib/session.ts), and any service worker left from seat alerts. Returns how many keys were there.
 */
export async function clearEverything(): Promise<number> {
  let n = 0;
  if (readSession()) {
    n++;
    await signOut();
  }
  try {
    for (const s of [...STORED, ...RETIRED]) {
      const store = storageFor(s);
      if (store?.getItem(s.key) != null) n++;
      store?.removeItem(s.key);
    }
  } catch {
    /* storage blocked: nothing was saved */
  }
  try {
    for (const reg of (await navigator.serviceWorker?.getRegistrations()) ?? []) await reg.unregister();
  } catch {
    /* no service worker support */
  }
  return n;
}
