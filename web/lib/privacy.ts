// What this site keeps in the browser, for the privacy page (#142). tests/unit/privacy.test.ts fails when the code
// writes a storage key that isn't listed here, or this lists one the code no longer writes.
import { loadPushConfig, stopAlerts } from "./push";
import { readSession, signOut } from "./session";

/** `tab`: kept in sessionStorage, for this tab only, instead of localStorage (the sign-in, lib/session.ts). */
export type Stored = { key: string; what: string; where: string; tab?: true };

export const STORED: Stored[] = [
  { key: "illini-scheduler:cart:v1", what: "The courses in your schedule and the sections you locked", where: "Schedule builder" },
  { key: "illini-scheduler:prefs:v1", what: "Your must-haves (times, days off, lunch) and what matters to you", where: "Schedule builder" },
  { key: "illini-scheduler:plans:v1", what: "Your named plans, each with its courses, locks and rules", where: "Schedule builder" },
  { key: "illini-scheduler:about-you:v1", what: "Your level (undergraduate, graduate) and class standing, to check section restrictions", where: "About you" },
  { key: "illini-scheduler:home:v1", what: "Where you live: the hall or building you picked (its name), or the pin you dropped, rounded to about 100 m", where: "Schedule builder, Getting there" },
  { key: "illini-score-weights", what: "How much GPA, ratings and the other factors count in the best-pick score", where: "Every page that ranks courses" },
  {
    key: "illini-scheduler:mycourses:v1",
    what: "My courses (taken, credit, in progress), AP and IB scores, your major and minors, boxes you ticked, and your four-year plan",
    where: "Degree checklist",
  },
  { key: "illini-scheduler:watch:v1", what: "The sections you watch (term, course, section, CRN)", where: "Course pages and Just opened" },
  { key: "illini-scheduler:reviews:v1", what: "Your reviews (course, term, answers and comment) and whether each was posted", where: "Reviews" },
  { key: "illini-scheduler:alerts:v1", what: "The watched sections you turned seat alerts on for (term and CRN)", where: "Just opened" },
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
];

/** The storage a key lives in: sessionStorage for the sign-in, localStorage for the rest. */
export function storageFor(s: Stored): Storage | null {
  try {
    return s.tab ? window.sessionStorage : window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Delete everything this site saved in this browser: every key above, a seat-alert subscription (the alert server is
 * told to forget it first), the sign-in (the API deletes it first, lib/session.ts), and the service worker. Returns how
 * many keys were there.
 */
export async function clearEverything(): Promise<number> {
  let n = 0;
  if (readSession()) {
    n++;
    await signOut();
  }
  try {
    for (const s of STORED) {
      const store = storageFor(s);
      if (store?.getItem(s.key) != null) n++;
      store?.removeItem(s.key);
    }
  } catch {
    /* storage blocked: nothing was saved */
  }
  try {
    const cfg = await loadPushConfig();
    if (cfg) await stopAlerts(cfg);
  } catch {
    /* the alert server can't be reached: the browser's subscription still goes with the service worker below */
  }
  try {
    for (const reg of (await navigator.serviceWorker?.getRegistrations()) ?? []) await reg.unregister();
  } catch {
    /* no service worker support */
  }
  return n;
}
