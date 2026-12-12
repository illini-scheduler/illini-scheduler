"use client";
import { PRESETS } from "@/lib/prefs";
import { DEFAULT_PREFS } from "@/lib/schedule";
import Icon from "../ui/Icon";
import Info from "../ui/Info";
import { Panel, SOFT_EARLY, SOFT_LATE } from "./shared";
import type { Builder } from "./useBuilder";

export function Priorities({ b }: { b: Builder }) {
  const { meta, prefs, setPrefs, panels, setPanels, customOpen, setCustomOpen, set, preset, softChanged, weightRow, timeSelect } = b;
  return (
    <>
      <Panel
        title="What matters to you"
        summary={preset ? `${preset.label}${prefs.softEarly !== DEFAULT_PREFS.softEarly || prefs.softLate !== DEFAULT_PREFS.softLate ? ", custom times" : ""}` : "Custom priorities"}
        open={panels.soft}
        onToggle={() => setPanels((p) => ({ ...p, soft: !p.soft }))}
        testId="priorities"
      >
        <p className="text-sm text-muted">Schedules are ranked by these. Off ignores one; High counts it three times as much as Low.</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Starting points">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={preset?.id === p.id}
              onClick={() => setPrefs((x) => ({ ...x, weights: { ...p.weights } }))}
              className={`rounded border px-2 text-sm leading-7 font-semibold ${preset?.id === p.id ? "border-action bg-action-tint text-heading" : "border-line bg-white text-action hover:border-action"}`}
            >
              {p.label}
            </button>
          ))}
          {!preset && (
            <span className="rounded border border-action bg-action-tint px-2 text-sm leading-7 font-semibold text-heading" data-testid="preset-custom">
              Custom
            </span>
          )}
        </div>
        <button
          type="button"
          className="flex min-h-11 w-fit items-center gap-1.5 font-semibold text-action hover:underline"
          aria-expanded={customOpen}
          aria-controls="priority-sliders"
          onClick={() => setCustomOpen((v) => !v)}
        >
          Customize
          <Icon name="chevronDown" className={`transition-transform motion-reduce:transition-none ${customOpen ? "rotate-180" : ""}`} />
        </button>
        <div id="priority-sliders" hidden={!customOpen} className="space-y-4">
        <div className="space-y-2.5" role="group" aria-label="Priorities">
          {weightRow("gpa", "Higher expected GPA", "Higher expected GPA")}
          {weightRow(
            "prof",
            <span className="inline-flex items-center">
              Best professor
              <Info label="About Best professor">
                Prefers each course&apos;s lecture taught by the professor with the highest best-pick score, the same score and order as the
                course page (course GPA, the professor&apos;s GPA difference and RMP, small samples pulled toward an average). A
                lecture with no scored professor counts as average.
              </Info>
            </span>,
            "Best professor",
            !meta.scorePriors,
            !meta.scorePriors ? "No scores in this build" : undefined,
          )}
          {weightRow("rmp", "Better-rated professors", "Better-rated professors", !meta.rmpAvailable, !meta.rmpAvailable ? "RMP unavailable in this build" : undefined)}
          {weightRow("daysOff", "More days off", "More days off")}
          {weightRow("compact", "Fewer gaps between classes", "Fewer gaps between classes")}
          {weightRow(
            "early",
            <span className="inline-flex flex-wrap items-center gap-1">
              Avoid classes before {timeSelect(prefs.softEarly, SOFT_EARLY, (v) => set("softEarly", v), "Too early means before")}
            </span>,
            "Avoid early classes",
          )}
          {weightRow(
            "late",
            <span className="inline-flex flex-wrap items-center gap-1">
              Avoid classes after {timeSelect(prefs.softLate, SOFT_LATE, (v) => set("softLate", v), "Too late means after")}
            </span>,
            "Avoid late classes",
          )}
          {weightRow("walking", "Avoid rushed walks across campus", "Avoid rushed walks across campus")}
        </div>
        {softChanged && (
          <button
            type="button"
            className="font-semibold text-action hover:underline"
            onClick={() => setPrefs((p) => ({ ...p, weights: { ...DEFAULT_PREFS.weights }, softEarly: DEFAULT_PREFS.softEarly, softLate: DEFAULT_PREFS.softLate }))}
          >
            Reset to balanced
          </button>
        )}
        </div>
      </Panel>
    </>
  );
}
