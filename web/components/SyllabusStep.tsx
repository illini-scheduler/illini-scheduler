"use client";
// The review form's "From the syllabus" step (#529, DECISIONS D162): how the grade is split and the course's policies,
// as the student remembers them from the syllabus. Only answers to these questions are sent, never the syllabus.
import { useId } from "react";
import { Choices } from "./Choices";
import Icon from "./ui/Icon";
import {
  cleanFacts,
  CUTOFFS,
  GRADE_PARTS,
  LATE,
  MAX_DROP,
  MAX_LINK,
  MAX_MIDTERMS,
  MAX_PART_TEXT,
  MAX_WEIGHTS,
  MIDTERM_WHERE,
  NO_FACTS,
  pointsToPercents,
  SYLLABUS_ATTENDANCE,
  type Cutoffs,
  type Late,
  type MidtermWhere,
  type SyllabusAttendance,
  type SyllabusFacts,
} from "@/lib/syllabus";

/** A grade part as the form holds it: what's typed, before it's a number. */
type Row = { part: string; amount: string; drop: string };

export type SyllabusForm = {
  rows: Row[];
  /** the course counts points, so each row's amount is points and the percents are worked out */
  points: boolean;
  midterms: string;
  midtermWhere: MidtermWhere | null;
  cutoffs: Cutoffs | null;
  aCutoff: string;
  attendance: SyllabusAttendance | null;
  late: Late | null;
  lateN: string;
  extraCredit: boolean | null;
  groupWork: boolean | null;
  link: string;
};

export const NO_SYLLABUS_FORM: SyllabusForm = {
  rows: [],
  points: false,
  midterms: "",
  midtermWhere: null,
  cutoffs: null,
  aCutoff: "",
  attendance: null,
  late: null,
  lateN: "",
  extraCredit: null,
  groupWork: null,
  link: "",
};

const num = (s: string): number | null => (s.trim() === "" || !/^\d+$/.test(s.trim()) ? null : Number(s.trim()));
const filled = (rows: Row[]) => rows.filter((r) => r.part.trim() !== "" || r.amount.trim() !== "");

/** Each filled row's percent: as typed, or worked out from the points. */
function rowPercents(f: Pick<SyllabusForm, "rows" | "points">): (number | null)[] {
  const rows = filled(f.rows);
  if (!f.points) return rows.map((r) => num(r.amount));
  const pts = rows.map((r) => num(r.amount) ?? 0);
  const pct = pointsToPercents(pts);
  return rows.map((_, i) => (pct.length ? pct[i] : null));
}

/**
 * The facts a form's answers give; null when nothing is answered. A number that isn't a whole number is kept as NaN,
 * so `syllabusProblems` names it instead of it disappearing.
 */
export function factsFromForm(f: SyllabusForm): SyllabusFacts | null {
  const pct = rowPercents(f);
  const n = (s: string) => (s.trim() === "" ? null : (num(s) ?? Number.NaN));
  return cleanFacts({
    ...NO_FACTS,
    weights: filled(f.rows).map((r, i) => ({ part: r.part.trim(), pct: pct[i] ?? Number.NaN, drop: n(r.drop) })),
    midterms: n(f.midterms),
    midterm_where: f.midtermWhere,
    cutoffs: f.cutoffs,
    a_cutoff: n(f.aCutoff),
    attendance: f.attendance,
    late: f.late,
    late_n: n(f.lateN),
    extra_credit: f.extraCredit,
    group_work: f.groupWork,
    link: f.link.trim() || null,
  });
}

/** A saved draft's facts back in the form, to edit. */
export function syllabusFormFrom(x: SyllabusFacts | null | undefined): SyllabusForm {
  if (!x) return NO_SYLLABUS_FORM;
  return {
    rows: x.weights.map((w) => ({ part: w.part, amount: String(w.pct), drop: w.drop ? String(w.drop) : "" })),
    points: false,
    midterms: x.midterms === null ? "" : String(x.midterms),
    midtermWhere: x.midterm_where,
    cutoffs: x.cutoffs,
    aCutoff: x.a_cutoff === null ? "" : String(x.a_cutoff),
    attendance: x.attendance,
    late: x.late,
    lateN: x.late_n === null ? "" : String(x.late_n),
    extraCredit: x.extra_credit,
    groupWork: x.group_work,
    link: x.link ?? "",
  };
}


const box = "min-h-9 rounded border border-line bg-white px-2 placeholder:text-muted";
const YES_NO = [
  [true, "Yes"],
  [false, "No"],
] as const;

export default function SyllabusStep({ value, onChange }: { value: SyllabusForm; onChange: (f: SyllabusForm) => void }) {
  const id = useId();
  const set = (p: Partial<SyllabusForm>) => onChange({ ...value, ...p });
  const setRow = (i: number, p: Partial<Row>) => set({ rows: value.rows.map((r, j) => (j === i ? { ...r, ...p } : r)) });
  const pct = rowPercents(value);
  const total = pct.reduce<number>((t, p) => t + (p ?? 0), 0);
  const filledIndex = (i: number) => filled(value.rows.slice(0, i + 1)).length - 1;

  return (
    <>
      <p className="text-sm text-muted">
        Answer from the syllabus you had. Don&apos;t paste or upload it: it belongs to the instructor. Shown on the course page once a contributor checks it
        or another student&apos;s split matches.
      </p>
      <fieldset data-testid="syllabus-weights">
        <legend className="text-sm font-semibold">How the grade was split</legend>
        <datalist id={`${id}-parts`}>
          {GRADE_PARTS.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
        {value.rows.length > 0 && (
          <table className="mt-1 text-sm">
            <thead className="sr-only">
              <tr>
                <th>Part</th>
                <th>{value.points ? "Points" : "Percent"}</th>
                <th>Lowest dropped</th>
                <th>Remove</th>
              </tr>
            </thead>
            <tbody>
              {value.rows.map((r, i) => (
                <tr key={i}>
                  <td className="pr-1 pb-1">
                    <input
                      type="text"
                      list={`${id}-parts`}
                      maxLength={MAX_PART_TEXT}
                      aria-label={`Part ${i + 1} of the grade`}
                      placeholder="Homework"
                      className={`${box} w-40`}
                      value={r.part}
                      onChange={(e) => setRow(i, { part: e.target.value })}
                    />
                  </td>
                  <td className="pr-1 pb-1 whitespace-nowrap">
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label={`${r.part || `Part ${i + 1}`}: ${value.points ? "points" : "percent"}`}
                      className={`${box} w-16`}
                      value={r.amount}
                      onChange={(e) => setRow(i, { amount: e.target.value })}
                    />{" "}
                    {value.points ? (
                      <span className="text-muted">pts{pct[filledIndex(i)] != null && r.amount.trim() ? ` = ${pct[filledIndex(i)]}%` : ""}</span>
                    ) : (
                      "%"
                    )}
                  </td>
                  <td className="pr-1 pb-1 whitespace-nowrap">
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label={`${r.part || `Part ${i + 1}`}: how many of the lowest scores are dropped (0 to ${MAX_DROP})`}
                      placeholder="0"
                      className={`${box} w-12`}
                      value={r.drop}
                      onChange={(e) => setRow(i, { drop: e.target.value })}
                    />{" "}
                    <span className="text-muted">dropped</span>
                  </td>
                  <td className="pb-1">
                    <button
                      type="button"
                      className="inline-flex size-8 items-center justify-center rounded text-muted hover:text-action"
                      aria-label={`Remove ${r.part || `part ${i + 1}`}`}
                      onClick={() => set({ rows: value.rows.filter((_, j) => j !== i) })}
                    >
                      <Icon name="x" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <button
            type="button"
            className="inline-flex min-h-9 items-center gap-1 font-semibold text-action hover:underline disabled:opacity-40"
            disabled={value.rows.length >= MAX_WEIGHTS}
            onClick={() => set({ rows: [...value.rows, { part: "", amount: "", drop: "" }] })}
          >
            <Icon name="plus" /> Add a part
          </button>
          <label className="inline-flex items-center gap-1.5">
            <input type="checkbox" checked={value.points} onChange={() => set({ points: !value.points })} />
            Graded in points
          </label>
          {filled(value.rows).length > 0 && (
            <span className={total === 100 ? "text-up" : "font-semibold text-down"} data-testid="syllabus-total" aria-live="polite">
              Total {total}%{total === 100 ? "" : ", needs to be 100%"}
            </span>
          )}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <label className="text-sm font-semibold">
          Midterms{" "}
          <input
            type="text"
            inputMode="numeric"
            aria-label={`How many midterms, 0 to ${MAX_MIDTERMS}`}
            className={`${box} ml-1 w-12 font-normal`}
            value={value.midterms}
            onChange={(e) => set({ midterms: e.target.value })}
          />
        </label>
        <Choices
          legend="Given"
          name={`${id}-where`}
          options={MIDTERM_WHERE.map(([v, label]) => [v, label] as const)}
          value={value.midtermWhere}
          onChange={(midtermWhere) => set({ midtermWhere })}
          onClear={() => set({ midtermWhere: null })}
        />
      </div>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <Choices
          legend="Letter grades"
          name={`${id}-cutoffs`}
          options={CUTOFFS.map(([v, label]) => [v, label] as const)}
          value={value.cutoffs}
          onChange={(cutoffs) => set({ cutoffs })}
          onClear={() => set({ cutoffs: null, aCutoff: "" })}
        />
        {value.cutoffs === "fixed" && (
          <label className="text-sm font-semibold">
            An A from{" "}
            <input
              type="text"
              inputMode="numeric"
              aria-label="The lowest percent for an A, 50 to 100"
              placeholder="93"
              className={`${box} w-14 font-normal`}
              value={value.aCutoff}
              onChange={(e) => set({ aCutoff: e.target.value })}
            />
            %
          </label>
        )}
      </div>
      <Choices
        legend="Attendance policy"
        name={`${id}-attendance`}
        options={SYLLABUS_ATTENDANCE.map(([v, label]) => [v, label] as const)}
        value={value.attendance}
        onChange={(attendance) => set({ attendance })}
        onClear={() => set({ attendance: null })}
      />
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <Choices
          legend="Late work"
          name={`${id}-late`}
          options={LATE.map(([v, label]) => [v, label] as const)}
          value={value.late}
          onChange={(late) => set({ late, lateN: late === "none" ? "" : value.lateN })}
          onClear={() => set({ late: null, lateN: "" })}
        />
        {(value.late === "penalty" || value.late === "grace") && (
          <label className="text-sm font-semibold">
            {value.late === "penalty" ? "Percent off a day" : "Grace days"}{" "}
            <input
              type="text"
              inputMode="numeric"
              aria-label={value.late === "penalty" ? "Percent off a day, 1 to 100" : "Grace days for the term, 1 to 100"}
              className={`${box} w-14 font-normal`}
              value={value.lateN}
              onChange={(e) => set({ lateN: e.target.value })}
            />
          </label>
        )}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        <Choices legend="Extra credit" name={`${id}-extra`} options={YES_NO} value={value.extraCredit} onChange={(extraCredit) => set({ extraCredit })} onClear={() => set({ extraCredit: null })} />
        <Choices legend="Group work" name={`${id}-group`} options={YES_NO} value={value.groupWork} onChange={(groupWork) => set({ groupWork })} onClear={() => set({ groupWork: null })} />
      </div>
      <label className="block text-sm font-semibold">
        Public syllabus link <span className="font-normal text-muted">(only if anyone can open it; not Canvas, Box or Google Drive)</span>
        <input
          type="url"
          maxLength={MAX_LINK}
          placeholder="https://"
          className={`${box} mt-1 block w-full font-normal`}
          value={value.link}
          onChange={(e) => set({ link: e.target.value })}
        />
      </label>
    </>
  );
}
