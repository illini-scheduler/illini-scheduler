"use client";
// Live buses (#97, D132): the next MTD departures from the stop nearest the class you're in or going to, when you ask.
// Only that stop's location goes to Illini Scheduler's API (GET /v1/departures), which asks MTD with its own key and
// keeps each stop's answer for a minute. Never your schedule, where you live or where you are.

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { nearestStop, nextClass } from "@/lib/commute";
import type { BuildingMap, Transit } from "@/lib/commute";
import { API_URL } from "@/lib/backend";
import type { Departure, DepartureAnswer } from "@/lib/departures";
import { fmtTime } from "@/lib/format";
import type { Schedule } from "@/lib/schedule";
import { inSession, type TermDates } from "@/lib/terms";
import Icon from "./ui/Icon";

const REFRESH_MS = 60_000;

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function Badge({ d }: { d: Departure }) {
  return (
    <span className="inline-block rounded px-1.5 font-semibold tnum" style={d.color ? { background: d.color, color: d.text_color || "#000" } : undefined}>
      {d.route}
    </span>
  );
}

export default function LiveBuses({ transit, buildings, schedule, dates }: { transit: Transit; buildings: BuildingMap; schedule: Schedule; dates: TermDates | null }) {
  const [now, setNow] = useState<Date | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "done" | "failed">("idle");
  const [answer, setAnswer] = useState<DepartureAnswer | null>(null);
  const id = useId();
  useEffect(() => setNow(new Date()), []);

  const target = useMemo(() => {
    if (!now || !dates || !inSession(dates, ymd(now))) return null;
    const bit = 1 << ((now.getDay() + 6) % 7); // Monday 1 ... Sunday 64
    const today = schedule.bundles
      .flatMap((b) => b.meetings)
      .filter((m) => m.d & bit && m.s !== null && m.e !== null)
      .map((m) => ({ course: m.course, s: m.s!, e: m.e!, b: m.b }));
    const c = nextClass(today, buildings, now.getHours() * 60 + now.getMinutes());
    const stop = c && nearestStop(transit, c.building);
    return c && stop ? { c, stop } : null;
  }, [now, dates, schedule, buildings, transit]);

  const stopLat = target?.stop.lat;
  const stopLon = target?.stop.lon;
  const load = useCallback(async () => {
    if (stopLat === undefined || stopLon === undefined) return;
    try {
      const res = await fetch(`${API_URL}/v1/departures?lat=${stopLat}&lon=${stopLon}`, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(String(res.status));
      setAnswer((await res.json()) as DepartureAnswer);
      setState("done");
    } catch {
      setState("failed");
    }
  }, [stopLat, stopLon]);

  // once asked for, refresh each minute while the tab is showing (the API answers a stop from its cache for a minute)
  const asked = state !== "idle";
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    if (!asked) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void loadRef.current();
    }, REFRESH_MS);
    return () => clearInterval(t);
  }, [asked]);

  if (!target) return null;
  const { c, stop } = target;

  return (
    <section aria-labelledby={`${id}-h`} className="space-y-2 rounded border border-line p-3" data-testid="live-buses">
      <h4 id={`${id}-h`} className="font-semibold text-heading">
        Buses right now
      </h4>
      <p>
        {c.state === "now" ? `You're in ${c.course}` : `Your next class is ${c.course} at ${fmtTime(c.s)}`}, in {c.building.name}. The nearest stop is{" "}
        <strong>{stop.name}</strong> ({stop.walk} min walk).
      </p>
      {state === "idle" && (
        <>
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded border border-action px-3 py-1.5 font-semibold text-action hover:bg-action-tint"
            onClick={() => {
              setState("loading");
              void load();
            }}
          >
            <Icon name="bus" />
            Show the next buses there
          </button>
          <p className="text-sm text-muted">Asks Illini Scheduler for that stop only. It never gets your schedule, where you live or where you are.</p>
        </>
      )}
      {state === "loading" && <p role="status">Asking MTD…</p>}
      {state === "failed" && (
        <p role="alert" data-testid="live-buses-failed">
          Live times aren&rsquo;t available right now, so the times above are MTD&rsquo;s timetable: scheduled, not live.{" "}
          <button type="button" className="font-semibold text-action underline" onClick={() => void load()}>
            Try again
          </button>
        </p>
      )}
      {answer && state === "done" && (
        <>
          {answer.departures.length ? (
            <ul className="space-y-1" data-testid="live-buses-list">
              {answer.departures.map((d, i) => (
                <li key={i} className="flex flex-wrap items-center gap-x-2" data-live={d.live ? "1" : "0"}>
                  <Badge d={d} />
                  <span>{d.headsign}</span>
                  <strong className="tnum">{d.minutes === 0 ? "Due" : `${d.minutes} min`}</strong>
                  {!d.live && <span className="text-sm text-muted">scheduled</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p data-testid="live-buses-none">No buses are due at {answer.stop.name} in the next hour.</p>
          )}
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
            <span>
              Read at {new Date(answer.read_at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}; refreshes each minute. {answer.credit}.
            </span>
            <button type="button" className="inline-flex items-center gap-1 font-semibold text-action underline" onClick={() => void load()}>
              <Icon name="refresh" />
              Refresh
            </button>
          </p>
        </>
      )}
    </section>
  );
}
