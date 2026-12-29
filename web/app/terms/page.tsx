import type { Metadata } from "next";
import Link from "next/link";
import LegalPage, { LINK } from "@/components/LegalPage";
import { getMeta } from "@/lib/data";
import { CONTACT_EMAIL } from "@/lib/contact";

export const metadata: Metadata = {
  title: "Terms of use",
  description: "Illini Scheduler is unofficial: check before you register, the rules for reviews, no warranty, and how to reuse its data.",
};

/** Change this date in the same pull request as any change the page describes (#141). */
const UPDATED = "2026-12-28";
const REPO = "https://github.com/illini-scheduler/illini-scheduler";

const Out = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a target="_blank" rel="noopener noreferrer" className={LINK} href={href}>
    {children}
  </a>
);

export default function TermsPage() {
  const repo = getMeta()?.repo_url ?? REPO;
  return (
    <LegalPage
      title="Terms of use"
      updated={UPDATED}
      summary={
        <p>
          Illini Scheduler is an unofficial student project. Use it to plan, then check what matters in the University&apos;s own systems before you
          register. Be decent in reviews, don&apos;t try to break the site, and credit the sources if you reuse its data. By using the site you agree
          to these terms; if you don&apos;t, please don&apos;t use it.
        </p>
      }
      parts={[
        {
          id: "unofficial",
          title: "Unofficial, and not the University's",
          body: (
            <ul>
              <li>
                Illini Scheduler isn&apos;t affiliated with, endorsed by or run by the University of Illinois. Its data is copied from public sources
                and can be wrong or late.
              </li>
              <li>
                Before you register, confirm sections, seats and restrictions in <Out href="https://courses.illinois.edu/">Course Explorer</Out> and
                Self-Service, and degree requirements with your advisor. The site&apos;s limits are listed in{" "}
                <Out href={`${repo}/blob/main/docs/LIMITATIONS.md`}>LIMITATIONS.md</Out>.
              </li>
              <li>Nothing here registers you for anything, holds a seat or changes your records.</li>
            </ul>
          ),
        },
        {
          id: "prices",
          title: "Prices and other things that change",
          body: (
            <p>
              Materials prices are estimates copied from public pages on the date shown. The site sells nothing and takes no payments. What you&apos;re
              charged is up to the University, the bookstore or the publisher, so check with them, and check any Day1Access opt-out deadline, before you
              count on a price. Seats, rooms, times and instructors can change after the site last read them.
            </p>
          ),
        },
        {
          id: "use",
          title: "Using the site fairly",
          body: (
            <>
              <p>The site is free and most of it needs no account. Please don&apos;t:</p>
              <ul>
                <li>try to get into data, accounts or parts of the server that aren&apos;t yours, or get around the sign-in or the limits;</li>
                <li>flood the site or its API with requests, or do anything meant to slow it down or take it offline;</li>
                <li>post reviews or reports with a script, or with someone else&apos;s account;</li>
                <li>try to work out who wrote a review;</li>
                <li>pass the site off as the University&apos;s, or as your own.</li>
              </ul>
              <p>
                Scripts and AI apps are welcome to read the public data, within the limits under <a className={LINK} href="#data">Using the data</a>. Found
                a security hole? Report it privately, as the <Out href={`${repo}/blob/main/SECURITY.md`}>security policy</Out> says, and don&apos;t open
                anyone else&apos;s data to prove it.
              </p>
            </>
          ),
        },
        {
          id: "account",
          title: "Signing in",
          body: (
            <p>
              Signing in is optional and needs your own Illinois account (@illinois.edu). It lets you post and report reviews, and saves your plans and
              settings so they come back on your other devices. You can delete what&apos;s saved on{" "}
              <Link className={LINK} href="/your-data/">
                Your data
              </Link>{" "}
              at any time. Keep your own copy of a plan you can&apos;t afford to lose.
            </p>
          ),
        },
        {
          id: "reviews",
          title: "Course reviews",
          testId: "review-rules",
          body: (
            <>
              <p>The rules for posting a review on the Reviews page:</p>
              <ul>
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
                  . If you can&apos;t sign in, email the same address with your review keys (shown on Your data) or the course, term and what each review
                  said, and a maintainer deletes them within 2 days (
                  <a target="_blank" rel="noopener noreferrer" className={LINK} href={`${repo}/blob/main/docs/BACKEND.md#deleting-for-a-student`}>
                    the steps
                  </a>
                  ).
                </li>
              </ul>
              <p>Reviews are students&apos; opinions, not the site&apos;s. Reviews posted here may not be used to train AI models.</p>
            </>
          ),
        },
        {
          id: "data",
          title: "Using the data",
          body: (
            <>
              <p>
                Everything the site shows is public JSON you can read from scripts, notebooks or AI tools, described in the{" "}
                <Out href={`${repo}/blob/main/docs/API.md`}>data API docs</Out>. You may reuse it if you:
              </p>
              <ul>
                <li>
                  Credit the sources the API docs list: Course Explorer, Wade Fagen-Ulmschneider&apos;s datasets, the Academic Catalog, CITL and Rate
                  My Professors. Rate My Professors ratings belong to Rate My Professors and its reviewers, so link to the professor&apos;s page when
                  you show them.
                </li>
                <li>
                  Go easy on the servers. The files change once a night (seat changes about every 10 minutes), so cache them instead of fetching them
                  again and again. The API and the hosted MCP server allow 60 requests a minute from one address.
                </li>
                <li>Follow each source&apos;s own terms. Where they&apos;re stricter than this page, theirs win.</li>
              </ul>
            </>
          ),
        },
        {
          id: "ownership",
          title: "Who owns what",
          body: (
            <ul>
              <li>
                <strong>The code</strong> is open source under the <Out href={`${repo}/blob/main/LICENSE`}>MIT licence</Out>.
              </li>
              <li>
                <strong>The data</strong> belongs to the sources it&apos;s copied from, listed on the{" "}
                <Link className={LINK} href="/data-sources/">
                  data sources page
                </Link>
                . The MIT licence doesn&apos;t cover it.
              </li>
              <li>
                <strong>Your reviews</strong> are still yours. By posting one you let the site show it publicly, on its pages and in its public data,
                until you delete it or it&apos;s taken down.
              </li>
              <li>
                <strong>Names and logos</strong> of the University, the bookstore, Rate My Professors and others belong to their owners. They&apos;re
                named here only to say what something is or where it came from.
              </li>
            </ul>
          ),
        },
        {
          id: "links",
          title: "Links to other sites",
          body: (
            <p>
              Pages link to Course Explorer, the bookstore, Rate My Professors, AI apps and other sites the project doesn&apos;t run. Their content,
              prices and policies are their own, and a link isn&apos;t an endorsement.
            </p>
          ),
        },
        {
          id: "warranty",
          title: "No warranty",
          body: (
            <>
              <p>
                The site is provided as it is, with no promise that it&apos;s correct, complete or available. It can change, lose features or go down at
                any time.
              </p>
              <p>
                As far as the law allows, nobody working on it is responsible for a loss that comes from using it or relying on it: a class you missed, a
                seat you didn&apos;t get, a charge you didn&apos;t expect or a plan that didn&apos;t work out.
              </p>
            </>
          ),
        },
        {
          id: "corrections",
          title: "Corrections and removals",
          testId: "corrections",
          body: (
            <>
              <p>
                An instructor asking about their own grades, ratings or badges, or anyone reporting something the site gets wrong, can email{" "}
                <a className={LINK} href={`mailto:${CONTACT_EMAIL}`}>
                  {CONTACT_EMAIL}
                </a>
                : no GitHub account needed, and nothing you send is posted in public.
              </p>
              <ul>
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
            </>
          ),
        },
        {
          id: "changes",
          title: "Changes to these terms",
          body: (
            <p>
              Changes are made in public and dated at the top; earlier versions are in{" "}
              <Out href={`${repo}/commits/main/web/app/terms/page.tsx`}>the page&apos;s history</Out>. Using the site after a change means the new
              version applies. If one part of these terms turns out not to hold, the rest still does.
            </p>
          ),
        },
        {
          id: "contact",
          title: "Questions",
          body: (
            <p>
              What the site keeps about you is on the{" "}
              <Link className={LINK} href="/privacy/">
                privacy page
              </Link>
              , and how AI tools are used to build it and read it is in the <Out href={`${repo}/blob/main/docs/AI-USE.md`}>AI use policy</Out>. Ask about
              these terms, or report something the site gets wrong, at{" "}
              <a className={LINK} href={`mailto:${CONTACT_EMAIL}`} data-testid="contact-email">
                {CONTACT_EMAIL}
              </a>{" "}
              or in a <Out href={`${repo}/issues/new`}>GitHub issue</Out>.
            </p>
          ),
        },
      ]}
    />
  );
}
