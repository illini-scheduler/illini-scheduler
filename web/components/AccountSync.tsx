"use client";
import { useEffect } from "react";
import useSession from "./useSession";
import { changedSinceSync, syncNow } from "@/lib/account";

/** How often a signed-in tab looks for changes in this browser, and how long it waits after one before saving. */
const LOOK_MS = 3_000;
const WAIT_MS = 2_000;

/**
 * Signed in, keeps this browser and the account the same (#153, lib/account.ts): once when the page loads or the
 * sign-in starts, again when the tab comes back into view (another device may have saved), and a couple of seconds
 * after anything synced changes here. One sync at a time. Shows nothing; Your data says when it last saved.
 */
export default function AccountSync() {
  const session = useSession();
  const token = session?.token ?? null;
  useEffect(() => {
    if (!token) return;
    let busy = false;
    let again = false;
    let wait: number | undefined;
    const run = async () => {
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      try {
        await syncNow(token);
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
      if (busy || wait !== undefined) return;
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
