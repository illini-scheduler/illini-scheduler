"use client";
import type { OverlapCheck } from "@/lib/degree";
import { ILLINOIS_HOSTS, sourceLabel } from "@/lib/format";
import DataLink from "../ui/DataLink";
import Icon from "../ui/Icon";
import Info from "../ui/Info";
import { listOf } from "./shared";

/** A minor's rule for coursework distinct from the major (#112), where the student stands on it, and the catalog's words. */
export function OverlapNote({ ck, hasMajor }: { ck: OverlapCheck; hasMajor: boolean }) {
  const r = ck.rule;
  const met = ck.have >= ck.need;
  const level = r.min_level === 300 ? " (300- or 400-level)" : r.min_level === 400 ? " (400-level)" : r.min_level ? ` (${r.min_level}-level or above)` : "";
  const what = `${ck.need} ${r.min_level && r.min_level >= 300 ? "advanced " : ""}${ck.unit === "hours" ? "hours" : "courses"}${level}`;
  const away = r.minors_too ? "your major or another minor" : "your major";
  const have = ck.unit === "hours" ? `${ck.have} hour${ck.have === 1 ? "" : "s"}` : `${ck.have} course${ck.have === 1 ? "" : "s"}`;
  return (
    <p className="mb-4 flex max-w-3xl items-start gap-2 rounded bg-panel p-3" data-testid="major-overlap" data-met={met}>
      <Icon name={met ? "check" : "alert"} className="mt-1 shrink-0 text-heading" />
      <span>
        <strong>
          At least {what} for the minor must not also count toward {away}.
        </strong>{" "}
        {!hasMajor
          ? "Choose your major to check this."
          : met
            ? `Met: ${have} (${listOf(ck.distinct)}).`
            : `${have[0].toUpperCase()}${have.slice(1)} so far${ck.distinct.length ? ` (${listOf(ck.distinct)})` : ""}.`}
        {hasMajor && ck.maybe.length > 0 && (
          <>
            {" "}
            {listOf(ck.maybe)} {ck.maybe.length === 1 ? "is" : "are"} also on a list for {away}, which you tick by hand: if you count{" "}
            {ck.maybe.length === 1 ? "it there, it doesn't" : "them there, they don't"} count here.
          </>
        )}
        {hasMajor && ck.shared.length > 0 && (
          <>
            {" "}
            {listOf(ck.shared)} {ck.shared.length === 1 ? "counts" : "count"} toward {away} too, so {ck.shared.length === 1 ? "it doesn't" : "they don't"} count here
            {met ? "." : ": this minor leans on courses your major already uses, so plan other advanced courses for it."}
          </>
        )}{" "}
        <Info label="The catalog's words">
          <span className="block">&ldquo;{r.quote}&rdquo;</span>
          <span className="mt-1 block">
            Source:{" "}
            <DataLink href={r.source} hosts={ILLINOIS_HOSTS} className="underline" target="_blank" rel="noopener noreferrer">
              {sourceLabel(r.source)}
            </DataLink>
          </span>
        </Info>
      </span>
    </p>
  );
}
