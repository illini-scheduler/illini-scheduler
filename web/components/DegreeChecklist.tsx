"use client";
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { allCredits, apCredit, creditCourses, IB_LEVEL, ibCredit, isElective, isGrainger, nextTable, pickIbYear, pickYear, subOptions, testCredit, testScores, type ApSummary, type ApTable, type ApYear, type IbLevel } from "@/lib/apcredit";
import { alsoCounts, evaluate, hoursSoFar, hydrate, needText, listedByHand, notOpenRules, options, overlapChecks, parseHours, planLinks, programCourses, rankCourse, rankTeachers, trackSlug, withTrack, type Degree, type DegreeCourse, type DegreeIndex, type Evaluation, type GroupResult, type GroupStatus, type HoursSoFar, type OverlapCheck, type Ranked } from "@/lib/degree";
import { courseHref, dataUrl, fmtDate, fmtGpa, fmtInt, ILLINOIS_HOSTS, termLabel } from "@/lib/format";
import { EMPTY, MAX_MINORS, minorTick, onMineChange, pickedTrack, readMine, sameState, setTrack, STATUS_LABEL, stateFromParams, stateToParams, ticksOf, writeMine, type CourseStatus, type MyCourse, type MyState } from "@/lib/mycourses";
import { onLinkStateChange, readLinkState, writeLinkState } from "@/lib/linkstate";
import { COURSE_DRAG, finishTerms, isEmptyPlan, planTerms, type FinishAt } from "@/lib/plan";
import { shortProgramName } from "@/lib/programs";
import type { ScorePriors } from "@/lib/score";
import type { SearchIndex } from "@/lib/types";
import { useAboutYou } from "@/lib/useAboutYou";
import { useWeights } from "@/lib/weights";
import AboutYouFields from "./AboutYouFields";
import AddToCart from "./AddToCart";
import DataLink from "./ui/DataLink";
import CopyButton from "./CopyButton";
import CoursePicker from "./CoursePicker";
import FourYearPlan from "./FourYearPlan";
import ScoreBreakdown from "./course/ScoreBreakdown";
import { NextCourses, PrereqLine, PrereqMe } from "./Prereq";
import { NOBODY, type AboutYou } from "@/lib/restrictions";
import ProgramPicker from "./ProgramPicker";
import ScorePaste from "./ScorePaste";
import TranscriptPaste from "./TranscriptPaste";
import { loadIndex } from "./SearchBox";
import { Badge } from "./ui/Badge";
import CourseRow, { CourseRowHeader, type CourseCols } from "./ui/CourseRow";
import Expandable from "./ui/Expandable";
import Icon, { type IconName } from "./ui/Icon";
import Info from "./ui/Info";
import WeightsControl from "./WeightsControl";

const COLS: CourseCols = { score: true, gpa: true, best: true, rmp: true, next: true, action: true };
const SHOW = 5;
// the arrows that step through a course's professors
const STEP = "inline-flex size-7 items-center justify-center rounded border border-line bg-white text-action hover:border-action";

const STATUS: Record<GroupStatus, { label: string; icon: IconName; cls: string }> = {
  done: { label: "Done", icon: "check", cls: "bg-heading text-white" },
  in_progress: { label: "In progress", icon: "check", cls: "bg-action-tint text-heading" },
  partial: { label: "Partly done", icon: "minus", cls: "border border-heading text-heading" },
  open: { label: "Open", icon: "plus", cls: "border border-line text-ink" },
};

function StatusBadge({ status }: { status: GroupStatus }) {
  const s = STATUS[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded px-1.5 text-sm font-semibold whitespace-nowrap leading-6 ${s.cls}`}>
      <Icon name={s.icon} />
      {s.label}
    </span>
  );
}

const getJson = <T,>(path: string): Promise<T> =>
  fetch(dataUrl(path)).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json() as Promise<T>;
  });

// Gen-ed courses are the same for every program: one shared file, loaded once.
let genedCache: Promise<Record<string, DegreeCourse>> | null = null;
const loadDegree = (id: string): Promise<Degree> => {
  if (!genedCache) {
    genedCache = getJson<Record<string, DegreeCourse>>("degrees/gened-courses.json");
    genedCache.catch(() => (genedCache = null));
  }
  return Promise.all([getJson<Degree>(`degrees/${id}.json`), genedCache]).then(([deg, gened]) => hydrate(deg, gened));
};

// CITL's AP, IB and ACT/SAT credit tables (pipeline/ap_credit.py), one small file each with every entering year.
const tableCache = new Map<string, Promise<ApTable>>();
const loadTable = (file: "ap-credit.json" | "ib-credit.json" | "test-credit.json"): Promise<ApTable> => {
  let p = tableCache.get(file);
  if (!p) {
    p = getJson<ApTable>(file);
    tableCache.set(file, p);
    p.catch(() => tableCache.delete(file));
  }
  return p;
};

/** "AP", "IB and ACT/SAT", "AP, IB and ACT/SAT": the kinds named, in that order ("AP" when none is). */
function kindList(ap: unknown, ib: unknown, test: unknown): string {
  const k = [ap && "AP", ib && "IB", test && "ACT/SAT"].filter((x): x is string => !!x);
  return k.length > 1 ? `${k.slice(0, -1).join(", ")} and ${k[k.length - 1]}` : (k[0] ?? "AP");
}
const examKinds = (st: MyState) => kindList(st.ap.length, st.ib.length, st.tests.length);

/** "AP credit", "IB credit", "ACT/SAT credit" or a mix, from the exam labels a course's credit came from. */
function examCreditLabel(from: string): string {
  return `${kindList(/(^|; )AP /.test(from), /(^|; )IB /.test(from), /(^|; )(ACT|SAT) /.test(from))} credit`;
}

export default function DegreeChecklist({ programs, meta }: { programs: DegreeIndex; meta: { next_term: string; score_priors: ScorePriors | null } }) {
  const [st, setSt] = useState<MyState>(EMPTY);
  const [shared, setShared] = useState<MyState | null>(null); // your own list, kept while a shared link is open
  const [ready, setReady] = useState(false);
  const [fullDeg, setDeg] = useState<Degree | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fullMinorDegs, setMinorDegs] = useState<Record<string, Degree>>({});
  const [minorErrors, setMinorErrors] = useState<Record<string, string>>({});
  const majors = useMemo(() => programs.filter((p) => (p.type ?? "major") === "major"), [programs]);
  const selectedMajor = majors.find((p) => p.id === st.program);
  // certificates (#113) sit in the minor slots: picked beside the major, carried in the same mn= link parameter
  const minors = useMemo(() => programs.filter((p) => p.type === "minor" || p.type === "certificate"), [programs]);
  const [index, setIndex] = useState<SearchIndex | null>(null);
  const [apTable, setApTable] = useState<ApTable | null>(null);
  const [apError, setApError] = useState(false);
  const [ibTable, setIbTable] = useState<ApTable | null>(null);
  const [ibError, setIbError] = useState(false);
  const [testTable, setTestTable] = useState<ApTable | null>(null);
  const [testError, setTestError] = useState(false);
  const weights = useWeights();
  const { about, setAbout } = useAboutYou(); // level and standing, shared with the schedule builder (#243)

  // Start from the link if it carries a list; never overwrite a saved list without asking.
  useEffect(() => {
    const fromUrl = stateFromParams(readLinkState(window.location));
    const saved = readMine();
    let start = fromUrl ?? saved;
    if (fromUrl && (saved.courses.length || saved.ap.length || saved.ib.length || saved.tests.length || !isEmptyPlan(saved.plan)) && !sameState(saved, fromUrl)) setShared(saved);
    else if (fromUrl) writeMine(fromUrl);
    if (!start.program && majors.length === 1) start = { ...start, program: majors[0].id };
    setSt(start);
    setReady(true);
    loadIndex().then(setIndex).catch(() => setIndex(null));
    loadTable("ap-credit.json")
      .then(setApTable)
      .catch(() => setApError(true));
    loadTable("ib-credit.json")
      .then(setIbTable)
      .catch(() => setIbError(true));
    loadTable("test-credit.json")
      .then(setTestTable)
      .catch(() => setTestError(true));
    return onMineChange(() => {
      setShared(null);
      setSt(readMine());
    });
  }, [majors]);

  const update = (next: MyState) => {
    setSt(next);
    if (!shared) writeMine(next);
  };

  // The checklist lives after `#` in the address, which is never sent to a server (#475); an old `?` link moves there.
  const written = useRef<string | null>(null);
  useEffect(() => {
    if (!ready) return;
    const params = new URLSearchParams();
    stateToParams(st, params);
    written.current = writeLinkState(params);
  }, [st, ready]);
  useEffect(() => onLinkStateChange(() => written.current), []);

  useEffect(() => {
    if (!st.program) return;
    setDeg(null);
    setError(null);
    loadDegree(st.program)
      .then(setDeg)
      .catch((e: Error) => setError(e.message));
  }, [st.program]);

  // each minor's file loads once; removing a minor keeps it, so picking it again is instant
  // (the second major's file loads and evaluates the same way, so it shares this cache)
  const minorKey = [...st.minors, ...(st.major2 ? [st.major2] : [])].join(",");
  useEffect(() => {
    for (const id of minorKey ? minorKey.split(",") : []) {
      if (fullMinorDegs[id] || minorErrors[id]) continue;
      loadDegree(id)
        .then((d) => setMinorDegs((m) => ({ ...m, [id]: d })))
        .catch((e: Error) => setMinorErrors((m) => ({ ...m, [id]: e.message })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [minorKey]);

  // AP, IB and ACT/SAT scores become "credit" courses at CITL's hours; the college picks the Grainger rows for Calculus.
  // All use the tables for the same entering year. RHET 105 from both an English exam and ACT English counts once.
  const grainger = isGrainger(programs.find((p) => p.id === st.program)?.college);
  const apYear = apTable ? pickYear(apTable, st.year) : null;
  const ibYear = ibTable && apYear ? pickIbYear(ibTable, apYear) : null;
  const apSum = useMemo(() => (apYear && st.ap.length ? apCredit(apYear, st.ap, grainger) : null), [apYear, st.ap, grainger]);
  const ibSum = useMemo(() => (ibYear && st.ib.length ? ibCredit(ibYear, st.ib) : null), [ibYear, st.ib]);
  const testYear = testTable && apYear ? pickIbYear(testTable, apYear) : null;
  const testSum = useMemo(() => (testYear && st.tests.length ? testCredit(testYear, st.tests) : null), [testYear, st.tests]);
  const allCourses = useMemo(
    () => [...st.courses, ...creditCourses(allCredits(apSum, ibSum, testSum), st.declined, st.courses)],
    [st.courses, st.declined, apSum, ibSum, testSum],
  );
  const estimated = useMemo(() => allCourses.filter((c) => c.ap), [allCourses]);
  const apReady = (!st.ap.length || !!apTable || apError) && (!st.ib.length || (!!ibTable && !!apTable) || ibError || apError) && (!st.tests.length || (!!testTable && !!apTable) || testError || apError);
  // a program with tracks shows only the picked one (the others stay in its picker)
  const deg = useMemo(() => (fullDeg ? withTrack(fullDeg, pickedTrack(st.tracks, fullDeg.id)) : null), [fullDeg, st.tracks]);
  const minorDegs = useMemo(
    () => Object.fromEntries(Object.entries(fullMinorDegs).map(([id, d]) => [id, withTrack(d, pickedTrack(st.tracks, id))])),
    [fullMinorDegs, st.tracks],
  );
  const majorTicks = useMemo(() => ticksOf(st.ticked), [st.ticked]);
  const ev = useMemo(() => (deg && apReady ? evaluate(deg, allCourses, majorTicks) : null), [deg, apReady, allCourses, majorTicks]);
  const minorEvs = useMemo(
    () => new Map(st.minors.map((id) => [id, minorDegs[id] && apReady ? evaluate(minorDegs[id], allCourses, ticksOf(st.ticked, id)) : null])),
    [st.minors, st.ticked, minorDegs, apReady, allCourses],
  );
  const minorOverlap = useMemo(() => sharedByMinors(minorEvs), [minorEvs]);
  // the second major (#400), and the courses that count toward both majors
  const major2Deg = st.major2 ? minorDegs[st.major2] : undefined;
  const major2Ev = useMemo(
    () => (major2Deg && apReady ? evaluate(major2Deg, allCourses, ticksOf(st.ticked, st.major2)) : null),
    [major2Deg, st.ticked, st.major2, apReady, allCourses],
  );
  const bothMajors = useMemo(() => (ev && major2Ev ? [...ev.usedBy.keys()].filter((c) => major2Ev.usedBy.has(c)) : []), [ev, major2Ev]);
  // coursework a minor needs distinct from the major (#112): the major's own requirements (both majors', with a second one), and each other minor's
  const majorUses = useMemo(() => new Set([...(ev ? programCourses(ev) : []), ...(major2Ev ? programCourses(major2Ev) : [])]), [ev, major2Ev]);
  const minorUses = useMemo(() => new Map([...minorEvs].map(([id, e]) => [id, e ? programCourses(e) : new Set<string>()])), [minorEvs]);
  const patterns = useMemo(() => new Map(index?.courses.map((c) => [`${c.s} ${c.n}`, c.o]) ?? []), [index]);
  const indexHours = useMemo(() => new Map(index?.courses.map((c) => [`${c.s} ${c.n}`, parseHours(c.c)?.[0] ?? 0]) ?? []), [index]);
  const creditHours = (code: string) => allCourses.find((c) => `${c.s} ${c.n}` === code)?.hours ?? indexHours.get(code) ?? 0;
  const generatedOn = majors.find((p) => p.id === st.program)?.generated;
  const nameOf = (id: string) => [...minors, ...majors].find((p) => p.id === id)?.program ?? id;
  const taken = useMemo(() => new Set(allCourses.map((c) => `${c.s} ${c.n}`)), [allCourses]);
  const lookup = useMemo(() => {
    const byCode = new Map(index?.courses.map((c) => [`${c.s} ${c.n}`, c.c]) ?? []);
    return (code: string) => deg?.courses[code]?.cr ?? parseHours(byCode.get(code));
  }, [deg, index]);
  const hours = useMemo(() => (deg ? hoursSoFar(allCourses, lookup) : null), [deg, allCourses, lookup]);
  // the term each requirement gets finished in, once the plan has courses (#114)
  const terms = useMemo(() => planTerms(st.plan, meta.next_term), [st.plan, meta.next_term]);
  const planning = Object.keys(st.plan.terms).length > 0;
  const finish = useMemo(() => (deg && apReady && planning ? finishTerms(deg, allCourses, majorTicks, st.plan, terms) : null), [deg, apReady, planning, allCourses, majorTicks, st.plan, terms]);
  const major2Finish = useMemo(
    () => (major2Deg && apReady && planning ? finishTerms(major2Deg, allCourses, ticksOf(st.ticked, st.major2), st.plan, terms) : null),
    [major2Deg, st.ticked, st.major2, apReady, planning, allCourses, st.plan, terms],
  );
  const minorFinish = useMemo(
    () => new Map(st.minors.map((id) => [id, minorDegs[id] && apReady && planning ? finishTerms(minorDegs[id], allCourses, ticksOf(st.ticked, id), st.plan, terms) : null])),
    [st.minors, st.ticked, minorDegs, apReady, planning, allCourses, st.plan, terms],
  );
  const apHours = allCourses.reduce((t, c) => t + (c.hours ?? 0), 0);
  // About you for prerequisites' class standing and "Restricted to" rules (#401): step 1's level and standing, and the
  // major and minors picked here (from this page's state, so a shared link is judged by its own program)
  const me = useMemo<AboutYou>(
    () => ({
      ...NOBODY,
      ...about,
      program: selectedMajor ? { name: selectedMajor.program, college: selectedMajor.college } : null,
      minors: st.minors.flatMap((id) => minors.filter((p) => p.id === id).map((p) => ({ name: p.program }))),
    }),
    [about, selectedMajor, st.minors, minors],
  );

  // Until the saved list (or the link's) has been read, hold the space instead of flashing an empty checklist.
  if (!ready) return <div className="min-h-screen" aria-busy="true" />;
  return (
    <PrereqMe.Provider value={me}>
    <div className="space-y-8">
      {shared && (
        <div className="rounded bg-panel p-4" role="status">
          You opened a shared checklist. Your own list ({shared.courses.length} course{shared.courses.length === 1 ? "" : "s"}
          {shared.ap.length ? `, ${shared.ap.length} AP exam${shared.ap.length === 1 ? "" : "s"}` : ""}
          {shared.ib.length ? `, ${shared.ib.length} IB exam${shared.ib.length === 1 ? "" : "s"}` : ""}) is untouched.
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded bg-action px-3 py-1.5 font-semibold text-white hover:bg-action-dark"
              onClick={() => {
                writeMine(st);
                setShared(null);
              }}
            >
              Use this list
            </button>
            <button
              type="button"
              className="rounded border border-action bg-white px-3 py-1.5 font-semibold text-action hover:bg-action-tint"
              onClick={() => {
                setSt(shared);
                setShared(null);
              }}
            >
              Back to my list
            </button>
          </div>
        </div>
      )}

      <Step n={1} title="Your program" summary={programSummary(selectedMajor, majors.find((p) => p.id === st.major2), st.minors.flatMap((id) => minors.filter((p) => p.id === id)))}>
        {/* grid-cols-1 (minmax(0, 1fr)) so a long <select> option can't widen the column past a phone screen */}
        <div className="grid max-w-4xl grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
          <ProgramPicker
            programs={majors}
            value={st.program}
            // picking the second major as the first moves it out of the second slot
            onChange={(program) => update({ ...st, program, ...(st.major2 === program && { major2: "", ticked: st.ticked.filter((t) => !t.startsWith(minorTick(program))) }) })}
            label="Major"
            idPrefix="program"
            noun={["major", "majors"]}
            hint="finance, CS, MCB"
          />
          {st.program && majors.length > 1 && (
            <ProgramPicker
              programs={majors.filter((p) => p.id !== st.program)}
              value={st.major2}
              // a different second major starts with none of the old one's boxes ticked
              onChange={(next) => update({ ...st, major2: next, ticked: st.major2 ? st.ticked.filter((t) => !t.startsWith(minorTick(st.major2))) : st.ticked })}
              label={
                <>
                  Second major <span className="font-normal text-muted">(dual or additional, optional)</span>
                </>
              }
              idPrefix="major-2"
              noun={["major", "majors"]}
              hint="finance, CS, MCB"
              clearable
            />
          )}
          {minors.length > 0 &&
            [...st.minors, ...(st.minors.length < MAX_MINORS ? [""] : [])].map((id, k) => (
              <ProgramPicker
                key={`${k}-${id}`}
                // a minor you've already picked isn't offered again
                programs={minors.filter((p) => p.id === id || !st.minors.includes(p.id))}
                value={id}
                disabledReason={(p) => (selectedMajor && notOpenRules(p, selectedMajor).length ? selectedMajor.program : null)}
                // a different minor starts with none of the old one's boxes ticked; removing one moves the next up
                onChange={(next) => {
                  const list = [...st.minors];
                  if (next) list[k] = next;
                  else list.splice(k, 1);
                  update({ ...st, minors: list.filter((m, i) => m && list.indexOf(m) === i), ticked: id ? st.ticked.filter((t) => !t.startsWith(minorTick(id))) : st.ticked });
                }}
                label={
                  id ? (
                    MINOR_LABELS[k]
                  ) : (
                    <>
                      {k ? "Another minor or certificate" : "Minor or certificate"} <span className="font-normal text-muted">(optional)</span>
                    </>
                  )
                }
                idPrefix={k ? `minor-${k + 1}` : "minor"}
                noun={["minor or certificate", "minors and certificates"]}
                hint="business, CS, neuroscience"
                clearable
              />
            ))}
          <div role="group" aria-label="Level and class standing" data-testid="degree-about-you">
            <AboutYouFields about={about} setAbout={setAbout} term={meta.next_term} />
          </div>
        </div>
      </Step>

      <Step n={2} title="What you've taken">
        <div className="grid grid-cols-1 gap-x-8 gap-y-6 lg:grid-cols-[26rem_minmax(0,1fr)]">
          <AddTaken
            st={st}
            update={update}
            deg={deg}
            index={index}
            apTable={apTable}
            ibTable={ibTable}
            testTable={testTable}
            tableError={apError || ibError || testError}
            estimated={estimated}
          />
          <MyCourseList
            st={st}
            update={update}
            deg={deg}
            index={index}
            exams={apReady && apYear ? { year: apYear, sum: apSum, ibYear, ibSum, ibLoaded: !!ibTable, testYear, testSum } : null}
          />
        </div>
      </Step>

      <Step n={3} title="What's left">
      <section aria-label="Requirements" className="min-w-0">
          {!st.program && <p className="text-muted">Choose a major{minors.length ? " (and your minors, if you have any)" : ""} to see its requirements.</p>}
          {error && (
            <p className="flex items-start gap-2" role="alert">
              <Icon name="alert" className="mt-1" />
              Couldn&apos;t load the requirements ({error}). Reload to try again.
            </p>
          )}
          {generatedOn && (
            // From the program index embedded in the page, so it shows before the program's own file has loaded.
            <p className="mb-6 flex max-w-3xl items-start gap-2 rounded bg-panel p-3" data-testid="generated-note">
              <Icon name="info" className="mt-1 shrink-0 text-heading" />
              <span>
                Read automatically from the catalog page on {fmtDate(generatedOn)}. Course lists, alternatives and &ldquo;select N&rdquo; rules come
                straight from its tables; rules the catalog writes out in words (electives, concentrations) are shown in its own words for you to tick
                when you&apos;ve met them. Check the catalog page before you rely on it.
              </span>
            </p>
          )}
          {st.program && !ev && !error && <p className="min-h-screen text-muted">Loading requirements…</p>}
          {deg && ev && <Checklist deg={deg} results={ev.results} st={st} update={update} taken={taken} meta={meta} weights={weights} hours={hours} apHours={apHours} tickPrefix="" finish={finish} />}
      </section>

      {st.major2 && (
        <section aria-label={`${nameOf(st.major2)} requirements`} className="min-w-0 border-t-4 border-heading pt-6" data-testid="major2-checklist" data-major2={st.major2}>
          {minorErrors[st.major2] && (
            <p className="flex items-start gap-2" role="alert">
              <Icon name="alert" className="mt-1" />
              Couldn&apos;t load the second major&apos;s requirements ({minorErrors[st.major2]}). Reload to try again.
            </p>
          )}
          <p className="mb-4 flex max-w-3xl items-start gap-2 rounded bg-panel p-3">
            <Icon name="info" className="mt-1 shrink-0 text-heading" />
            <span>
              Your courses are checked against both majors. Colleges set their own rules for a second major and for how many hours can count toward both, so check
              each major&apos;s catalog page and ask your advisor.{" "}
              {majors.find((p) => p.id === st.major2)?.generated && (
                <>This was read automatically from its page on {fmtDate(majors.find((p) => p.id === st.major2)!.generated!)}; check that page before you rely on it.</>
              )}
            </span>
          </p>
          {bothMajors.length > 0 && (
            <p className="mb-4 flex max-w-3xl items-start gap-2 rounded bg-panel p-3" data-testid="major2-overlap">
              <Icon name="alert" className="mt-1 shrink-0 text-heading" />
              <span>
                {bothMajors.map((c, i) => (
                  <span key={c}>
                    {i > 0 && "; "}
                    <strong>{c}</strong>
                  </span>
                ))}{" "}
                count{bothMajors.length === 1 ? "s" : ""} toward both majors here. The catalog doesn&apos;t give a rule we can read for one course counting toward two majors, so
                {bothMajors.length === 1 ? " it's" : " they're"} counted in both: ask your advisor.
              </span>
            </p>
          )}
          {!major2Ev && !minorErrors[st.major2] && <p className="text-muted">Loading the second major&apos;s requirements…</p>}
          {major2Deg && major2Ev && (
            <Checklist deg={major2Deg} results={major2Ev.results} st={st} update={update} taken={taken} meta={meta} weights={weights} hours={null} apHours={0} tickPrefix={minorTick(st.major2)} finish={major2Finish} second />
          )}
        </section>
      )}

      {st.minors.map((id, k) => {
        const minorDeg = minorDegs[id];
        const minorEv = minorEvs.get(id);
        const minorGeneratedOn = minors.find((p) => p.id === id)?.generated;
        const eligibilityRules = minorDeg && selectedMajor ? notOpenRules(minorDeg, selectedMajor) : [];
        const overlap = [...minorOverlap].filter(([, ids]) => ids.includes(id)).map(([c, ids]) => ({ c, others: ids.filter((o) => o !== id) }));
        const otherIds = st.minors.filter((o) => o !== id);
        const other = {
          major: majorUses,
          minors: new Set(otherIds.flatMap((o) => [...(minorUses.get(o) ?? [])])),
          majorLists: deg ? listedByHand(deg) : new Set<string>(),
          minorLists: new Set(otherIds.flatMap((o) => (minorDegs[o] ? [...listedByHand(minorDegs[o])] : []))),
        };
        const checks = minorDeg && minorEv ? overlapChecks(minorDeg, allCourses, other, creditHours) : [];
        return (
          <section key={id} aria-label={`${nameOf(id)} requirements`} className="min-w-0 border-t-4 border-heading pt-6" data-testid="minor-checklist" data-minor={id}>
            {minorErrors[id] && (
              <p className="flex items-start gap-2" role="alert">
                <Icon name="alert" className="mt-1" />
                Couldn&apos;t load the minor&apos;s requirements ({minorErrors[id]}). Reload to try again.
              </p>
            )}
            <p className="mb-4 flex max-w-3xl items-start gap-2 rounded bg-panel p-3">
              <Icon name="info" className="mt-1 shrink-0 text-heading" />
              <span>
                {k === 0 && (
                  <>
                    Your courses count toward your major and your minor{st.minors.length > 1 ? "s" : ""} here. Some minors and colleges limit how many hours
                    can count for both, or need some courses taken outside your major: the minor&apos;s catalog page says so. Most minors also need a form
                    filed with your college.{" "}
                  </>
                )}
                {minorGeneratedOn && <>This was read automatically from its page on {fmtDate(minorGeneratedOn)}; check that page before you rely on it.</>}
              </span>
            </p>
            {eligibilityRules.map((rule, i) => (
              <p key={`${rule.source}-${i}`} className="mb-4 flex max-w-3xl items-start gap-2 rounded border-l-4 border-orange bg-action-tint p-3" role="alert" data-testid="not-open-warning">
                <Icon name="alert" className="mt-1 shrink-0 text-heading" />
                <span>
                  <strong>{nameOf(id)} isn&apos;t open to {selectedMajor?.program}.</strong> The rule: &ldquo;{rule.quote}&rdquo;{" "}
                  <DataLink className="font-semibold text-action underline" href={rule.source} hosts={ILLINOIS_HOSTS} target="_blank" rel="noopener noreferrer">Check the source page.</DataLink>
                  {rule.caveat && <span className="mt-1 block">{rule.caveat}</span>}
                </span>
              </p>
            ))}
            {overlap.length > 0 && (
              <p className="mb-4 flex max-w-3xl items-start gap-2 rounded bg-panel p-3" data-testid="minor-overlap">
                <Icon name="alert" className="mt-1 shrink-0 text-heading" />
                <span>
                  {overlap.map((o, i) => (
                    <span key={o.c}>
                      {i > 0 && "; "}
                      <strong>{o.c}</strong> also counts toward your {o.others.map(nameOf).join(" and ")}
                    </span>
                  ))}
                  . The catalog doesn&apos;t give a rule we can read for one course counting toward two minors, so it&apos;s counted in both here: ask
                  your advisor, and check each minor&apos;s page.
                </span>
              </p>
            )}
            {checks.map((ck, i) => (
              <OverlapNote key={i} ck={ck} hasMajor={!!ev} />
            ))}
            {!minorEv && !minorErrors[id] && <p className="text-muted">Loading the minor&apos;s requirements…</p>}
            {minorDeg && minorEv && (
              <Checklist deg={minorDeg} results={minorEv.results} st={st} update={update} taken={taken} meta={meta} weights={weights} hours={null} apHours={0} tickPrefix={minorTick(id)} finish={minorFinish.get(id) ?? null} />
            )}
          </section>
        );
      })}
      </Step>

      <section aria-label="Plan by term" className="rounded border border-line p-4 sm:p-5" data-testid="plan-box">
        {/* closed until there's a plan, so the first view is the three steps (#243) */}
        <Expandable summary={<span className="font-display text-xl font-bold text-heading">Plan by term</span>} defaultOpen={planning} buttonClassName="text-left">
            <FourYearPlan
              st={st}
              update={update}
              nextTerm={meta.next_term}
              mine={allCourses}
              lookup={lookup}
              titleOf={(code) => titleIn(deg, index, code)}
              patternOf={(code) => patterns.get(code)}
              preOf={(code) => deg?.courses[code]?.pre}
              totalHours={deg?.total_hours ?? null}
            />
        </Expandable>
      </section>
    </div>
    </PrereqMe.Provider>
  );
}

const MINOR_LABELS = ["Minor", "Second minor", "Third minor"];

/**
 * One of the page's three steps (#243): a numbered heading that opens and closes its content, open to start with.
 * `summary` sits after the title, so a closed step still says what's in it (step 1: the program).
 */
function Step({ n, title, summary, children }: { n: number; title: string; summary?: string; children: React.ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(true);
  return (
    <section aria-labelledby={`${id}-h`} className="min-w-0" data-testid={`step-${n}`}>
      <h2 id={`${id}-h`} className="mb-3 font-display text-2xl font-bold text-heading">
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="group flex w-full items-center gap-2 text-left">
          <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-heading text-base text-white">
            {n}
          </span>
          <span className="min-w-0 group-hover:underline">
            {title}
            {summary && (
              <span className="ml-2 text-lg font-normal text-ink" data-testid={`step-${n}-summary`}>
                {summary}
              </span>
            )}
          </span>
          <Icon name="chevronDown" className={`ml-auto shrink-0 text-action transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
        </button>
      </h2>
      <div id={id} hidden={!open}>
        {children}
      </div>
    </section>
  );
}

/** Step 1's summary: "Major - Finance + Data Science, Minor - Business", or nothing before a major or minor is picked. */
function programSummary(major: { program: string } | undefined, major2: { program: string } | undefined, minors: { program: string; type?: string }[]): string {
  const parts = [...(major ? [`Major - ${shortProgramName(major.program)}`] : []), ...(major2 ? [`Second major - ${shortProgramName(major2.program)}`] : []), ...minors.map((m) => `${m.type === "certificate" ? "Certificate" : "Minor"} - ${shortProgramName(m.program)}`)];
  return parts.join(", ");
}

const TAKEN_TABS = [
  ["course", "Type a course"],
  ["transcript", "Paste your transcript"],
  ["exams", "Exam scores"],
] as const;
type TakenTab = (typeof TAKEN_TABS)[number][0];

/** "Add what you've taken" (#243): typing a course, pasting a transcript and exam scores, as tabs in one box. */
function AddTaken({
  apTable,
  ibTable,
  testTable,
  tableError,
  estimated,
  ...mine
}: MineProps & { apTable: ApTable | null; ibTable: ApTable | null; testTable: ApTable | null; tableError: boolean; estimated: MyCourse[] }) {
  const [tab, setTab] = useState<TakenTab>("course");
  const id = useId();
  const { st, update } = mine;
  // arrow keys, Home and End move between the tabs (the tablist pattern), selecting as they go
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const i = TAKEN_TABS.findIndex(([k]) => k === tab);
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TAKEN_TABS.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = TAKEN_TABS[(to + TAKEN_TABS.length) % TAKEN_TABS.length][0];
    setTab(next);
    e.currentTarget.querySelector<HTMLButtonElement>(`[data-tab="${next}"]`)?.focus();
  };
  return (
    <div className="min-w-0 rounded bg-panel p-4" role="group" aria-labelledby={`${id}-h`} data-testid="add-taken">
      <h3 id={`${id}-h`} className="font-semibold text-heading">
        Add what you&apos;ve taken
      </h3>
      <div role="tablist" aria-label="How to add courses" className="mt-2 flex gap-1 overflow-x-auto border-b border-line" onKeyDown={onKey}>
        {TAKEN_TABS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            id={`${id}-${k}`}
            data-tab={k}
            aria-selected={tab === k}
            aria-controls={`${id}-panel`}
            tabIndex={tab === k ? 0 : -1}
            onClick={() => setTab(k)}
            className={`-mb-px shrink-0 border-b-2 px-2 py-1.5 text-sm font-semibold whitespace-nowrap ${tab === k ? "border-heading text-heading" : "border-transparent text-action hover:border-line"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`} className="pt-3">
        {tab === "course" && <AddCourse {...mine} />}
        {tab === "transcript" && <TranscriptPaste st={st} update={update} estimated={estimated} />}
        {tab === "exams" && (
          <div className="space-y-4">
            <ApForm st={st} update={update} table={apTable} ibTable={ibTable} testTable={testTable} error={tableError} />
            <ScorePaste st={st} update={update} table={apTable} ibTable={ibTable} />
          </div>
        )}
      </div>
    </div>
  );
}

const listOf = (codes: string[]) => (codes.length > 1 ? `${codes.slice(0, -1).join(", ")} and ${codes[codes.length - 1]}` : (codes[0] ?? ""));

/** A minor's rule for coursework distinct from the major (#112), where the student stands on it, and the catalog's words. */
function OverlapNote({ ck, hasMajor }: { ck: OverlapCheck; hasMajor: boolean }) {
  const r = ck.rule;
  const met = ck.have >= ck.need;
  const level = r.min_level === 300 ? " (300- or 400-level)" : r.min_level === 400 ? " (400-level)" : r.min_level ? ` (${r.min_level}-level or above)` : "";
  const what = `${ck.need} ${r.min_level && r.min_level >= 300 ? "advanced " : ""}${ck.unit === "hours" ? "hours" : "courses"}${level}`;
  const away = r.minors_too ? "your major or another minor" : "your major";
  const have = ck.unit === "hours" ? `${ck.have} hour${ck.have === 1 ? "" : "s"}` : `${ck.have} course${ck.have === 1 ? "" : "s"}`;
  return (
    <p className="mb-4 flex max-w-3xl items-start gap-2 rounded bg-panel p-3" data-testid="major-overlap" data-met={met}>
      <Icon name={met ? "check" : "alert"} className="mt-1 shrink-0 text-heading" />
      <span>
        <strong>
          At least {what} for the minor must not also count toward {away}.
        </strong>{" "}
        {!hasMajor
          ? "Choose your major to check this."
          : met
            ? `Met: ${have} (${listOf(ck.distinct)}).`
            : `${have[0].toUpperCase()}${have.slice(1)} so far${ck.distinct.length ? ` (${listOf(ck.distinct)})` : ""}.`}
        {hasMajor && ck.maybe.length > 0 && (
          <>
            {" "}
            {listOf(ck.maybe)} {ck.maybe.length === 1 ? "is" : "are"} also on a list for {away}, which you tick by hand: if you count{" "}
            {ck.maybe.length === 1 ? "it there, it doesn't" : "them there, they don't"} count here.
          </>
        )}
        {hasMajor && ck.shared.length > 0 && (
          <>
            {" "}
            {listOf(ck.shared)} {ck.shared.length === 1 ? "counts" : "count"} toward {away} too, so {ck.shared.length === 1 ? "it doesn't" : "they don't"} count here
            {met ? "." : ": this minor leans on courses your major already uses, so plan other advanced courses for it."}
          </>
        )}{" "}
        <Info label="The catalog's words">
          <span className="block">&ldquo;{r.quote}&rdquo;</span>
          <span className="mt-1 block">Source: {r.source}</span>
        </Info>
      </span>
    </p>
  );
}

/** Courses that count toward two or more of the minors (with the minors' ids), in the order they're first used. */
function sharedByMinors(evs: Map<string, Evaluation | null>): Map<string, string[]> {
  const by = new Map<string, string[]>();
  for (const [id, ev] of evs) for (const c of ev?.usedBy.keys() ?? []) by.set(c, [...(by.get(c) ?? []), id]);
  return new Map([...by].filter(([, ids]) => ids.length > 1));
}

type MineProps = { st: MyState; update: (s: MyState) => void; deg: Degree | null; index: SearchIndex | null };
const STATUSES: CourseStatus[] = ["done", "credit", "in_progress"];
const titleIn = (deg: Degree | null, index: SearchIndex | null, code: string) =>
  deg?.courses[code]?.t ?? index?.courses.find((c) => `${c.s} ${c.n}` === code)?.t ?? "";

function AddCourse({ st, update, deg, index }: MineProps) {
  const [text, setText] = useState("");
  const [status, setStatus] = useState<CourseStatus>("done");
  const [msg, setMsg] = useState<string | null>(null);
  const add = () => {
    const m = /^\s*([A-Za-z]{2,5})\s*-?\s*(\d{3})\s*$/.exec(text);
    if (!m) return setMsg("Type a course code like STAT 107, or pick one from the list.");
    const code = `${m[1].toUpperCase()} ${m[2]}`;
    if (!titleIn(deg, index, code)) return setMsg(`${code} isn't in the course data this site has. Check the code.`);
    const rest = st.courses.filter((c) => `${c.s} ${c.n}` !== code);
    update({ ...st, courses: [...rest, { s: m[1].toUpperCase(), n: m[2], status }] });
    setText("");
    setMsg(null);
  };
  return (
    <form
      className="space-y-2"
      aria-labelledby="add-h"
      onSubmit={(e) => {
        e.preventDefault();
        add();
      }}
    >
      <h4 id="add-h" className="sr-only">
        Add a course you&apos;ve taken
      </h4>
      <CoursePicker id="add-course" index={index} value={text} onChange={setText} label="Course code" closeOnExact />
      <div className="flex gap-2">
        <select className="min-w-0 flex-1 rounded border border-line bg-white px-2 py-1.5" value={status} onChange={(e) => setStatus(e.target.value as CourseStatus)} aria-label="Status">
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={!deg && !index}
          title={!deg && !index ? "Loading the course list…" : undefined}
          className="inline-flex items-center gap-1.5 rounded bg-action px-3 font-semibold text-white hover:bg-action-dark disabled:opacity-50"
        >
          <Icon name="plus" />
          Add
        </button>
      </div>
      {msg && (
        <p className="text-sm" role="alert">
          {msg}
        </p>
      )}
    </form>
  );
}

type ExamSums = { year: ApYear; sum: ApSummary | null; ibYear: ApYear | null; ibSum: ApSummary | null; ibLoaded: boolean; testYear: ApYear | null; testSum: ApSummary | null };

function MyCourseList({ st, update, deg, index, exams }: MineProps & { exams: ExamSums | null }) {
  return (
    <div aria-labelledby="mine-h" role="group">
      <h3 id="mine-h" className="font-display text-xl font-bold text-heading">
        My courses
      </h3>
      {!st.courses.length && !st.ap.length && !st.ib.length && !st.tests.length ? (
        <p className="mt-2 text-muted">None yet. Add what you&apos;ve finished, your AP, IB, ACT and SAT scores, transfer credit, and what you&apos;re taking now.</p>
      ) : (
        <div className="mt-2 space-y-3" data-testid="my-courses">
          {STATUSES.map((s) => {
            const list = st.courses.filter((c) => c.status === s);
            if (!list.length) return null;
            return (
              <div key={s}>
                <h3 className="text-sm text-muted">{STATUS_LABEL[s]}</h3>
                <ul className="mt-1 flex flex-wrap gap-1.5">
                  {list.map((c) => {
                    const code = `${c.s} ${c.n}`;
                    return (
                      <li key={code} className="inline-flex items-center rounded border border-line bg-white pl-2" title={titleIn(deg, index, code)}>
                        {s === "done" ? (
                          <Link href={`${courseHref(c.s, c.n)}#professors`} className="font-semibold text-action hover:underline">
                            {code}
                          </Link>
                        ) : (
                          <span className="font-semibold">{code}</span>
                        )}
                        <button
                          type="button"
                          className="inline-flex size-8 items-center justify-center rounded text-muted hover:text-action"
                          aria-label={`Remove ${code}`}
                          onClick={() => update({ ...st, courses: st.courses.filter((x) => `${x.s} ${x.n}` !== code) })}
                        >
                          <Icon name="x" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {s === "done" && (
                  <p className="mt-1 text-sm text-muted" data-testid="rate-hint">
                    Open a finished course to rate your professor on Rate My Professors, so the next student gets better advice.
                  </p>
                )}
              </div>
            );
          })}
          {st.ap.length + st.ib.length + st.tests.length > 0 && (exams ? <ApCredits st={st} update={update} exams={exams} /> : <p className="text-muted">Loading the credit tables…</p>)}
          <ShareLink />
        </div>
      )}
    </div>
  );
}

/**
 * Add an AP or IB exam: the exams in the chosen year's table, a score, the subscore when the AP table tells subscores
 * apart, and the level (Higher or Standard) for IB.
 */
function ApForm({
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

/** What each AP or IB score gives: its courses (each can be switched off), CITL's placement message word for word, and notes. */
function ApCredits({ st, update, exams }: { st: MyState; update: (s: MyState) => void; exams: ExamSums }) {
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
      <ul className="mt-1 grid grid-cols-1 items-start gap-2 xl:grid-cols-2">
        {cards.map(({ r, kind, table, remove }) => (
          <li key={`${kind}-${r.score.exam}`} className="rounded border border-line bg-white p-3" data-exam={r.score.exam} data-kind={kind}>
            <div className="flex items-start justify-between gap-2">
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
              <button
                type="button"
                className="-mt-1 -mr-1 inline-flex size-8 shrink-0 items-center justify-center rounded text-muted hover:text-action"
                aria-label={`Remove ${r.label}`}
                onClick={remove}
              >
                <Icon name="x" />
              </button>
            </div>
            {!r.exam ? (
              <p className="text-sm text-muted">Not in the {table} table.</p>
            ) : r.needsSub ? (
              <p className="text-sm">Remove this exam and add it again with your {r.exam.sub?.toLowerCase()} to see its credit.</p>
            ) : !r.row?.credit.length ? (
              <p className="text-sm text-muted">No credit for this score.</p>
            ) : (
              <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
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
              <p className="mt-1 text-sm">
                <span className="font-semibold">Placement:</span> {r.row.message}
              </p>
            )}
          </li>
        ))}
        {orphans.map((a) => (
          <li key={`IB-${a.exam}`} className="rounded border border-line bg-white p-3" data-exam={a.exam} data-kind="IB">
            <div className="flex items-start justify-between gap-2">
              <span className="font-semibold">
                IB {a.exam} {a.level}, {a.score}
              </span>
              <button
                type="button"
                className="-mt-1 -mr-1 inline-flex size-8 shrink-0 items-center justify-center rounded text-muted hover:text-action"
                aria-label={`Remove IB ${a.exam}`}
                onClick={() => update({ ...st, ib: st.ib.filter((x) => x.exam !== a.exam) })}
              >
                <Icon name="x" />
              </button>
            </div>
            <p className="text-sm text-muted">No IB table here for students starting in {year.entering}.</p>
          </li>
        ))}
      </ul>
      {tables.map(({ y, kind }) => (
        <p key={kind} className="mt-2 text-sm text-muted">
          From CITL&apos;s{" "}
          <DataLink href={y.source} hosts={ILLINOIS_HOSTS} className="font-semibold text-action underline" target="_blank" rel="noopener noreferrer">
            {y.label} {kind} credit table
          </DataLink>{" "}
          for students starting in {y.entering}, read {fmtDate(y.read_on)}.
        </p>
      ))}
      <p className="mt-1 text-sm text-muted">
        It&apos;s an estimate until the credit shows on your DARS report. Untick a course if you&apos;d rather take it than accept the credit (ask your advisor
        first). Elective credit such as MATH 1-- counts toward your hours.
        {collegeRows && !st.program && " Calculus credit differs for Grainger engineering programs: choose your program to see yours."}
      </p>
      {tables.map(
        ({ y, kind }) =>
          y.notes.length > 0 && (
            <div key={kind} className="mt-2 text-sm text-muted" data-testid={kind === "AP" ? "ap-year-notes" : kind === "IB" ? "ib-year-notes" : "test-year-notes"}>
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
    </div>
  );
}

function ShareLink() {
  const [href, setHref] = useState("");
  useEffect(() => {
    const update = () => setHref(window.location.href);
    update();
    const t = setInterval(update, 500);
    return () => clearInterval(t);
  }, []);
  return (
    <p className="flex flex-wrap items-center gap-1">
      <CopyButton text={href} label="Copy share link" className="!px-3 !leading-9" />
      <Info label="About sharing">
        The link carries your program, your course list and any AP scores you added, so an advisor or a friend sees the same checklist. Nothing is saved on a
        server.
      </Info>
    </p>
  );
}

function Checklist({
  deg,
  results,
  st,
  update,
  taken,
  meta,
  weights,
  hours,
  apHours,
  tickPrefix,
  finish,
  second = false,
}: {
  deg: Degree;
  results: GroupResult[];
  st: MyState;
  update: (s: MyState) => void;
  taken: Set<string>;
  meta: { next_term: string; score_priors: ScorePriors | null };
  weights: ReturnType<typeof useWeights>;
  hours: HoursSoFar | null;
  apHours: number;
  tickPrefix: string; // "" for the major, minorTick(id) for a minor
  finish: Map<string, FinishAt> | null; // the term the four-year plan finishes each requirement in
  second?: boolean; // the second major: its own header and progress, without the weights box that the first major's checklist already has
}) {
  const minor = deg.type === "minor" || deg.type === "certificate";
  const kind = deg.type === "certificate" ? "certificate" : "minor";
  const counts = (s: GroupStatus) => results.filter((r) => r.status === s).length;
  const total = results.length;
  const sections = [...new Set(results.map((r) => r.group.section || "Requirements"))];
  const plan = planLinks(deg);
  return (
    <div>
      <header className="border-b border-line pb-5">
        <p className="text-muted">
          {deg.college}, {deg.catalog_year} catalog{" "}
          <DataLink href={deg.source} hosts={ILLINOIS_HOSTS} className="inline-flex items-center gap-1 font-semibold text-action underline" target="_blank" rel="noopener noreferrer">
            {deg.type === "certificate" ? "Program page" : "Catalog page"}
            <Icon name="external" />
          </DataLink>
          {plan.sequence && (
            <>
              {" · "}
              <DataLink href={plan.sequence.url} hosts={ILLINOIS_HOSTS} className="inline-flex items-center gap-1 font-semibold text-action underline" target="_blank" rel="noopener noreferrer" data-testid="sample-sequence-link">
                Sample sequence
                <Icon name="external" />
              </DataLink>
            </>
          )}
          {plan.map && (
            <>
              {" · "}
              <DataLink href={plan.map.url} hosts={ILLINOIS_HOSTS} title={plan.map.label} className="inline-flex items-center gap-1 font-semibold text-action underline" target="_blank" rel="noopener noreferrer" data-testid="course-map-link">
                Course map
                <Icon name="external" />
              </DataLink>
            </>
          )}
          <span className="block text-sm">
            Read {fmtDate(deg.read_on)}.{" "}
            {minor ? (deg.total_hours ? `At least ${deg.total_hours} hours for the ${kind}.` : "") : `Minimum ${deg.total_hours ?? "–"} hours to graduate.`}
          </span>
          {hours && (hours.done > 0 || hours.inProgress > 0) && (
            <span className="block text-sm" data-testid="hours-so-far">
              <span className="font-semibold text-ink tnum">{hours.done}</span> hours in My courses
              {apHours > 0 && (
                <>
                  {" "}
                  ({apHours} from {examKinds(st)} credit)
                </>
              )}
              {hours.inProgress > 0 && <>, {hours.inProgress} more in progress</>}.{hours.variable && " Variable-credit courses count at their minimum."}
              {hours.unknown.length > 0 && <> Not counted (hours unknown): {hours.unknown.join(", ")}.</>}
            </span>
          )}
        </p>
        <h3 className="mt-2 font-display text-xl font-bold text-heading">
          {(minor || second) && <span className="mr-2 align-middle text-sm font-semibold tracking-wide text-muted uppercase">{second ? "second major" : kind} </span>}
          {deg.program}
        </h3>
        {deg.tracks?.length ? (
          <label className="mt-3 block max-w-md" data-testid="track-picker">
            <span className="font-semibold text-heading">Track</span>
            <select
              className="mt-1 w-full rounded border border-line bg-white px-2 py-1.5"
              value={deg.track ? trackSlug(deg.track) : ""}
              onChange={(e) => update({ ...st, tracks: setTrack(st.tracks, deg.id, e.target.value) })}
            >
              <option value="">Pick a track</option>
              {deg.tracks.map((t) => (
                <option key={t} value={trackSlug(t)}>
                  {t}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-sm text-muted">
              {deg.track
                ? `Only the ${deg.track} is shown; the other ${deg.tracks.length - 1} stay in this list if you switch.`
                : `This ${minor ? kind : "program"} has ${deg.tracks.length} tracks. Pick one to see its requirements.`}
            </span>
          </label>
        ) : null}
        <p className="mt-3 text-lg" data-testid={minor ? "minor-progress" : second ? "major2-progress" : "degree-progress"}>
          <span className="font-semibold text-heading tnum">
            {counts("done")} of {total}
          </span>{" "}
          requirements done
          {counts("in_progress") ? <>, {counts("in_progress")} in progress</> : null}
          {counts("partial") ? <>, {counts("partial")} partly done</> : null}.
        </p>
        <div className="mt-2 flex h-3 w-full overflow-hidden rounded bg-panel" role="img" aria-label={`${counts("done")} of ${total} requirements done, ${counts("in_progress")} in progress, ${counts("partial")} partly done`}>
          <div className="bg-heading" style={{ width: `${(100 * counts("done")) / total}%` }} />
          <div className="bg-heading/45" style={{ width: `${(100 * counts("in_progress")) / total}%` }} />
          <div className="bg-heading/15" style={{ width: `${(100 * counts("partial")) / total}%` }} />
        </div>
        {deg.unknown.length > 0 && <p className="mt-2 text-sm text-muted">Not in this site&apos;s course data, so not shown as options: {deg.unknown.join(", ")}.</p>}
        {meta.score_priors && !minor && !second && <WeightsControl className="mt-4" />}
        {!minor && <NextCourses results={results} deg={deg} taken={taken} nextTerm={meta.next_term} priors={meta.score_priors} weights={weights} />}
      </header>

      {sections.map((sec) => (
        <section key={sec} className="mt-8" aria-labelledby={`sec-${deg.id}-${sec}`}>
          <h4 id={`sec-${deg.id}-${sec}`} className="font-display text-lg font-bold text-heading">
            {sec}
          </h4>
          <ul className="mt-2" data-testid="requirements">
            {results
              .filter((r) => (r.group.section || "Requirements") === sec)
              // what's left first, in catalog order; finished requirements follow as one line each (#243)
              .sort((a, b) => Number(isFinished(a)) - Number(isFinished(b)))
              .map((r) => (
                <Requirement key={r.group.id} r={r} results={results} deg={deg} st={st} update={update} taken={taken} meta={meta} weights={weights} tickPrefix={tickPrefix} finishAt={finish?.get(r.group.id)} />
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

const isFinished = (r: GroupResult) => r.status === "done" || r.status === "in_progress";

function Requirement({
  r,
  results,
  deg,
  st,
  update,
  taken,
  meta,
  weights,
  tickPrefix,
  finishAt,
}: {
  r: GroupResult;
  results: GroupResult[];
  deg: Degree;
  st: MyState;
  update: (s: MyState) => void;
  taken: Set<string>;
  meta: { next_term: string; score_priors: ScorePriors | null };
  weights: ReturnType<typeof useWeights>;
  tickPrefix: string;
  finishAt?: FinishAt;
}) {
  const g = r.group;
  // course options can be dragged into the four-year plan once it has terms (#115)
  const plannable = planTerms(st.plan, meta.next_term).length > 0;
  const tick = tickPrefix + g.id;
  const finished = isFinished(r);
  const [showAll, setShowAll] = useState(false);
  const ranked = useMemo(() => {
    if (finished || g.rule === "manual") return [];
    return options(r, deg, taken)
      .filter((c) => deg.courses[c]?.page)
      .map((c) => rankCourse(c, deg.courses[c], meta.score_priors, weights))
      .sort((a, b) => (b.score?.score ?? -1) - (a.score?.score ?? -1) || (b.course.gpa ?? 0) - (a.course.gpa ?? 0));
  }, [finished, g.rule, r, deg, taken, meta.score_priors, weights]);
  const hidden = finished || g.rule === "manual" ? 0 : options(r, deg, taken).length - ranked.length;
  const shown = showAll ? ranked : ranked.slice(0, SHOW);
  const info = (
    <Info label={`Catalog notes for ${g.name}`}>
      {g.notes.length ? g.notes.map((n, i) => <span key={i} className="mb-1 block">{n}</span>) : <span className="block">From the catalog page.</span>}
      <span className="mt-1 block">Source: {g.source ?? deg.source}</span>
    </Info>
  );
  const head = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <StatusBadge status={r.status} />
      <span className="text-lg font-semibold text-heading">{g.name}</span>
      {info}
      <span className="text-muted">{needText(r)}</span>
      {!finished && finishAt !== undefined && finishAt !== "now" && (
        <span className={`rounded px-1.5 text-sm font-semibold ${finishAt ? "bg-action-tint text-heading" : "bg-panel text-muted"}`} data-testid="finish-term">
          {finishAt ? `Finished in ${termLabel(finishAt)} in your plan` : "Not finished in your plan"}
        </span>
      )}
    </div>
  );
  return (
    <li className={`border-b border-line ${finished ? "py-2" : "py-4"}`} data-status={r.status} data-group={g.id}>
      {finished ? (
        <Expandable summary={<span className="sr-only">Show what counts for {g.name}</span>} buttonClassName="float-right" className="">
          <UsedList r={r} />
        </Expandable>
      ) : null}
      {head}
      {g.rule === "manual" && !finished && (
        <div className="mt-2 max-w-3xl space-y-1" data-testid="catalog-words">
          {g.notes.map((n, i) => (
            <p key={i}>{n}</p>
          ))}
          {g.items.length > 0 && <ListedCourses items={g.items} deg={deg} taken={taken} />}
        </div>
      )}
      {g.rule === "manual" && g.id !== "track" ? (
        <label className="mt-2 flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-1 size-4 accent-action"
            checked={st.ticked.includes(tick)}
            onChange={(e) => update({ ...st, ticked: e.target.checked ? [...st.ticked, tick] : st.ticked.filter((x) => x !== tick) })}
          />
          <span>I&apos;ve met this requirement</span>
        </label>
      ) : null}
      {!finished && r.used.length > 0 && <UsedList r={r} />}
      {!finished && r.hoursCaveat && <p className="mt-1 text-sm text-muted">A variable-credit course is counted at its minimum hours; check your transcript.</p>}
      {r.blocked.length > 0 && !finished && (
        <ul className="mt-2 space-y-1 text-sm">
          {r.blocked.map((b) => {
            const other = deg.groups.find((x) => x.id === b.other)!;
            return (
              <li key={b.code + b.other} className="flex items-start gap-1.5">
                <Icon name="info" className="mt-0.5 text-muted" />
                <span>
                  <span className="font-semibold">{b.code}</span> already counts for {other.name}.{" "}
                  {b.verdict.allow === "unclear" ? "The catalog doesn't say whether it can count here too, so it isn't counted twice. Ask your advisor." : `It can't count here too: "${b.verdict.why}"`}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {!finished && g.rule !== "manual" && (
        <div className="mt-3">
          {ranked.length ? (
            <>
              <div className="rounded border border-line" role="table" aria-label={`Courses for ${g.name}`} data-testid="options-table">
                <CourseRowHeader
                  cols={COLS}
                  table
                  labels={{
                    score: (
                      <span className="inline-flex items-center justify-end">
                        Score
                        <Info label="About the score">
                          Best pick score of the course with the {termLabel(meta.next_term)} professor shown (the best one first; the arrows go through the
                          others): course GPA, that professor&apos;s GPA difference, RMP and open seats, small samples pulled toward an average. Open a
                          score&apos;s (i) for its parts.
                        </Info>
                      </span>
                    ),
                    gpa: (
                      <span className="inline-flex items-center justify-end">
                        GPA
                        <Info label="About the GPA">
                          The professor shown: their average GPA in this course over the recent terms. When they have no grade history, the course&apos;s recent
                          average.
                        </Info>
                      </span>
                    ),
                    best: "Professor",
                    rmp: "RMP",
                    next: "Open lectures",
                  }}
                />
                <ul role="rowgroup">
                  {shown.map((x) => (
                    <OptionRow key={x.code} x={x} r={r} results={results} deg={deg} taken={taken} nextTerm={meta.next_term} plannable={plannable} priors={meta.score_priors} weights={weights} />
                  ))}
                </ul>
              </div>
              {ranked.length > SHOW && (
                <button type="button" className="mt-2 font-semibold text-action hover:underline" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
                  {showAll ? "Show fewer" : `Show all ${ranked.length} options`}
                </button>
              )}
              {hidden > 0 && <p className="mt-1 text-sm text-muted">{hidden} more listed in the catalog but not offered recently.</p>}
            </>
          ) : (
            <p className="text-muted">No options offered recently; see the catalog page.</p>
          )}
        </div>
      )}
    </li>
  );
}

function UsedList({ r }: { r: GroupResult }) {
  if (!r.used.length) return <p className="mt-1 text-sm text-muted">{r.group.rule === "manual" ? "Marked as done." : ""}</p>;
  return (
    <p className="mt-1 flex flex-wrap items-center gap-1.5">
      <span className="text-sm text-muted">Counted:</span>
      {r.used.map((u) => (
        <Badge key={u.code} icon={u.status === "in_progress" ? "calendar" : u.ap ? "award" : "check"} title={u.ap ?? STATUS_LABEL[u.status]}>
          {u.code}
          {u.status !== "done" ? <span className="text-muted">, {u.ap ? examCreditLabel(u.ap) : u.status === "credit" ? "credit" : "in progress"}</span> : null}
        </Badge>
      ))}
    </p>
  );
}

function OptionRow({
  x,
  r,
  results,
  deg,
  taken,
  nextTerm,
  plannable,
  priors,
  weights,
}: {
  x: Ranked<DegreeCourse>;
  r: GroupResult;
  results: GroupResult[];
  deg: Degree;
  taken: Set<string>;
  nextTerm: string;
  plannable: boolean;
  priors: ScorePriors | null;
  weights: ReturnType<typeof useWeights>;
}) {
  const [s, n] = x.code.split(" ");
  const c = x.course;
  const marks = alsoCounts(x.code, r.group, results, deg);
  const unclear = marks.filter((m) => m.verdict.allow === "unclear");
  const no = marks.filter((m) => m.verdict.allow === false);
  // every next-term professor, best first: the arrows step through them and the row's numbers follow
  const teachers = useMemo(() => rankTeachers(x.code, c, priors, weights), [x.code, c, priors, weights]);
  const [picked, setPicked] = useState<string | null>(null);
  const at = Math.max(0, teachers.findIndex((t) => t.best?.k === picked));
  const pick = teachers[at] ?? null;
  const prof = pick?.best ?? null;
  const score = pick?.score ?? x.score;
  const step = (by: number) => setPicked(teachers[(at + by + teachers.length) % teachers.length].best!.k);
  const theirGpa = prof?.g != null;
  return (
    <CourseRow
      subject={s}
      number={n}
      title={c.t}
      cols={COLS}
      table
      data-code={x.code}
      {...(plannable && {
        draggable: true,
        style: { cursor: "grab" },
        onDragStart: (e: React.DragEvent) => {
          e.dataTransfer.setData(COURSE_DRAG, x.code);
          e.dataTransfer.setData("text/plain", x.code);
          e.dataTransfer.effectAllowed = "copyMove";
        },
      })}
      note={
        unclear.length || no.length || c.pre?.trim() ? (
          <span className="block space-y-0.5">
            {unclear.length > 0 && <span className="block">Also matches {unclear.map((m) => m.group.name).join(", ")}; the catalog doesn&apos;t say it can count for both.</span>}
            {no.length > 0 && <span className="block">Matches {no.map((m) => m.group.name).join(", ")} too, but can count for only one.</span>}
            <PrereqLine text={c.pre} taken={taken} />
          </span>
        ) : undefined
      }
      slots={{
        score: {
          label: "Score",
          value:
            score && score.score !== null ? (
              <span className="inline-flex items-center">
                <span className="tnum text-lg font-semibold text-heading">{score.score}</span>
                <Info label={`How ${x.code}'s score is worked out${prof ? ` with ${prof.name}` : ""}`}>
                  <ScoreBreakdown result={score} />
                </Info>
              </span>
            ) : undefined,
        },
        gpa: {
          label: "GPA",
          value: theirGpa ? (
            <span className="tnum font-semibold">{fmtGpa(prof!.g!)}</span>
          ) : c.gpa != null ? (
            <span className="tnum font-semibold">{fmtGpa(c.gpa)}</span>
          ) : (
            <span className="text-muted">No data</span>
          ),
          sub: theirGpa ? `${fmtInt(prof!.dn)} students` : c.gpa != null ? `${fmtInt(c.gn ?? 0)} students` : undefined,
        },
        best: {
          label: "Professor",
          value: prof ? <span className="font-semibold">{prof.name}</span> : undefined,
          sub: prof ? (
            <>
              <span className="block">{prof.d !== null ? `${prof.d >= 0 ? "+" : "−"}${Math.abs(prof.d).toFixed(2)} vs course` : "No grade history"}</span>
              {teachers.length > 1 && (
                <span className="mt-1 flex items-center gap-1.5" role="group" aria-label={`${x.code} professors`} data-testid="prof-stepper">
                  <button type="button" className={STEP} aria-label={`Previous professor for ${x.code}`} onClick={() => step(-1)}>
                    <Icon name="chevronRight" className="rotate-180" />
                  </button>
                  <span aria-live="polite">
                    {at + 1} of {teachers.length}
                    <span className="sr-only">: {prof.name}</span>
                  </span>
                  <button type="button" className={STEP} aria-label={`Next professor for ${x.code}`} onClick={() => step(1)}>
                    <Icon name="chevronRight" />
                  </button>
                </span>
              )}
            </>
          ) : undefined,
        },
        rmp: { label: "RMP", value: prof?.rmp && prof.rmp[0] !== null ? <span className="tnum">{prof.rmp[0].toFixed(1)}</span> : undefined, sub: prof?.rmp ? `${prof.rmp[3]} ratings` : undefined },
        next: {
          label: "Open lectures",
          value: !c.nx ? (
            <span className="text-muted">Not offered</span>
          ) : prof?.open ? (
            <span className="tnum">
              {prof.open[0]} of {prof.open[1]}
            </span>
          ) : (
            <span className="tnum">{c.known ? `${c.nOpen ?? 0} of ${c.nSec}` : `${c.nSec} listed`}</span>
          ),
          sub: prof?.open ? (
            <>
              <span className="block">theirs</span>
              <span className="block">{termLabel(nextTerm)}</span>
            </>
          ) : (
            termLabel(nextTerm)
          ),
        },
      }}
      action={c.nx ? <AddToCart subject={s} number={n} small /> : null}
    />
  );
}

/** The courses the catalog lists under a requirement it states in words (shown as links; nothing is counted). */
function ListedCourses({ items, deg, taken }: { items: string[][][]; deg: Degree; taken: Set<string> }) {
  const [all, setAll] = useState(false);
  const codes = [...new Set(items.flat(2))];
  const shown = all ? codes : codes.slice(0, 24);
  return (
    <div>
      <p className="text-sm text-muted">Courses the catalog lists here ({codes.length}):</p>
      <ul className="mt-1 flex flex-wrap gap-1.5">
        {shown.map((c) => {
          const [s, n] = c.split(" ");
          const page = deg.courses[c]?.page;
          return (
            <li key={c}>
              {page ? (
                <Link href={courseHref(s, n)} className={`inline-flex rounded border px-1.5 text-sm leading-6 ${taken.has(c) ? "border-heading bg-heading text-white" : "border-line bg-white text-action hover:underline"}`} title={deg.courses[c]?.t}>
                  {c}
                </Link>
              ) : (
                <span className="inline-flex rounded border border-line px-1.5 text-sm leading-6 text-muted" title="Not offered in the terms this site loads">
                  {c}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {codes.length > 24 && (
        <button type="button" className="mt-1 text-sm font-semibold text-action hover:underline" onClick={() => setAll((v) => !v)} aria-expanded={all}>
          {all ? "Show fewer" : `Show all ${codes.length}`}
        </button>
      )}
    </div>
  );
}
