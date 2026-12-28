"use client";
import { useState } from "react";
import { type ApTable, IB_LEVEL, type IbLevel, isElective, nextTable, pickIbYear, pickYear, subOptions, testScores } from "@/lib/apcredit";
import { fmtDate, ILLINOIS_HOSTS } from "@/lib/format";
import type { MyState } from "@/lib/mycourses";
import DataLink from "../ui/DataLink";
import Icon from "../ui/Icon";
import Info from "../ui/Info";
import type { ExamSums } from "./MyCourses";
import { examKinds } from "./shared";

/**
 * Add an AP or IB exam: the exams in the chosen year's table, a score, the subscore when the AP table tells subscores
 * apart, and the level (Higher or Standard) for IB.
 */
export function ApForm({
  st,
  update,
  table,
  ibTable,
  testTable,
  error,
}: {
  st: MyState;
  update: (s: MyState) => void;
  table: ApTable | null;
  ibTable: ApTable | null;
  testTable: ApTable | null;
  error: boolean;
}) {
  const [kind, setKind] = useState<"AP" | "IB" | "ACT/SAT">("AP");
  const [examId, setExamId] = useState("");
  const [score, setScore] = useState("");
  const [sub, setSub] = useState("");
  const [level, setLevel] = useState<IbLevel | "">("");
  const year = table ? pickYear(table, st.year) : null;
  const next = table ? nextTable(table, year) : null;
  const ibYear = ibTable && year ? pickIbYear(ibTable, year) : null;
  const testYear = testTable && year ? pickIbYear(testTable, year) : null;
  const exams = kind === "AP" ? year?.exams : kind === "IB" ? ibYear?.exams : testYear?.exams;
  const exam = exams?.find((e) => e.id === examId);
  const subs = kind === "AP" && exam && score ? subOptions(exam, Number(score)) : [];
  const levels = kind === "IB" ? (exam?.levels ?? []) : [];
  const lvl = levels.length === 1 ? levels[0] : level;
  const ok = !!exam && !!score && (!subs.length || sub !== "") && (kind !== "IB" || (!!lvl && levels.includes(lvl)));
  const reset = () => {
    setExamId("");
    setScore("");
    setSub("");
    setLevel("");
  };
  return (
    <form
      className="space-y-2"
      aria-labelledby="ap-h"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        if (kind === "AP") {
          const next = { exam: examId, score: Number(score), sub: subs.length ? Number(sub) : null };
          update({ ...st, ap: [...st.ap.filter((a) => a.exam !== examId), next] });
        } else if (kind === "ACT/SAT") {
          update({ ...st, tests: [...st.tests.filter((a) => a.exam !== examId), { exam: examId, score: Number(score) }] });
        } else {
          update({ ...st, ib: [...st.ib.filter((a) => a.exam !== examId), { exam: examId, level: lvl as IbLevel, score: Number(score) }] });
        }
        reset();
      }}
    >
      <h4 id="ap-h" className="inline-flex items-center font-semibold text-heading">
        Add an AP, IB, ACT or SAT score
        <Info label="About exam credit">
          <span className="block">
            Credit comes from CITL&apos;s tables for your starting year. It&apos;s an estimate until it shows on your DARS report. Scores stay in this browser and the
            share link.
          </span>
          {next && (
            <span className="mt-1 block" data-testid="next-credit-table">
              These are CITL&apos;s newest tables. The {next.label} tables usually come out around {next.expected}; we add them then.
            </span>
          )}
        </Info>
      </h4>
      {error && (
        <p className="text-sm" role="alert">
          Couldn&apos;t load a credit table. Reload to try again.
        </p>
      )}
      <label className="block text-sm">
        <span className="text-muted">Starting term at Illinois</span>
        <select
          className="mt-0.5 w-full rounded border border-line bg-white px-2 py-1.5 text-base"
          value={year?.id ?? ""}
          disabled={!table}
          onChange={(e) => update({ ...st, year: e.target.value === table?.years[0]?.id ? "" : e.target.value })}
        >
          {!table && <option value="">Loading…</option>}
          {table?.years.map((y) => (
            <option key={y.id} value={y.id}>
              {y.entering}
            </option>
          ))}
        </select>
      </label>
      <div className="flex gap-1.5" role="group" aria-label="Exam type">
        {(["AP", "IB", "ACT/SAT"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => {
              setKind(k);
              reset();
            }}
            className={`rounded border px-3 text-sm leading-7 font-semibold ${kind === k ? "border-action bg-action-tint text-heading" : "border-line bg-white text-action hover:border-action"}`}
          >
            {k}
          </button>
        ))}
      </div>
      {kind === "ACT/SAT" && (
        <p className="text-sm text-muted" data-testid="test-hint">
          Only official scores sent with your application count; self-reported scores give a preliminary placement only.
        </p>
      )}
      {kind === "IB" && year && ibTable && !ibYear && (
        <p className="text-sm" data-testid="ib-no-table">
          IB credit here starts with students entering in {ibTable.years[ibTable.years.length - 1]?.entering}. For {year.label}, see{" "}
          <a href="https://citl.illinois.edu/current-cutoff-scores" className="font-semibold text-action underline" target="_blank" rel="noopener noreferrer">
            CITL&apos;s cutoff scores
          </a>{" "}
          and add the courses you get as credit above.
        </p>
      )}
      <div className="flex gap-2">
        <select
          className="min-w-0 flex-1 rounded border border-line bg-white px-2 py-1.5"
          aria-label={`${kind} exam`}
          value={examId}
          disabled={!exams}
          onChange={(e) => {
            setExamId(e.target.value);
            if (kind === "ACT/SAT") setScore(""); // ACT and SAT scores don't share a scale
            setSub("");
            setLevel("");
          }}
        >
          <option value="">{kind} exam</option>
          {exams?.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <select
          className="w-24 rounded border border-line bg-white px-2 py-1.5"
          aria-label="Score"
          value={score}
          disabled={!exams}
          onChange={(e) => {
            setScore(e.target.value);
            setSub("");
          }}
        >
          <option value="">Score</option>
          {(kind === "AP" ? [5, 4, 3, 2, 1] : kind === "IB" ? [7, 6, 5, 4, 3, 2, 1] : examId ? testScores(examId) : []).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </div>
      {levels.length > 1 && (
        <select className="w-full rounded border border-line bg-white px-2 py-1.5" aria-label="Level" value={level} onChange={(e) => setLevel(e.target.value as IbLevel | "")}>
          <option value="">Level</option>
          {levels.map((v) => (
            <option key={v} value={v}>
              {IB_LEVEL[v]} ({v})
            </option>
          ))}
        </select>
      )}
      {levels.length === 1 && <p className="text-sm text-muted">{IB_LEVEL[levels[0]]} only.</p>}
      {exam?.sub && subs.length > 0 && (
        <select className="w-full rounded border border-line bg-white px-2 py-1.5" aria-label={exam.sub} value={sub} onChange={(e) => setSub(e.target.value)}>
          <option value="">{exam.sub}</option>
          {subs.map((v) => (
            <option key={v} value={v}>
              {v === 0 ? `No ${exam.sub!.toLowerCase()}` : `${exam.sub} ${v}`}
            </option>
          ))}
        </select>
      )}
      <button
        type="submit"
        disabled={!ok}
        className="inline-flex items-center gap-1.5 rounded bg-action px-3 py-1.5 font-semibold text-white hover:bg-action-dark disabled:opacity-50"
      >
        <Icon name="plus" />
        Add exam
      </button>
      <p className="text-sm text-muted" data-testid="transfer-hint">
        Dual credit or community college courses: look each one up on{" "}
        <a href="https://www.transferology.com/school/illinois" className="font-semibold text-action underline" target="_blank" rel="noopener noreferrer">
          Transferology
        </a>
        , which Illinois uses for transfer equivalencies, then add the Illinois course above as AP, IB or transfer credit.
      </p>
    </form>
  );
}

/** A row of the credit list: the exam and its remove button, with what it gives under them, or between them when wide. */
const ROW = "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 px-2 py-1.5 text-sm sm:grid-cols-[14rem_minmax(0,1fr)_auto]";
const REMOVE = "col-start-2 row-start-1 -my-1 inline-flex size-8 shrink-0 items-center justify-center rounded text-muted hover:text-action sm:col-start-3";

/** What each AP or IB score gives: its courses (each can be switched off), CITL's placement message word for word, and notes. */
export function ApCredits({ st, update, exams }: { st: MyState; update: (s: MyState) => void; exams: ExamSums }) {
  const { year, sum, ibYear, ibSum, ibLoaded, testYear, testSum } = exams;
  const own = new Set(st.courses.map((c) => `${c.s} ${c.n}`));
  const collegeRows = !!sum?.results.some((r) => r.exam?.rows.some((x) => x.college));
  const toggle = (code: string, on: boolean) => update({ ...st, declined: on ? st.declined.filter((x) => x !== code) : [...st.declined, code] });
  const cards = [
    ...(sum?.results ?? []).map((r) => ({ r, kind: "AP" as const, table: year.label, remove: () => update({ ...st, ap: st.ap.filter((a) => a.exam !== r.score.exam) }) })),
    ...(ibSum?.results ?? []).map((r) => ({ r, kind: "IB" as const, table: ibYear?.label ?? "", remove: () => update({ ...st, ib: st.ib.filter((a) => a.exam !== r.score.exam) }) })),
    ...(testSum?.results ?? []).map((r) => ({
      r,
      kind: "ACT/SAT" as const,
      table: testYear?.label ?? "",
      remove: () => update({ ...st, tests: st.tests.filter((a) => a.exam !== r.score.exam) }),
    })),
  ];
  // IB scores without an IB table for this starting year still show, so they can be removed
  const orphans = ibLoaded && !ibYear ? st.ib : [];
  const tables = [...(st.ap.length ? [{ y: year, kind: "AP" }] : []), ...(st.ib.length && ibYear ? [{ y: ibYear, kind: "IB" }] : []),
    ...(st.tests.length && testYear ? [{ y: testYear, kind: "ACT/SAT" }] : []),
  ];
  return (
    <div data-testid="ap-credit">
      <h3 className="text-sm text-muted">Expected {examKinds(st)} credit</h3>
      {/* one row an exam: its name, the courses it gives and the placement message (#...) */}
      <ul className="mt-1 divide-y divide-line rounded border border-line bg-white">
        {cards.map(({ r, kind, table, remove }) => (
          <li key={`${kind}-${r.score.exam}`} className={ROW} data-exam={r.score.exam} data-kind={kind}>
              <span className="font-semibold">
                {r.label}
                {/* CITL's notes on the exam and where our copy differs: behind an (i), so the card is the credit and placement */}
                {(r.exam?.notes.length || r.row?.fix) && (
                  <Info label={`Notes on ${r.label}`} className="ml-0.5">
                    {r.exam?.notes.map((n) => (
                      <span key={n} className="mb-1 block" data-testid="exam-note">
                        {n}
                      </span>
                    ))}
                    {r.row?.fix && <span className="block" data-testid="exam-fix">Where our copy differs from CITL&apos;s table: {r.row.fix}</span>}
                  </Info>
                )}
              </span>
              <button type="button" className={REMOVE} aria-label={`Remove ${r.label}`} onClick={remove}>
                <Icon name="x" />
              </button>
            <div className="col-span-2 min-w-0 sm:col-span-1 sm:col-start-2 sm:row-start-1">
            {!r.exam ? (
              <p className="text-sm text-muted">Not in the {table} table.</p>
            ) : r.needsSub ? (
              <p className="text-sm">Remove this exam and add it again with your {r.exam.sub?.toLowerCase()} to see its credit.</p>
            ) : !r.row?.credit.length ? (
              <p className="text-sm text-muted">No credit for this score.</p>
            ) : (
              <ul className="flex flex-wrap gap-x-3 gap-y-1">
                {r.row.credit.map(([code, h]) => (
                  <li key={code}>
                    {own.has(code) ? (
                      <span className="text-sm">
                        <span className="font-semibold">{code}</span> <span className="text-muted">is already in your list</span>
                      </span>
                    ) : (
                      <label className="inline-flex items-center gap-1.5">
                        <input type="checkbox" className="size-4 accent-action" checked={!st.declined.includes(code)} onChange={(e) => toggle(code, e.target.checked)} />
                        <span className="font-semibold">{code}</span>
                        <span className="text-sm text-muted">
                          {h} hour{h === 1 ? "" : "s"}
                          {isElective(code) ? ", elective" : ""}
                        </span>
                      </label>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {r.row?.message && (
              <p className="text-sm text-muted">
                <span className="font-semibold">Placement:</span> {r.row.message}
              </p>
            )}
            </div>
          </li>
        ))}
        {orphans.map((a) => (
          <li key={`IB-${a.exam}`} className={ROW} data-exam={a.exam} data-kind="IB">
            <span className="font-semibold">
              IB {a.exam} {a.level}, {a.score}
            </span>
            <button type="button" className={REMOVE} aria-label={`Remove IB ${a.exam}`} onClick={() => update({ ...st, ib: st.ib.filter((x) => x.exam !== a.exam) })}>
              <Icon name="x" />
            </button>
            <p className="col-span-2 text-sm text-muted sm:col-span-1 sm:col-start-2 sm:row-start-1">No IB table here for students starting in {year.entering}.</p>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-sm text-muted">
        An estimate until it shows on your DARS report.
        {collegeRows && !st.program && " Calculus credit differs for Grainger engineering programs: choose your program to see yours."}
      </p>
      {/* the fine print, one tap away: the tables used, what unticking does and CITL's notes */}
      <details className="mt-1 text-sm text-muted">
        <summary className="cursor-pointer font-semibold text-action">About this credit</summary>
        {tables.map(({ y, kind }) => (
          <p key={kind} className="mt-2">
            From CITL&apos;s{" "}
            <DataLink href={y.source} hosts={ILLINOIS_HOSTS} className="font-semibold text-action underline" target="_blank" rel="noopener noreferrer">
              {y.label} {kind} credit table
            </DataLink>{" "}
            for students starting in {y.entering}, read {fmtDate(y.read_on)}.
          </p>
        ))}
        <p className="mt-1">
          Untick a course if you&apos;d rather take it than accept the credit (ask your advisor first). Elective credit such as MATH 1-- counts toward your hours.
        </p>
        {tables.map(
          ({ y, kind }) =>
            y.notes.length > 0 && (
              <div key={kind} className="mt-2" data-testid={kind === "AP" ? "ap-year-notes" : kind === "IB" ? "ib-year-notes" : "test-year-notes"}>
                <p className="font-semibold">
                  CITL&apos;s {kind} notes for {y.label}
                </p>
                <ul className="mt-0.5 list-disc space-y-0.5 pl-5">
                  {y.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              </div>
            ),
        )}
      </details>
    </div>
  );
}
