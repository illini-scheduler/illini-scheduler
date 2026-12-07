import type { Metadata } from "next";
import Link from "next/link";
import ClearData from "@/components/ClearData";
import { CONTACT_EMAIL } from "@/lib/contact";
import { getMeta } from "@/lib/data";
import { fmtDate } from "@/lib/format";
import { RETIRED, STORED } from "@/lib/privacy";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What Illini Scheduler keeps in your browser, what it sends anywhere (almost nothing), and how to delete it.",
};

/** Change this date in the same pull request as any change the page describes (#141). */
const UPDATED = "2026-12-04";
const LINK = "text-action underline hover:text-action-dark";
const REPO = "https://github.com/illini-scheduler/illini-scheduler";

export default function PrivacyPage() {
  const repo = getMeta()?.repo_url ?? REPO;
  return (
    <div className="max-w-3xl space-y-8">
      <header>
        <h1 className="font-display text-2xl font-bold text-heading">Privacy</h1>
        <p className="mt-1 text-muted">Last updated {fmtDate(UPDATED)}</p>
        <p className="mt-3">
          The short version: everything you enter stays in your browser. There are no accounts, no analytics, no ads and no trackers. The only things
          that leave your browser are what you put in a link you share and the reviews you post.
        </p>
      </header>

      <section aria-labelledby="kept-h">
        <h2 id="kept-h" className="font-display text-xl font-bold text-heading">
          What&apos;s kept in your browser
        </h2>
        <p className="mt-2">
          The site saves these in your browser&apos;s storage (localStorage) so they&apos;re there when you come back, apart from your sign-in, which
          is kept for the open tab only (sessionStorage). They stay on this device and in this browser; the site has no copy. The{" "}
          <Link className={LINK} href="/your-data/">
            Your data
          </Link>{" "}
          page shows each one and deletes any of them.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm" data-testid="stored-keys">
            <thead>
              <tr className="border-b border-line">
                <th className="py-2 pr-3 font-semibold">What</th>
                <th className="py-2 pr-3 font-semibold">Where you set it</th>
                <th className="py-2 font-semibold">Saved as</th>
              </tr>
            </thead>
            <tbody>
              {STORED.map((s) => (
                <tr key={s.key} className="border-b border-line align-top">
                  <td className="py-2 pr-3">{s.what}</td>
                  <td className="py-2 pr-3">{s.where}</td>
                  <td className="py-2">
                    <code className="rounded bg-panel px-1 text-[0.85em] break-all sm:break-normal sm:whitespace-nowrap">{s.key}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3" data-testid="retired-keys">
          No longer saved: {RETIRED.map((s, i) => (
            <span key={s.key}>
              {i ? "; " : ""}
              {s.what.toLowerCase()} (<code className="rounded bg-panel px-1 text-[0.85em]">{s.key}</code>)
            </span>
          ))}
          . They went with Just opened on {fmtDate(RETIRED[0].removed)}, and the site deletes them from your browser the next time you open it.
        </p>
        <p className="mt-3">
          Nothing in this list is your name, email or student ID. If your browser blocks storage (some private windows
          do), it all lasts only until you close the tab.
        </p>
        <p className="mt-3" data-testid="shared-origin">
          Browsers keep this storage per web address, and every GitHub Pages site under illini-scheduler.github.io shares that address, so a page
          published there by another project could read it. The project&apos;s rule is that nothing else is published at that address, and the
          site will move to one of its own (
          <a target="_blank" rel="noopener noreferrer" className={LINK} href={`${repo}/issues/276`}>
            #276
          </a>
          ).
        </p>
        <p className="mt-3" data-testid="old-address">
          Until 2026-11-29 the site was at kamransingri.github.io/illini-scheduler/. A link to that address now opens the same page here and, until
          2027-06-01, carries what you saved there in the part of the address after the #, which your browser never sends to a server. The page
          asks before it saves any of it here, and only fills in what&apos;s empty, so nothing you saved here is replaced. Seat alerts and
          watched sections don&apos;t come along: the site no longer has them.
        </p>
      </section>

      <section aria-labelledby="leaves-h">
        <h2 id="leaves-h" className="font-display text-xl font-bold text-heading">
          What leaves your browser
        </h2>
        <ul className="mt-2 list-disc space-y-2 pl-5">
          <li>
            <strong>Share links.</strong> A link you copy (a schedule, a checklist) carries what it shows in the address itself: courses,
            CRNs, your rules, your courses and plan. Anyone you send it to sees that. The site doesn&apos;t store links anywhere.
          </li>
          <li>
            <strong>Nothing, for &ldquo;Use where I am now&rdquo;.</strong> In the schedule builder&apos;s Getting there tab, that button asks your
            browser for your location once. The page uses it to work out walking and bus times and forgets it when you leave; it isn&apos;t saved,
            put in share links or sent anywhere. The hall or building you pick as where you live, or the pin you drop (rounded to about 100
            m), is saved in your browser only, and never in links.
          </li>
          <li data-testid="live-buses-privacy">
            <strong>Live buses, when you press the button.</strong> &ldquo;Show the next buses there&rdquo; (Getting there) sends the location of
            one MTD bus stop, the one nearest the class you&apos;re in or going to, to Illini Scheduler&apos;s API, which asks MTD for its next
            buses with the project&apos;s own key. Your schedule, your classes, where you live and where you are aren&apos;t sent, and the API
            keeps and logs nothing about the request. Like any web host, Supabase sees your IP address. Nothing is sent until you press the button;
            after that the page asks again each minute while it&apos;s open.
          </li>
          <li>
            <strong>Map tiles, when you open a map.</strong> &ldquo;Show Monday&apos;s map&rdquo; (Getting there) loads the map&apos;s streets and
            labels from <a target="_blank" rel="noopener noreferrer" className={LINK} href="https://openfreemap.org/">OpenFreeMap</a>, so like any web host it sees your IP address and
            which part of the map is on screen. Your courses, schedule and where you live aren&apos;t sent; the pins are drawn in your browser.
            No map is loaded until you open one.
          </li>
          <li data-testid="posted-reviews">
            <strong>Reviews you post, and your sign-in.</strong> &ldquo;Post review&rdquo;, &ldquo;Report&rdquo; and the{" "}
            <Link className={LINK} href="/your-data/">
              Your data
            </Link>{" "}
            page ask you to sign in with your Illinois account, through Google or Microsoft (whichever you pick) and Supabase. Posting sends the course, the term, the professor if you
            picked one, your answers, your grade if you gave one, and your comment to the review server. The server reads your address from the sign-in only to check it ends in
            @illinois.edu, and keeps a keyed hash of it so you post one review per course and term. Your address and name aren&apos;t stored with
            the review or shown. The sign-in itself, which holds your address, stays in Supabase until you sign out (the header&apos;s Sign out
            deletes it at once) or for two hours at most; Supabase&apos;s sign-in logs may hold the address for up to a day. Like any web host,
            Supabase sees your IP address; the review server uses it only to count posts for a limit, in memory. Your review shows at once, with
            its term and professor, but never your grade: grades only show as counts by letter, once 5 reviews of the course (or of that
            professor) give one. Your data shows every row the database holds for you, exactly as stored, and deletes any of them; deleting a
            review leaves a note of its course and term (not what it said) so limits still hold. If you can&apos;t sign in, email{" "}
            <a className={LINK} href={`mailto:${CONTACT_EMAIL}`}>
              {CONTACT_EMAIL}
            </a>{" "}
            with your reviewer ID, or the course, term and what each review said, and a maintainer deletes them within 2 days (
            <a target="_blank" rel="noopener noreferrer" className={LINK} href={`${repo}/blob/main/docs/BACKEND.md#deleting-for-a-student`}>
              the steps
            </a>
            ). Curse words and slurs are starred out before
            your review is saved, and a maintainer checks every review someone reports, or that had a slur starred out.
          </li>
          <li>
            <strong>Loading the site.</strong> GitHub hosts the site, the live seat file and the status file the banner reads, so like any web host it sees your IP address and browser
            when pages load, under{" "}
            <a target="_blank" rel="noopener noreferrer" className={LINK} href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">
              GitHub&apos;s privacy statement
            </a>
            . Fonts are served by the site itself, not by a font service.
          </li>
          <li>
            <strong>Links to other sites.</strong> Course Explorer, Self-Service, Rate My Professors, the Academic Catalog and the other sites the pages
            link to only see you if you open the link, under their own policies.
          </li>
          <li>
            <strong>Your AI app.</strong> The MCP server (Use it from your AI app) runs on your own computer and reads the same public data the site
            does. What you type into your AI app is covered by that app&apos;s policy.
          </li>
        </ul>
        <p className="mt-3">
          Accounts are planned. Before they go live, this page will say exactly what they store, and you&apos;ll be able to download or delete
          it.
        </p>
      </section>

      <section aria-labelledby="delete-h">
        <h2 id="delete-h" className="font-display text-xl font-bold text-heading">
          Deleting it
        </h2>
        <p className="mt-2">
          This deletes everything in the table above from this browser, and any service worker left from the seat alerts the site once had. Removing the
          individual pieces works too: the Remove buttons on each page, or your browser&apos;s settings for this site (&ldquo;Clear site data&rdquo;).
        </p>
        <div className="mt-3">
          <ClearData />
        </div>
      </section>

      <section aria-labelledby="contact-h">
        <h2 id="contact-h" className="font-display text-xl font-bold text-heading">
          Questions
        </h2>
        <p className="mt-2">
          Illini Scheduler is an unofficial student project, not run by the University of Illinois. Ask about this page, or report something it gets
          wrong, privately at{" "}
          <a className={LINK} href={`mailto:${CONTACT_EMAIL}`} data-testid="contact-email">
            {CONTACT_EMAIL}
          </a> or in public in a{" "}
          <a target="_blank" rel="noopener noreferrer" className={LINK} href={`${repo}/issues/new`}>
            GitHub issue
          </a>
          . Changes to what the site keeps are made in public, in the same pull request as this page, and dated above.
        </p>
      </section>
    </div>
  );
}
