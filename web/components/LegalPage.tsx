import type { ReactNode } from "react";
import { fmtDate } from "@/lib/format";

export const LINK = "text-action underline hover:text-action-dark";

export type LegalPart = { id: string; title: string; testId?: string; body: ReactNode };

/** The privacy and terms pages: a short version, a list of what's on the page, then numbered sections (#142, #143). */
export default function LegalPage({ title, updated, summary, parts }: { title: string; updated: string; summary: ReactNode; parts: LegalPart[] }) {
  return (
    <div className="lg:grid lg:grid-cols-[15rem_minmax(0,48rem)] lg:gap-10">
      <header className="lg:col-start-2">
        <h1 className="font-display text-2xl font-bold text-heading">{title}</h1>
        <p className="mt-1 text-muted">Last updated {fmtDate(updated)}</p>
        <div className="mt-3 rounded bg-panel px-4 py-3">
          <p className="font-semibold text-heading">The short version</p>
          <div className="mt-1">{summary}</div>
        </div>
      </header>
      <nav aria-label="On this page" className="mt-6 lg:sticky lg:top-20 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:mt-0 lg:self-start">
        <p className="font-semibold text-heading">On this page</p>
        <ol className="mt-2 list-decimal space-y-1 pl-6 text-sm">
          {parts.map((p) => (
            <li key={p.id}>
              <a className={LINK} href={`#${p.id}`}>
                {p.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>
      <div className="mt-8 space-y-8 lg:col-start-2">
        {parts.map((p, i) => (
          <section key={p.id} id={p.id} aria-labelledby={`${p.id}-h`} data-testid={p.testId} className="scroll-mt-16 border-t border-line pt-6">
            <h2 id={`${p.id}-h`} className="font-display text-xl font-bold text-heading">
              {i + 1}. {p.title}
            </h2>
            <div className="mt-2 space-y-3 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">{p.body}</div>
          </section>
        ))}
      </div>
    </div>
  );
}

/** A small table inside a section, which scrolls sideways on a phone. */
export function LegalTable({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[34rem] text-left text-sm">
        <thead>
          <tr className="border-b border-line">
            {head.map((h) => (
              <th key={h} scope="col" className="py-2 pr-3 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-line align-top">
              {r.map((c, j) => (
                <td key={j} className="py-2 pr-3">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
