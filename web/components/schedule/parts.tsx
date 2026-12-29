"use client";
import { useEffect, useId, useRef, useState } from "react";
import type { Backup, SectionBackups } from "@/lib/backups";
import { daysStr, fmtDate, fmtGpa, fmtTime } from "@/lib/format";
import { BOOKSTORE_COPIED, BOOKSTORE_URL, DAY1ACCESS_LIST_URL, type MaterialsCost } from "@/lib/materials";
import type { Eligibility } from "@/lib/restrictions";
import type { Schedule } from "@/lib/schedule";
import CopyButton from "../CopyButton";
import { Badge } from "../ui/Badge";
import Expandable from "../ui/Expandable";
import Icon from "../ui/Icon";
import Info from "../ui/Info";
import { fmtHours } from "./shared";

/** The top schedules side by side, so trade-offs (GPA vs days off vs start time) are visible at a glance. */
function diffFromFirst(first: Schedule, s: Schedule): string {
  const parts = s.bundles
    .filter((b) => first.bundles.find((x) => x.course === b.course)?.crns.join() !== b.crns.join())
    .map((b) => `${b.course} ${b.sections.map((x) => x.code).join("+")}`);
  return parts.join(", ") || "same sections";
}

/** The lecture's professor score, and "Best pick" when they're the course's top-scored professor this term (#49). */
export function ProfBadge({ name, score, best }: { name: string; score: number; best: boolean }) {
  return (
    <span data-testid="prof-pick" data-best={best || undefined} title={`${name}: best-pick score ${score} of 100, as on the course page`}>
      <Badge icon={best ? "award" : undefined}>{best ? `Best pick, ${score}` : `Professor score ${score}`}</Badge>
    </span>
  );
}

export function CompareTop({ schedules, idx, onPick }: { schedules: Schedule[]; idx: number; onPick: (i: number) => void }) {
  const [n, setN] = useState(8);
  const id = useId();
  const span = (s: Schedule) => (s.stats.earliest === null ? "–" : `${fmtTime(s.stats.earliest)}–${fmtTime(s.stats.latest)}`.replace(/:00/g, ""));
  return (
    <Expandable summary={`Compare the top schedules (${Math.min(n, schedules.length)})`} className="border-t border-line pt-3">
      <div className="mt-2 overflow-x-auto rounded border border-line" role="region" aria-labelledby={id} tabIndex={0} data-testid="compare-top">
        <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
          <caption id={id} className="sr-only">
            The top schedules side by side
          </caption>
          <thead className="bg-panel text-heading">
            <tr>
              {["#", "Expected GPA", "Days off", "Day span", "Gaps a week", "What's different"].map((h) => (
                <th key={h} scope="col" className="px-2 py-1.5 font-semibold whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {schedules.slice(0, n).map((s, i) => (
              <tr key={i} className={`border-t border-line ${i === idx ? "bg-action-tint font-semibold" : "hover:bg-panel"}`} aria-current={i === idx ? "true" : undefined}>
                <td className="px-2 py-1.5">
                  <button type="button" className="font-semibold text-action underline" onClick={() => onPick(i)} aria-label={`Show schedule ${i + 1}`}>
                    {i + 1}
                  </button>
                </td>
                <td className="px-2 py-1.5 tnum">{s.stats.expectedGpa === null ? "–" : fmtGpa(s.stats.expectedGpa)}</td>
                <td className="px-2 py-1.5">{s.stats.daysOff.join(", ") || "none"}</td>
                <td className="px-2 py-1.5 tnum whitespace-nowrap">{span(s)}</td>
                <td className="px-2 py-1.5 tnum">{fmtHours(s.stats.gapMinutes)}</td>
                <td className="px-2 py-1.5">{i === 0 ? <span className="text-muted">Top pick</span> : diffFromFirst(schedules[0], s)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {schedules.length > n && (
        <button type="button" className="mt-2 font-semibold text-action hover:underline" onClick={() => setN((x) => x + 10)}>
          Show {Math.min(10, schedules.length - n)} more
        </button>
      )}
    </Expandable>
  );
}

/** "$55.36", "From $55.36" when an item or a course has no price, "Not listed" with no price at all: never $0 (#63). */
export function costText(c: MaterialsCost): string {
  if (c.total === null) return "Not listed";
  const sum = `$${c.total.toFixed(2)}`;
  return c.unlisted.length || c.lines.some((l) => l.amount === null) ? `From ${sum}` : sum;
}

/** What the estimated materials cost adds up, item by item, and which courses it can't speak for (#63). */
export function CostInfo({ cost, mismatches, confirmed }: { cost: MaterialsCost; mismatches: string[]; confirmed: string[] }) {
  return (
    <Info label="What the materials estimate adds up">
      {cost.lines.map((l) => (
        <span key={`${l.courses.join()} ${l.title}`} className="mb-1 block">
          {l.courses.join(", ")}: {l.title}, {l.price ? `${l.price} as of ${fmtDate(l.readOn)}` : "price not listed"}
          {l.day1access && " (charged unless you opt out)"}
          {l.day1access && confirmed.includes(l.courses[0]) && `. Confirmed price, based on 2 sources: Course Explorer and the bookstore's list (copied ${fmtDate(BOOKSTORE_COPIED)}).`}
        </span>
      ))}
      {cost.unlisted.length > 0 && <span className="mb-1 block">No required item found for {cost.unlisted.join(", ")}, which may still need things.</span>}
      {mismatches.map((t) => (
        <span key={t} className="mb-1 block">
          {t} Copied {fmtDate(BOOKSTORE_COPIED)}; we can&apos;t tell which is right.
        </span>
      ))}
      {(mismatches.length > 0 || cost.lines.some((l) => l.day1access && !confirmed.includes(l.courses[0]))) && (
        <span className="mb-1 block">
          The bookstore can list a different Day1Access price:{" "}
          <a href={DAY1ACCESS_LIST_URL} className="underline" target="_blank" rel="noopener noreferrer">
            compare its list
          </a>
          .
        </span>
      )}
      <span className="block">
        From Course Explorer and official course pages. Check your syllabus and{" "}
        <a href={BOOKSTORE_URL} className="underline" target="_blank" rel="noopener noreferrer">
          the bookstore
        </a>
        .
      </span>
    </Info>
  );
}

/** One "Save or share" menu (#239): the calendar file, the share link and Ask your AI. */
export function SaveMenu({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button
        ref={toggle}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded border border-line bg-white px-3 font-semibold leading-9 hover:border-action hover:text-action"
        data-testid="save-menu-toggle"
      >
        Save or share
        <Icon name="chevronDown" className={`transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
      </button>
      <div id={id} hidden={!open} className="absolute left-0 z-30 mt-1 w-96 max-w-[calc(100vw-2rem)] rounded border border-line bg-white p-1 shadow-lg" data-testid="save-menu">
        {children}
      </div>
    </div>
  );
}

/** A section's restriction for this student (#81): left out, unclear, or restricted to students like them. */
export function RestrictionBadge({ e }: { e: Eligibility | undefined }) {
  if (!e || e.status === "open") return null;
  const label = e.status === "no" ? "Not for you" : e.status === "maybe" ? "Restricted" : "Restricted: you qualify";
  return (
    <span data-testid="restriction" data-status={e.status} title={e.because.join(" ")}>
      <Badge icon={e.status === "ok" ? "check" : "alert"}>{label}</Badge>
    </span>
  );
}

/** The backup under one section of the shown schedule (#76): its first choice inline, the others behind "more". */
export function BackupLine({ info, onUse }: { info: SectionBackups | undefined; onUse: (bk: Backup) => void }) {
  if (!info) return null;
  const desc = (bk: Backup) => {
    const times = bk.changed
      .flatMap((x) => x.meetings.map((m) => (m.s === null ? "no set time" : `${daysStr(m.d)} ${fmtTime(m.s)}–${fmtTime(m.e)}`)))
      .join("; ");
    const why = [bk.sameTime ? "same time" : null, bk.sameProf ? "same professor" : null].filter(Boolean).join(", ");
    return { times, why };
  };
  const row = (bk: Backup, first: boolean) => {
    const { times, why } = desc(bk);
    return (
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1" data-testid={first ? "backup" : "backup-more"}>
        {first && <span className="font-semibold text-heading">Backup:</span>}
        <span>
          {bk.changed.map((x) => `${x.code} ${x.type}`).join(" + ")} <span className="tnum">{times}</span>
        </span>
        {bk.changed.map((x) => (
          <CopyButton key={x.crn} text={x.crn} />
        ))}
        {why && <span className="text-sm text-muted">{why}</span>}
        <button type="button" className="font-semibold text-action underline" onClick={() => onUse(bk)} aria-label={`Use ${bk.changed.map((x) => x.code).join(" + ")} instead of ${info.section.code} for ${info.course}`}>
          Use this instead
        </button>
      </span>
    );
  };
  if (!info.backups.length)
    return (
      <span className="w-full text-sm text-muted" data-testid="no-backup">
        {info.none}
      </span>
    );
  return (
    <div className="w-full border-l-2 border-line pl-3 text-sm">
      {row(info.backups[0], true)}
      {info.backups.length > 1 && (
        <details>
          <summary className="cursor-pointer text-action">
            {info.backups.length - 1} more backup{info.backups.length > 2 ? "s" : ""}
          </summary>
          <div className="mt-1 space-y-1">{info.backups.slice(1).map((bk) => <div key={bk.bundle.crns.join()}>{row(bk, false)}</div>)}</div>
        </details>
      )}
    </div>
  );
}
