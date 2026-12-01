"use client";
import { useEffect, useState } from "react";
import { readSession, SESSION_EVENT, type Session } from "@/lib/session";

/**
 * The Illinois sign-in this tab has (lib/session.ts), kept up to date when it starts or ends anywhere on the page, and
 * dropped when it expires. Null before the page has loaded in the browser, and when signed out.
 */
export default function useSession(): Session | null {
  const [s, setS] = useState<Session | null>(null);
  useEffect(() => {
    const update = () => setS(readSession());
    update();
    window.addEventListener(SESSION_EVENT, update);
    // a sign-in lasts an hour: check once a minute so the header doesn't say signed in after it ends
    const t = window.setInterval(update, 60_000);
    return () => {
      window.removeEventListener(SESSION_EVENT, update);
      window.clearInterval(t);
    };
  }, []);
  return s;
}
