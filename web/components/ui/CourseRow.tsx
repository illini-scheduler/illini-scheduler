import Link from "next/link";
import { courseHref } from "@/lib/format";

/**
 * One course in any list (search results, gen-ed finder, degree checklist): code and title on the left, then the same
 * columns in the same place on every list, so a course always reads the same way. Columns a list doesn't use are left
 * out of its grid (pass the same `cols` to <CourseRowHeader> and every <CourseRow> of that list).
 *
 * `table` draws the list as a table (the degree checklist's options): a shaded header row, lines between rows and
 * columns, and table roles for screen readers. Its cells are padded, so it turns into a table at a wider container
 * (@4xl) than the plain list (@3xl); narrower, each row stacks like the plain list.
 */
export type CourseCols = { score?: boolean; gpa?: boolean; best?: boolean; rmp?: boolean; next?: boolean; action?: boolean };

const WIDTH: Record<keyof CourseCols, string> = { score: "4rem", gpa: "6.5rem", best: "10.5rem", rmp: "3.5rem", next: "6rem", action: "9rem" };
// the table's cells carry their own padding (px-2), so its columns are that much wider
const TABLE_WIDTH: Record<keyof CourseCols, string> = { score: "5rem", gpa: "7.5rem", best: "11.5rem", rmp: "4.5rem", next: "7rem", action: "10rem" };
const ORDER: (keyof CourseCols)[] = ["score", "gpa", "best", "rmp", "next", "action"];

export function gridTemplate(cols: CourseCols, table = false): string {
  const w = table ? TABLE_WIDTH : WIDTH;
  return ["minmax(0,1fr)", ...ORDER.filter((k) => cols[k]).map((k) => w[k])].join(" ");
}

const rightAligned = (k: keyof CourseCols) => k !== "best" && k !== "next" && k !== "action";

export function CourseRowHeader({ cols, labels, table = false }: { cols: CourseCols; labels: Partial<Record<keyof CourseCols, React.ReactNode>>; table?: boolean }) {
  if (table)
    return (
      <div className="@container" role="rowgroup">
        <div role="row" className="hidden border-b border-line bg-panel text-sm font-semibold text-heading @4xl:grid" style={{ gridTemplateColumns: gridTemplate(cols, true) }}>
          <span role="columnheader" className="px-2 py-2">
            Course
          </span>
          {ORDER.filter((k) => cols[k]).map((k) => (
            <span key={k} role="columnheader" className={`border-l border-line px-2 py-2 ${rightAligned(k) || k === "action" ? "text-right" : ""}`}>
              {labels[k] ?? (k === "action" ? "Schedule" : "")}
            </span>
          ))}
        </div>
      </div>
    );
  return (
    <div className="@container" aria-hidden>
      <div className="hidden gap-x-3 border-b border-line pb-2 text-sm text-muted @3xl:grid" style={{ gridTemplateColumns: gridTemplate(cols) }}>
        <span>Course</span>
        {ORDER.filter((k) => cols[k]).map((k) => (
          <span key={k} className={rightAligned(k) ? "text-right" : ""}>
            {labels[k] ?? ""}
          </span>
        ))}
      </div>
    </div>
  );
}

type Slot = { label: string; value: React.ReactNode; sub?: React.ReactNode };

export default function CourseRow({
  subject,
  number,
  title,
  badges,
  note,
  cols,
  slots,
  action,
  as: Tag = "li",
  linkTitle = true,
  table = false,
  ...rest
}: {
  subject: string;
  number: string;
  title: string;
  badges?: React.ReactNode;
  note?: React.ReactNode;
  cols: CourseCols;
  slots: Partial<Record<Exclude<keyof CourseCols, "action">, Slot>>;
  action?: React.ReactNode;
  as?: "li" | "div";
  linkTitle?: boolean;
  table?: boolean;
} & Record<`data-${string}`, string | number | undefined>) {
  const code = `${subject} ${number}`;
  const name = (
    <p className="leading-snug">
      {linkTitle ? (
        <Link href={courseHref(subject, number)} className="group">
          <span className="font-semibold text-action group-hover:underline">{code}</span> <span className="text-ink group-hover:underline">{title}</span>
        </Link>
      ) : (
        <>
          <span className="font-semibold">{code}</span> <span className="text-ink">{title}</span>
        </>
      )}
    </p>
  );
  const extra = (
    <>
      {badges && <div className="mt-1 flex flex-wrap gap-1">{badges}</div>}
      {note && <div className="mt-1 text-sm text-muted">{note}</div>}
    </>
  );

  if (table) {
    // a cell: full row height so the column lines run top to bottom, content centred in it
    const cell = "flex min-w-0 flex-col justify-center @4xl:border-l @4xl:border-line @4xl:px-2 @4xl:py-2";
    return (
      <Tag className="@container border-b border-line last:border-b-0" role="none" {...rest}>
        <div role="row" className="grid grid-cols-2 gap-x-3 gap-y-2 px-2 py-3 @md:grid-cols-3 @4xl:gap-0 @4xl:p-0 @4xl:[grid-template-columns:var(--cols)]" style={{ "--cols": gridTemplate(cols, true) } as React.CSSProperties}>
          <div role="cell" className="col-span-2 min-w-0 @md:col-span-3 @4xl:col-span-1 @4xl:px-2 @4xl:py-2">
            {name}
            {extra}
          </div>
          {ORDER.filter((k) => cols[k] && k !== "action").map((k) => {
            const s = slots[k as Exclude<keyof CourseCols, "action">];
            return (
              <div key={k} role="cell" className={`${cell} ${rightAligned(k) ? "@4xl:items-end @4xl:text-right" : ""}`}>
                <span className="block text-sm text-muted @4xl:hidden">{s?.label ?? ""}</span>
                <span className="block leading-tight">{s?.value ?? <span className="text-muted">–</span>}</span>
                {s?.sub && <span className="block text-sm text-muted tnum">{s.sub}</span>}
              </div>
            );
          })}
          {cols.action && (
            <div role="cell" className={`col-span-2 @md:col-span-3 @4xl:col-span-1 ${cell} @4xl:items-end`}>
              {action}
            </div>
          )}
        </div>
      </Tag>
    );
  }

  return (
    <Tag className="@container border-b border-line" {...rest}>
      <div className="grid grid-cols-2 gap-x-3 gap-y-2 py-3 @md:grid-cols-3 @3xl:items-center @3xl:[grid-template-columns:var(--cols)]" style={{ "--cols": gridTemplate(cols) } as React.CSSProperties}>
        <div className="col-span-2 min-w-0 @md:col-span-3 @3xl:col-span-1">
          {name}
          {extra}
        </div>
        {ORDER.filter((k) => cols[k] && k !== "action").map((k) => {
          const s = slots[k as Exclude<keyof CourseCols, "action">];
          return (
            <div key={k} className={`min-w-0 ${rightAligned(k) ? "@3xl:text-right" : ""}`}>
              <span className="block text-sm text-muted @3xl:sr-only">{s?.label ?? ""}</span>
              <span className="block leading-tight">{s?.value ?? <span className="text-muted">–</span>}</span>
              {s?.sub && <span className="block text-sm text-muted tnum">{s.sub}</span>}
            </div>
          );
        })}
        {cols.action && <div className="col-span-2 @md:col-span-3 @3xl:col-span-1 @3xl:justify-self-end">{action}</div>}
      </div>
    </Tag>
  );
}
