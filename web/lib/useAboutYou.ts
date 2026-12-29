"use client";
// About you (#80): level and standing saved in this browser, major and minor from the degree checklist
// (lib/mycourses.ts). Shared by the schedule builder and course pages; nothing leaves the browser, except to the
// student's own account while they're signed in (lib/account.ts, D154).
import { useEffect, useMemo, useState } from "react";
import type { DegreeIndex } from "./degree";
import { loadData } from "./load";
import { onMineChange, readMine } from "./mycourses";
import { type AboutSaved, type AboutYou, aboutAnswered, NOBODY, NOT_SAID, readAboutYou, writeAboutYou } from "./restrictions";

const loadIndex = () => loadData<DegreeIndex>("degrees/index.json").catch((): DegreeIndex => []);

type AboutState = {
  me: AboutYou;
  about: AboutSaved;
  setAbout: (k: "level" | "standing", v: string) => void;
  setFlag: (k: "noMajor" | "noMinors", v: boolean) => void;
  /** the ids picked in the degree checklist or the builder */
  mine: { program: string; minors: string[] };
  answered: boolean;
};

export function useAboutYou(): AboutState {
  const [about, setAboutState] = useState<AboutSaved>(NOT_SAID);
  const [mine, setMine] = useState({ program: "", minors: "" });
  const [programs, setPrograms] = useState<DegreeIndex | null>(null);
  useEffect(() => {
    setAboutState(readAboutYou());
    const read = () => {
      const m = readMine();
      setMine({ program: m.program, minors: m.minors.join(",") });
    };
    read();
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key.includes("about-you")) setAboutState(readAboutYou());
    };
    window.addEventListener("storage", onStorage);
    const off = onMineChange(read);
    return () => {
      off();
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  useEffect(() => {
    if ((mine.program || mine.minors) && !programs) loadIndex().then(setPrograms);
  }, [mine.program, mine.minors, programs]);
  const me = useMemo<AboutYou>(() => {
    const prog = programs?.find((p) => p.id === mine.program);
    const minors = (mine.minors ? mine.minors.split(",") : []).flatMap((id) => programs?.filter((p) => p.id === id).map((p) => ({ name: p.program })) ?? []);
    return { ...NOBODY, level: about.level, standing: about.standing, program: prog ? { name: prog.program, college: prog.college } : null, minors };
  }, [about, mine, programs]);
  const save = (change: Partial<AboutSaved>) =>
    setAboutState((a) => {
      const next = { ...a, ...change };
      writeAboutYou(next);
      return next;
    });
  const ids = useMemo(() => ({ program: mine.program, minors: mine.minors ? mine.minors.split(",") : [] }), [mine]);
  return {
    me,
    about,
    setAbout: (k, v) => save({ [k]: v } as Partial<AboutSaved>),
    setFlag: (k, v) => save({ [k]: v }),
    mine: ids,
    answered: aboutAnswered(about, ids),
  };
}
