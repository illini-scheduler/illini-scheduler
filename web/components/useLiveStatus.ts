"use client";
import { useEffect, useState } from "react";
import { parseStatus, STATUS_URL, type Status } from "@/lib/status";

/**
 * The status file as this build saw it, then the live one from GitHub (D124.1), so an update shows within minutes
 * without a deploy. `live` is false until the browser is running the page. Automated browsers (the tests, Lighthouse)
 * keep the build's copy and see no banner, so a real incident can't change what a test sees; a test that wants them
 * sets navigator.webdriver to false.
 */
export function useLiveStatus(initial: Status | null): { status: Status | null; live: boolean } {
  const [status, setStatus] = useState(initial);
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (navigator.webdriver) return;
    setLive(true);
    let gone = false;
    fetch(STATUS_URL, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const s = parseStatus(j);
        if (s && !gone) setStatus(s);
      })
      .catch(() => {}); // offline, or GitHub is down: the build's copy stays
    return () => {
      gone = true;
    };
  }, []);
  return { status, live };
}
