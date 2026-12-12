"use client";
import { notOpenRules } from "@/lib/degree";
import { MAX_MINORS, minorTick } from "@/lib/mycourses";
import AboutYouFields from "../AboutYouFields";
import ProgramPicker from "../ProgramPicker";
import { programSummary, Step } from "./shared";
import type { Check } from "./useChecklist";

const MINOR_LABELS = ["Minor", "Second minor", "Third minor"];

export function ProgramStep({ c }: { c: Check }) {
  const { meta, st, majors, selectedMajor, minors, about, setAbout, update } = c;
  return (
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
  );
}
