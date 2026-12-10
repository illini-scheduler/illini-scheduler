"use client";
import { useEffect } from "react";
import useSession from "./useSession";
import { changedSinceSync, retryDelay, syncNow } from "@/lib/account";

/** How often a signed-in tab looks for changes in this browser, and how long it waits after one before saving. */
const LOOK_MS = 3_000;
const WAIT_MS = 2_000;

/**
 * Signed in, keeps this browser and the account the same (#153, lib/account.ts): once when the page loads or the
 * sign-in starts, again when the tab comes back into view (another device may have saved), and a couple of seconds
 * after anything synced changes here. One sync at a time. After a failed sync it waits longer each time (retryDelay),
 * and once the API says the sign-in is no good it stops until the tab signs in again (D154.5). Shows nothing; Your data
 * says when it last saved.
 */
export default function AccountSync() {
  const session = useSession();
  const token = session?.token ?? null;
  useEffect(() => {
    if (!token) return;
    let busy = false;
    let again = false;
    let wait: number | undefined;
    let failures = 0;
    let notBefore = 0;
    let stopped = false;
    const run = async () => {
      if (stopped || Date.now() < notBefore) return;
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      try {
        const r = await syncNow(token);
        if (r.ok) failures = 0;
        else if (r.signIn) stopped = true;
        else failures += 1;
        notBefore = Date.now() + retryDelay(failures);
      } finally {
        busy = false;
        if (again) {
          again = false;
          void run();
        }
      }
    };
    void run();
    const look = window.setInterval(() => {
      if (stopped || busy || wait !== undefined || Date.now() < notBefore) return;
      if (changedSinceSync(window.localStorage, window.sessionStorage))
        wait = window.setTimeout(() => {
          wait = undefined;
          void run();
        }, WAIT_MS);
    }, LOOK_MS);
    const onShow = () => {
      if (document.visibilityState === "visible") void run();
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    return () => {
      window.clearInterval(look);
      if (wait !== undefined) window.clearTimeout(wait);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", onShow);
    };
  }, [token]);
  return null;
}
