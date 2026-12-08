import type { Metadata } from "next";
import Link from "next/link";
import { getMeta } from "@/lib/data";
import { CONTACT_EMAIL } from "@/lib/contact";
import { fmtDate } from "@/lib/format";

export const metadata: Metadata = {
  title: "Terms of use",
  description: "Illini Scheduler is unofficial: check before you register, no warranty, and how to reuse its data.",
};

/** Change this date in the same pull request as any change the page describes (#141). */
const UPDATED = "2026-12-04";
const LINK = "text-action underline hover:text-action-dark";
const REPO = "https://github.com/illini-scheduler/illini-scheduler";
const H2 = "font-display text-xl font-bold text-heading";

export default function TermsPage() {
  const repo = getMeta()?.repo_url ?? REPO;
  return (
    <div className="max-w-3xl space-y-8">
      <header>
        <h1 className="font-display text-2xl font-bold text-heading">Terms of use</h1>
        <p className="mt-1 text-muted">Last updated {fmtDate(UPDATED)}</p>
        <p className="mt-3">
          The short version: Illini Scheduler is an unofficial student project. Use it to plan, then check what matters in the University&apos;s own
          systems before you register. You&apos;re welcome to reuse its data if you credit where it comes from.
        </p>
      </header>

      <section aria-labelledby="unofficial-h">
        <h2 id="unofficial-h" className={H2}>
          Unofficial, and not the University&apos;s
        </h2>
        <ul className="mt-2 list-disc space-y-2 pl-5">
          <li>
            Illini Scheduler isn&apos;t affiliated with, endorsed by or run by the University of Illinois. Its data is copied from public sources and
            can be wrong or late.
          </li>
          <li>
            Before you register, confirm sections, seats and restrictions in{" "}
            <a target="_blank" rel="noopener noreferrer" className={LINK} href="https://courses.illinois.edu/">
              Course Explorer
            </a>{" "}
            and Self-Service, and degree requirements with your advisor. The site&apos;s limits are listed in{" "}
            <a target="_blank" rel="noopener noreferrer" className={LINK} href={`${repo}/blob/main/docs/LIMITATIONS.md`}>
              LIMITATIONS.md
            </a>
            .
          </li>
          <li>Nothing here registers you for anything, holds a seat or changes your records.</li>
        </ul>
      </section>

      <section aria-labelledby="warranty-h">
        <h2 id="warranty-h" className={H2}>
          No warranty
        </h2>
        <p className="mt-2">
          The site is provided as it is, with no promise that it&apos;s correct, complete or available. It can change, lose features or go down at any
          time. Nobody working on it is responsible for a class you missed, a seat you didn&apos;t get or a plan that didn&apos;t work out.
        </p>
      </section>

      <section aria-labelledby="data-h">
        <h2 id="data-h" className={H2}>
          Using the data
        </h2>
        <p className="mt-2">
          Everything the site shows is public JSON you can read from scripts, notebooks or AI tools, described in the{" "}
          <a target="_blank" rel="noopener noreferrer" className={LINK} href={`${repo}/blob/main/docs/API.md`}>
            data API docs
          </a>
          . You may reuse it if you:
        </p>
        <ul className="mt-2 list-disc space-y-2 pl-5">
          <li>
            Credit the sources the API docs list: Course Explorer, Wade Fagen-Ulmschneider&apos;s datasets, the Academic Catalog, CITL and Rate My
            Professors. Rate My Professors ratings belong to Rate My Professors and its reviewers, so link to the professor&apos;s page when you
            show them.
          </li>
          <li>
            Go easy on the servers. The files change once a night (seat changes about every 10 minutes), so cache them instead of fetching them
            again and again. When a hosted API exists, its rate limits will be in the API docs.
          </li>
          <li>Follow each source&apos;s own terms. Where they&apos;re stricter than this page, theirs win.</li>
        </ul>
      </section>

      <section id="reviews" aria-labelledby="reviews-h" data-testid="review-rules">
        <h2 id="reviews-h" className={H2}>
          Course reviews
        </h2>
        <p className="mt-2">The rules for posting a review on the Reviews page:</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>
            <strong>Who can post.</strong> Students, signed in with an Illinois account (@illinois.edu). One review per course and term.
          </li>
          <li>
            <strong>What&apos;s shown.</strong> Your answers, your comment, the term and the professor if you picked one. Never your name or address. In a
            small class the term and professor may still point to you, so leave out anything that only you would know. Your grade, if you give
            one, is never shown with your review: only counts by letter, once 5 reviews of the course (or of that professor) give a grade.
          </li>
          <li data-testid="terms-no-edit">
            <strong>No edits.</strong> A review can&apos;t be changed once it&apos;s posted. To fix one, delete it on{" "}
            <Link className={LINK} href="/your-data/">
              Your data
            </Link>{" "}
            and post it again.
          </li>
          <li>
            <strong>Write about the course and the teaching:</strong> the workload, the exams, how it&apos;s graded, what you wish you&apos;d known.
          </li>
          <li>
            <strong>Not allowed:</strong> personal attacks on anyone, slurs or threats; naming or describing another student or a TA; email addresses,
            phone numbers or other contact details; spam, ads, or a review of a course you didn&apos;t take; anything not about this course.
          </li>
          <li>
            <strong>Reports.</strong> Anyone signed in with an Illinois account can report a review for one of these reasons. A maintainer checks
            every reported review, and three reports from different people that it attacks or names someone hide it until then; a maintainer then puts it back, hides it or deletes
            it, and may hide or delete a review that breaks these rules without any report.
          </li>
          <li>
            <strong>Asking for a review to come down.</strong> A professor, or anyone a review names, can report it, or email{" "}
            <a className={LINK} href={`mailto:${CONTACT_EMAIL}`} data-testid="terms-contact">
              {CONTACT_EMAIL}
            </a>
            : no sign-in or GitHub account needed. Each review&apos;s &ldquo;Ask for removal&rdquo; link fills in which review it is; otherwise
            name the course, the term and what it said. A maintainer answers within 2 days, the same as a report, and judges the request by these
            rules. Who wrote a review is never shared, and requests are never posted in public. To delete a review you posted, sign in on{" "}
            <Link className={LINK} href="/your-data/">
              Your data
            </Link>
            . If you can&apos;t sign in, email the same address with your reviewer ID (shown on Your data) or the course, term and what each review
            said, and a maintainer deletes them within 2 days (
            <a target="_blank" rel="noopener noreferrer" className={LINK} href={`${repo}/blob/main/docs/BACKEND.md#deleting-for-a-student`}>
              the steps
            </a>
            ).
          </li>
        </ul>
        <p className="mt-2">Reviews are students&apos; opinions, not the site&apos;s. Reviews posted here may not be used to train AI models.</p>
      </section>

      <section id="corrections" aria-labelledby="corrections-h" data-testid="corrections">
        <h2 id="corrections-h" className={H2}>
          Corrections and removals
        </h2>
        <p className="mt-2">
          An instructor asking about their own grades, ratings or badges, or anyone reporting something the site gets wrong, can email{" "}
          <a className={LINK} href={`mailto:${CONTACT_EMAIL}`}>
            {CONTACT_EMAIL}
          </a>
          : no GitHub account needed, and nothing you send is posted in public.
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>
            <strong>A wrong Rate My Professors match</strong> (an instructor shown with someone else&apos;s ratings) is fixed within a week, with a dated
            row in the list of name matches so the next update keeps it fixed.
          </li>
          <li>
            <strong>Anything not from a public source</strong> is removed or hidden. Grades, schedules, badges and ratings are copied from the public
            sources on the{" "}
            <Link className={LINK} href="/data-sources/">
              data sources page
            </Link>
            ; a mistake in the source itself is corrected there first.
          </li>
          <li>
            <strong>A student review</strong> is judged by the rules above, within 2 days.
          </li>
        </ul>
      </section>

      <section aria-labelledby="more-h">
        <h2 id="more-h" className={H2}>
          More
        </h2>
        <p className="mt-2">
          What the site keeps about you is on the{" "}
          <Link className={LINK} href="/privacy/">
            privacy page
          </Link>
          , and how AI tools are used to build it and read it is in the{" "}
          <a target="_blank" rel="noopener noreferrer" className={LINK} href={`${repo}/blob/main/docs/AI-USE.md`}>
            AI use policy
          </a>
          . Ask about these terms, or report something the site gets wrong, at{" "}
          <a className={LINK} href={`mailto:${CONTACT_EMAIL}`} data-testid="contact-email">
            {CONTACT_EMAIL}
          </a> or in a{" "}
          <a target="_blank" rel="noopener noreferrer" className={LINK} href={`${repo}/issues/new`}>
            GitHub issue
          </a>
          . Changes are made in public and dated above.
        </p>
      </section>
    </div>
  );
}
