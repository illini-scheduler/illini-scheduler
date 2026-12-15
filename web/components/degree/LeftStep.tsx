"use client";
import { listedByHand, notOpenRules, overlapChecks } from "@/lib/degree";
import { fmtDate, ILLINOIS_HOSTS } from "@/lib/format";
import { minorTick } from "@/lib/mycourses";
import DataLink from "../ui/DataLink";
import Icon from "../ui/Icon";
import { Checklist, GenedSection } from "./Checklist";
import { OverlapNote } from "./OverlapNote";
import { Step } from "./shared";
import type { Check } from "./useChecklist";

export function LeftStep({ c }: { c: Check }) {
  const { meta, st, error, minorErrors, majors, selectedMajor, minors, weights, update, allCourses, deg, minorDegs, ev, minorEvs, minorOverlap, major2Deg, major2Ev, bothMajors, majorUses, minorUses, creditHours, generatedOn, nameOf, taken, hours, finish, major2Finish, minorFinish, apHours } = c;
  return (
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
        {deg && ev && <GenedSection deg={deg} results={ev.results} st={st} update={update} taken={taken} meta={meta} weights={weights} tickPrefix="" finish={finish} />}
        </Step>
  );
}
