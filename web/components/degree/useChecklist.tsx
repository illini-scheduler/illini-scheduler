"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { allCredits, apCredit, type ApTable, creditCourses, ibCredit, isGrainger, pickIbYear, pickYear, testCredit } from "@/lib/apcredit";
import { type Degree, type DegreeIndex, evaluate, hoursSoFar, parseHours, programCourses, withTrack } from "@/lib/degree";
import { onLinkStateChange, readLinkState, writeLinkState } from "@/lib/linkstate";
import { EMPTY, type MyState, onMineChange, pickedTracks, readMine, sameState, stateFromParams, stateToParams, ticksOf, writeMine } from "@/lib/mycourses";
import { finishTerms, isEmptyPlan, planTerms } from "@/lib/plan";
import { type AboutYou, NOBODY } from "@/lib/restrictions";
import type { ScorePriors } from "@/lib/score";
import type { SearchIndex } from "@/lib/types";
import { useAboutYou } from "@/lib/useAboutYou";
import { useWeights } from "@/lib/weights";
import { loadIndex } from "../SearchBox";
import { loadDegree, loadTable, sharedByMinors } from "./shared";

/** The degree checklist's state: the chosen programs, what you've taken and credit, the plan (#511). */
export function useChecklist({ programs, meta }: { programs: DegreeIndex; meta: { next_term: string; score_priors: ScorePriors | null } }) {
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
  const deg = useMemo(() => (fullDeg ? withTrack(fullDeg, pickedTracks(st.tracks, fullDeg.id)) : null), [fullDeg, st.tracks]);
  const minorDegs = useMemo(
    () => Object.fromEntries(Object.entries(fullMinorDegs).map(([id, d]) => [id, withTrack(d, pickedTracks(st.tracks, id))])),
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
  return { meta, st, setSt, shared, setShared, ready, error, minorErrors, majors, selectedMajor, minors, index, apTable, apError, ibTable, ibError, testTable, testError, weights, about, setAbout, update, apYear, ibYear, apSum, ibSum, testYear, testSum, allCourses, estimated, apReady, deg, minorDegs, ev, minorEvs, minorOverlap, major2Deg, major2Ev, bothMajors, majorUses, minorUses, patterns, creditHours, generatedOn, nameOf, taken, lookup, hours, planning, finish, major2Finish, minorFinish, apHours, me };
}

export type Check = ReturnType<typeof useChecklist>;
