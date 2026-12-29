"use client";
import { PRESETS } from "@/lib/prefs";
import { Panel } from "./shared";
import type { Builder } from "./useBuilder";

export function Priorities({ b }: { b: Builder }) {
  const { setPrefs, panels, setPanels, preset } = b;
  return (
    <Panel title="What matters to you" summary={preset?.label} open={panels.soft} onToggle={() => setPanels((p) => ({ ...p, soft: !p.soft }))} testId="priorities">
      <p className="text-sm text-muted">Pick what schedules are ranked by.</p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="What matters to you">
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
      </div>
    </Panel>
  );
}
