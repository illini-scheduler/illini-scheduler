"use client";
import { Banners } from "./schedule/Banners";
import { CoursesPanel } from "./schedule/CoursesPanel";
import { MustHaves } from "./schedule/MustHaves";
import { Priorities } from "./schedule/Priorities";
import { Results } from "./schedule/Results";
import type { MetaLite } from "./schedule/shared";
import { useBuilder } from "./schedule/useBuilder";

/** The schedule builder (#510): its state is in schedule/useBuilder.tsx, each panel in schedule/. */
export default function ScheduleBuilder({ meta }: { meta: MetaLite }) {
  const b = useBuilder(meta);
  return (
    <div className="space-y-6">
      <Banners b={b} />
      <div className="grid gap-8 lg:grid-cols-[23rem_minmax(0,1fr)]">
        {/* ---------------- left: courses, must-haves, priorities ---------------- */}
        <div className="space-y-8">
          <CoursesPanel b={b} />
          <MustHaves b={b} />
          <Priorities b={b} />
        </div>

        {/* ---------------- right: results ---------------- */}
        <Results b={b} />
      </div>
    </div>
  );
}
