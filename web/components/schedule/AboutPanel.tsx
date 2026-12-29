"use client";
// About you, asked before the first schedules are built (#610, D183): without it, "Only sections I can register for"
// can't leave a section out. The answers are the degree checklist's own, so they're given once.
import { useEffect, useMemo, useState } from "react";
import { type DegreeIndex, notOpenRules } from "@/lib/degree";
import { loadData } from "@/lib/load";
import { MAX_MINORS, type MyState, readMine, withMajor, withMinor, writeMine } from "@/lib/mycourses";
import AboutYouFields from "../AboutYouFields";
import ProgramPicker from "../ProgramPicker";
import Icon from "../ui/Icon";
import { aboutSummary, BTN_MAIN } from "./shared";
import type { Builder } from "./useBuilder";

const ID = "about-you";

export function AboutPanel({ b }: { b: Builder }) {
  const { term, ready, me, about, setAboutField, setAboutFlag, answered, aboutOpen, setAboutOpen, aboutAsked } = b;
  const [programs, setPrograms] = useState<DegreeIndex | null>(null);
  const [failed, setFailed] = useState(false);
  const open = ready && (aboutOpen ?? !answered);
  useEffect(() => {
    if (!open || programs) return;
    loadData<DegreeIndex>("degrees/index.json").then(setPrograms).catch(() => setFailed(true));
  }, [open, programs]);
  const majors = useMemo(() => (programs ?? []).filter((p) => (p.type ?? "major") === "major"), [programs]);
  const minors = useMemo(() => (programs ?? []).filter((p) => p.type === "minor" || p.type === "certificate"), [programs]);
  // the panel stays open while it's being filled in, though the last answer completes it
  const change = (f: () => void) => {
    setAboutOpen(true);
    f();
  };
  const save = (f: (st: MyState) => MyState) => change(() => writeMine(f(readMine())));
  const mine = b.mine;
  const major = majors.find((p) => p.id === mine.program);
  return (
    <section className="border-t-4 border-navy pt-3" aria-labelledby={`${ID}-h`} data-testid="about-you">
      <div className="flex items-center justify-between gap-2">
        <h2 id={`${ID}-h`} tabIndex={-1} className="font-display text-xl font-bold text-heading">
          About you
        </h2>
        {ready && !open && (
          <button type="button" className="font-semibold text-action underline" onClick={() => setAboutOpen(true)} aria-label="Change About you">
            Change
          </button>
        )}
      </div>
      {ready && !open && (
        <p className="mt-1 text-sm text-muted" data-testid="about-summary">
          {[aboutSummary(me), ...me.minors.map((m) => m.name)].filter(Boolean).join(", ")}
        </p>
      )}
      {open && (
        <div className="mt-1 space-y-4">
          <p className="text-sm text-muted">Used to leave out sections you can&apos;t register for. Never put in share links.</p>
          {aboutAsked && !answered && (
            <p className="flex items-start gap-2 rounded bg-panel p-3 font-semibold text-heading" role="alert">
              <Icon name="alert" className="mt-1 shrink-0" />
              Answer these first, then generate your schedules.
            </p>
          )}
          <AboutYouFields about={about} setAbout={(k, v) => change(() => setAboutField(k, v))} term={term} />
          {about.level === "undergrad" && (
            <>
              {failed && <p className="text-sm">The list of majors couldn&apos;t be loaded. Reload the page, or tick the boxes below for now.</p>}
              <div className="space-y-1.5">
                <ProgramPicker programs={majors} value={mine.program} onChange={(id) => save((st) => withMajor(st, id))} label="Major" idPrefix="about-major" noun={["major", "majors"]} hint="finance, CS, MCB" clearable />
                {!mine.program && (
                  <label className="flex items-center gap-2">
                    <input type="checkbox" className="size-4 accent-action" checked={about.noMajor} onChange={(e) => change(() => setAboutFlag("noMajor", e.target.checked))} />
                    Undeclared or not listed
                  </label>
                )}
              </div>
              <div className="space-y-1.5">
                {[...mine.minors, ...(mine.minors.length < MAX_MINORS ? [""] : [])].map((id, k) => (
                  <ProgramPicker
                    key={`${k}-${id}`}
                    programs={minors.filter((p) => p.id === id || !mine.minors.includes(p.id))}
                    value={id}
                    disabledReason={(p) => (major && notOpenRules(p, major).length ? major.program : null)}
                    onChange={(next) => save((st) => withMinor(st, k, next))}
                    label={id ? (mine.minors.length > 1 ? `Minor ${k + 1}` : "Minor") : k ? "Another minor or certificate" : "Minor or certificate"}
                    idPrefix={`about-minor-${k + 1}`}
                    noun={["minor or certificate", "minors and certificates"]}
                    hint="business, CS, neuroscience"
                    clearable
                  />
                ))}
                {!mine.minors.length && (
                  <label className="flex items-center gap-2">
                    <input type="checkbox" className="size-4 accent-action" checked={about.noMinors} onChange={(e) => change(() => setAboutFlag("noMinors", e.target.checked))} />
                    No minors
                  </label>
                )}
              </div>
            </>
          )}
          {answered && (
            <button type="button" className={BTN_MAIN} onClick={() => setAboutOpen(false)}>
              Done
            </button>
          )}
        </div>
      )}
    </section>
  );
}
