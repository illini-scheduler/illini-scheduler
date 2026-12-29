"use client";
import { daysStr, fmtTime } from "@/lib/format";
import Icon from "../ui/Icon";
import Info from "../ui/Info";
import { END_TIMES, Panel, parseHHMM, START_TIMES, WEEKDAYS } from "./shared";
import type { Builder } from "./useBuilder";

export function MustHaves({ b }: { b: Builder }) {
  const { prefs, setPrefs, blockForm, setBlockForm, panels, setPanels, moreOpen, setMoreOpen, set, must, mustDefault, moreOn } = b;
  return (
    <>
      <Panel title="Must-haves" summary={mustDefault ? "None set: any time, any day." : must.join(", ")} open={panels.must} onToggle={() => setPanels((p) => ({ ...p, must: !p.must }))} testId="must-haves">
        <p className="text-sm text-muted">A schedule that breaks one of these is never shown.</p>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-sm font-semibold text-heading">No classes before</span>
            <select
              className="mt-1 block w-full rounded border border-line bg-white px-2 py-1.5"
              value={prefs.earliest ?? ""}
              onChange={(e) => set("earliest", e.target.value ? Number(e.target.value) : null)}
              aria-label="No classes before"
            >
              <option value="">Any time</option>
              {START_TIMES.map((t) => (
                <option key={t} value={t}>
                  {fmtTime(t)}
                  {t === 540 ? " (no 8am)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-sm font-semibold text-heading">Done by</span>
            <select
              className="mt-1 block w-full rounded border border-line bg-white px-2 py-1.5"
              value={prefs.latest ?? ""}
              onChange={(e) => set("latest", e.target.value ? Number(e.target.value) : null)}
              aria-label="No classes after"
            >
              <option value="">Any time</option>
              {END_TIMES.map((t) => (
                <option key={t} value={t}>
                  {fmtTime(t)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <fieldset>
          <legend className="text-sm font-semibold text-heading">Days off</legend>
          <div className="mt-1 flex gap-1">
            {WEEKDAYS.map(([bit, l, name]) => {
              const on = !!(prefs.daysOff & bit);
              return (
                <label
                  key={l}
                  title={`Keep ${name} free`}
                  className={`inline-flex h-9 min-w-11 cursor-pointer items-center justify-center rounded border px-2 font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-action ${on ? "border-action bg-action text-white" : "border-line bg-white hover:border-action"}`}
                >
                  <input type="checkbox" className="sr-only" checked={on} onChange={() => set("daysOff", prefs.daysOff ^ bit)} aria-label={`Keep ${name} free`} />
                  {name.slice(0, 3)}
                </label>
              );
            })}
          </div>
        </fieldset>
        <button
          type="button"
          className="flex min-h-11 w-fit items-center gap-1.5 font-semibold text-action hover:underline"
          aria-expanded={moreOpen}
          aria-controls="more-options"
          onClick={() => setMoreOpen((v) => !v)}
          data-testid="more-options-toggle"
        >
          More options
          {moreOn > 0 && <span className="rounded-full bg-action-tint px-2 text-sm leading-6 text-heading tnum">{moreOn} on</span>}
          <Icon name="chevronDown" className={`transition-transform motion-reduce:transition-none ${moreOpen ? "rotate-180" : ""}`} />
        </button>
        <div id="more-options" hidden={!moreOpen} className="space-y-4" data-testid="more-options">
        <div className="space-y-1.5">
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-1 size-4 accent-action" checked={prefs.eligibleOnly} onChange={(e) => set("eligibleOnly", e.target.checked)} />
            <span>
              Only sections I can register for
              <span className="block text-sm text-muted">
                Skip sections whose restrictions clearly leave you out, going by About you above (sections you lock are kept). Unclear ones stay and are marked.
              </span>
            </span>
          </label>
          <div className="flex items-start gap-1">
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1 size-4 accent-action" checked={prefs.includeSpecial} onChange={(e) => set("includeSpecial", e.target.checked)} />
              <span>Include special sections</span>
            </label>
            <Info label="What special sections are">
              Sections with odd codes like &ldquo;AD@&rdquo;, lectures without the discussion every other lecture has, or notes saying they are reserved for a
              group. They are often restricted to a program, so they are skipped unless you include them or lock one.
            </Info>
          </div>
        </div>
        <div className="rounded bg-panel p-3" role="group" aria-labelledby="blocked-h">
          <p id="blocked-h" className="font-semibold text-heading">
            Blocked times
          </p>
          <p className="text-sm text-muted">Work, practice, anything that can&apos;t move.</p>
          <div className="mt-2 flex flex-wrap items-center gap-1">
            {WEEKDAYS.map(([bit, l, name]) => (
              <label
                key={l}
                title={name}
                className={`inline-flex size-8 cursor-pointer items-center justify-center rounded border font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-action ${blockForm.days & bit ? "border-action bg-action text-white" : "border-line bg-white"}`}
              >
                <input type="checkbox" className="sr-only" checked={!!(blockForm.days & bit)} onChange={() => setBlockForm((f) => ({ ...f, days: f.days ^ bit }))} aria-label={`Block ${name}`} />
                {l}
              </label>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <input type="time" className="rounded border border-line bg-white px-1 py-1 text-sm" value={blockForm.s} onChange={(e) => setBlockForm((f) => ({ ...f, s: e.target.value }))} aria-label="Blocked from" />
            <span>to</span>
            <input type="time" className="rounded border border-line bg-white px-1 py-1 text-sm" value={blockForm.e} onChange={(e) => setBlockForm((f) => ({ ...f, e: e.target.value }))} aria-label="Blocked until" />
            <button
              type="button"
              className="rounded border border-action bg-white px-2.5 py-1 text-sm font-semibold text-action hover:bg-action-tint disabled:border-line disabled:text-muted"
              disabled={!blockForm.days || (parseHHMM(blockForm.s) ?? 0) >= (parseHHMM(blockForm.e) ?? 0)}
              onClick={() => {
                setPrefs((p) => ({ ...p, blocked: [...p.blocked, { d: blockForm.days, s: parseHHMM(blockForm.s)!, e: parseHHMM(blockForm.e)! }] }));
                setBlockForm((f) => ({ ...f, days: 0 }));
              }}
            >
              Add
            </button>
          </div>
          {prefs.blocked.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm">
              {prefs.blocked.map((b, i) => (
                <li key={i} className="flex items-center justify-between gap-2 border-t border-line pt-1">
                  <span className="tnum">
                    {daysStr(b.d)} {fmtTime(b.s)}–{fmtTime(b.e)}
                  </span>
                  <button className="font-semibold text-action underline" onClick={() => setPrefs((p) => ({ ...p, blocked: p.blocked.filter((_, j) => j !== i) }))}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        </div>
        {!mustDefault && (
          <button
            type="button"
            className="font-semibold text-action hover:underline"
            onClick={() => setPrefs((p) => ({ ...p, earliest: null, latest: null, daysOff: 0, includeSpecial: false, blocked: [] }))}
          >
            Clear must-haves
          </button>
        )}
      </Panel>

    </>
  );
}
