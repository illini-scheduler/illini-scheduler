import type { Metadata } from "next";
import Link from "next/link";
import ClearData from "@/components/ClearData";
import LegalPage, { LegalTable, LINK } from "@/components/LegalPage";
import { CONTACT_EMAIL } from "@/lib/contact";
import { getMeta } from "@/lib/data";
import { fmtDate } from "@/lib/format";
import { RETIRED, STORED } from "@/lib/privacy";
import { KEPT_IN_WORDS, SYNC_KEYS } from "@/lib/saved";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What Illini Scheduler keeps in your browser, what your account keeps when you sign in, what it sends anywhere, and how to delete it.",
};

/** Change this date in the same pull request as any change the page describes (#141). */
const UPDATED = "2026-12-28";
const REPO = "https://github.com/illini-scheduler/illini-scheduler";
const CODE = "rounded bg-panel px-1 text-[0.85em]";

const Out = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a target="_blank" rel="noopener noreferrer" className={LINK} href={href}>
    {children}
  </a>
);
const YourData = () => (
  <Link className={LINK} href="/your-data/">
    Your data
  </Link>
);

export default function PrivacyPage() {
  const repo = getMeta()?.repo_url ?? REPO;
  return (
    <LegalPage
      title="Privacy"
      updated={UPDATED}
      summary={
        <p>
          Signed out, everything you enter stays in your browser. There are no analytics, no ads and no trackers. The only things that leave your
          browser are what you put in a link you share, the reviews you post, the few requests listed below, and, while you&apos;re signed in, your
          plans and settings, saved to your account so they come back on your other devices. Your data is never sold.
        </p>
      }
      parts={[
        {
          id: "glance",
          title: "At a glance",
          body: (
            <LegalTable
              head={["What", "Where it's kept", "Who can see it", "How long"]}
              rows={[
                ["What you enter, signed out", "This browser", "You, and anyone using this browser", "Until you delete it"],
                ["Your plans and settings, signed in", "Your account, on Supabase", "You. Not other students or contributors", "Until you delete it, or a year without signing in"],
                ["A review you post", "The review database, on Supabase", "Everyone, without your name, address or grade", "Until you delete it"],
                ["Your sign-in, with your address", "This tab, and Supabase", "Not shown to anyone", "Until you sign out, two hours at most; sign-in logs up to a day"],
                ["A link you share", "In the link itself", "Anyone you send it to", "The site keeps no copy"],
              ]}
            />
          ),
        },
        {
          id: "kept",
          title: "What's kept in your browser",
          body: (
            <>
              <p>
                The site saves these in your browser&apos;s storage (localStorage) so they&apos;re there when you come back, apart from the ones that
                say this tab only (sessionStorage). They stay on this device and in this browser; signed out, the site has no copy. <YourData /> shows
                each one and deletes any of them.
              </p>
              <div className="overflow-x-auto">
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
                          <code className={`${CODE} break-all sm:break-normal sm:whitespace-nowrap`}>{s.key}</code>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p data-testid="retired-keys">
                No longer saved:{" "}
                {RETIRED.map((s, i) => (
                  <span key={s.key}>
                    {i ? "; " : ""}
                    {s.what.toLowerCase()} (<code className={CODE}>{s.key}</code>)
                  </span>
                ))}
                . They went with Just opened on {fmtDate(RETIRED[0].removed)}, and the site deletes them from your browser the next time you open it.
              </p>
              <p>
                Apart from the sign-in, which holds your address, nothing in this list is your name, email or student ID. If your browser blocks
                storage (some private windows do), it all lasts only until you close the tab.
              </p>
              <p>
                <strong>Cookies.</strong> The site sets none. Google&apos;s and Microsoft&apos;s sign-in pages set their own when you use them.
              </p>
              <p data-testid="shared-origin">
                Browsers keep this storage per web address, and every GitHub Pages site under illini-scheduler.github.io shares that address, so a page
                published there by another project could read it. The project&apos;s rule is that nothing else is published at that address, and the
                site will move to one of its own (<Out href={`${repo}/issues/276`}>#276</Out>).
              </p>
              <p data-testid="old-address">
                Until 2026-11-29 the site was at kamransingri.github.io/illini-scheduler/. A link to that address now opens the same page here and,
                until 2027-06-01, carries what you saved there in the part of the address after the #, which your browser never sends to a server. The
                page asks before it saves any of it here, and only fills in what&apos;s empty, so nothing you saved here is replaced. Seat alerts and
                watched sections don&apos;t come along: the site no longer has them.
              </p>
            </>
          ),
        },
        {
          id: "posted",
          title: "Signing in, and reviews you post",
          testId: "posted-reviews",
          body: (
            <>
              <p>
                &ldquo;Post review&rdquo;, &ldquo;Report&rdquo; and <YourData /> ask you to sign in with your Illinois account, through Google or
                Microsoft (whichever you pick) and Supabase.
              </p>
              <ul>
                <li>
                  <strong>What a review sends.</strong> The course, the term, the professor if you picked one, your answers, your grade if you gave
                  one, and your comment. Curse words and slurs are starred out before it&apos;s saved.
                </li>
                <li>
                  <strong>What everyone sees.</strong> Your review shows at once, with its term and professor, but never your name, address or grade.
                  Grades only show as counts by letter, once 5 reviews of the course (or of that professor) give one.
                </li>
                <li>
                  <strong>Your address.</strong> The server reads it from the sign-in only to check it ends in @illinois.edu, and keeps keyed hashes
                  of it, different for each review and report, so you post one review per course and term and no one with the database can tell that
                  two reviews are by the same student. Your address and name aren&apos;t stored with the review.
                </li>
                <li>
                  <strong>The sign-in itself,</strong> which holds your address, stays in Supabase until you sign out (the header&apos;s Sign out
                  deletes it at once) or for two hours at most. Supabase&apos;s sign-in logs may hold the address for up to a day.
                </li>
                <li>
                  <strong>Your IP address.</strong> Like any web host, Supabase sees it. The review server uses it only to count posts for a limit, in
                  memory.
                </li>
                <li>
                  <strong>Moderation.</strong> A maintainer checks every review someone reports, or that had a slur starred out.
                </li>
                <li>
                  <strong>Deleting.</strong> Your data shows every row the database holds for you, exactly as stored, and deletes any of them. Deleting
                  a review leaves a note of its course and term (not what it said) so limits still hold. If you can&apos;t sign in, email{" "}
                  <a className={LINK} href={`mailto:${CONTACT_EMAIL}`}>
                    {CONTACT_EMAIL}
                  </a>{" "}
                  with your review keys (shown on Your data), or the course, term and what each review said, and a maintainer deletes them within 2 days
                  (<Out href={`${repo}/blob/main/docs/BACKEND.md#deleting-for-a-student`}>the steps</Out>).
                </li>
              </ul>
            </>
          ),
        },
        {
          id: "account",
          title: "Your account, while you're signed in",
          testId: "account-privacy",
          body: (
            <>
              <p>Signing in saves these to your account, so they come back on any device where you sign in with the same Illinois account:</p>
              <ul>
                {KEPT_IN_WORDS.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
              <p>
                They&apos;re saved exactly as your browser keeps them (
                {SYNC_KEYS.map((k, i) => (
                  <span key={k}>
                    {i ? ", " : ""}
                    <code className={CODE}>{k}</code>
                  </span>
                ))}
                ), compressed, at most 50 KB.
              </p>
              <ul>
                <li>
                  <strong>Who can see it.</strong> It&apos;s in a private table of Illini Scheduler&apos;s database on Supabase that only the
                  site&apos;s server reads. It isn&apos;t public, and other students and contributors can&apos;t see it. It&apos;s never sold, shared,
                  shown to anyone, or used for ads or AI.
                </li>
                <li>
                  <strong>How it&apos;s filed.</strong> Under an account ID: a keyed hash of your address, made differently from your reviews&apos;
                  hashes so they can&apos;t be matched. Your name and address aren&apos;t stored with it.
                </li>
                <li>
                  <strong>Never saved to it:</strong> where you live, your review drafts and the banners you hid.
                </li>
                <li>
                  <strong>When it saves.</strong> A few seconds after you make a change; your other devices pick it up when you open or come back to
                  the site. Signing out stops saving and leaves this browser&apos;s copy as it is.
                </li>
                <li>
                  <strong>The first time a browser syncs,</strong> what it has and what the account has are merged, never overwritten: a plan with the
                  same name and other courses comes in as &ldquo;(this device)&rdquo;. If your plans don&apos;t fit in 50 KB, the ones that don&apos;t
                  fit stay in this browser only, and Your data says how many. If this browser and your account have more than 10 plans together, the
                  extra ones from this browser wait on Your data, in this browser only, until you bring them back or delete them.
                </li>
                <li>
                  <strong>How long.</strong> Until you delete it on <YourData />, which also downloads it. An account nobody signs in to for a year is
                  deleted.
                </li>
              </ul>
              <p>
                Before your first sign-in, a notice says what an account keeps; tick &ldquo;Don&apos;t show this again&rdquo; to skip it next time.
              </p>
            </>
          ),
        },
        {
          id: "leaves",
          title: "What else leaves your browser",
          body: (
            <ul>
              <li>
                <strong>Share links.</strong> A link you copy (a schedule, a checklist) carries what it shows in the address itself: courses, CRNs,
                your rules, your courses and plan, after the <code>#</code>, the part of an address browsers never send to a server. Anyone you send it
                to sees that. The site doesn&apos;t store links anywhere.
              </li>
              <li>
                <strong>Nothing, for where you live.</strong> In the schedule builder&apos;s Getting there tab, the hall or building you pick as where
                you live, or the pin you drop (rounded to about 100 m), is saved in your browser only, and never in links or sent anywhere. The site
                never asks your browser for your location.
              </li>
              <li data-testid="live-buses-privacy">
                <strong>Live buses, when you press the button.</strong> &ldquo;Show the next buses there&rdquo; (Getting there) sends the location of
                one MTD bus stop, the one nearest the class you&apos;re in or going to, to Illini Scheduler&apos;s API, which reads MTD&apos;s public
                live feed for its next buses. Your schedule, your classes, where you live and where you are aren&apos;t sent, and the API keeps and
                logs nothing about the request. Nothing is sent until you press the button (or Refresh); the page never asks on its own.
              </li>
              <li>
                <strong>Map tiles, when you open a map.</strong> &ldquo;Show Monday&apos;s map&rdquo; (Getting there) loads the map&apos;s streets and
                labels from OpenFreeMap. Your courses, schedule and where you live aren&apos;t sent; the pins are drawn in your browser. No map is
                loaded until you open one.
              </li>
              <li>
                <strong>Your AI app.</strong> The MCP server (Use it from your AI app) reads the same public data the site does. Run on your own
                computer, it sends us nothing. Added by its web address, your AI app sends its lookups, such as a course code or your must-haves, to
                our server, which answers and doesn&apos;t keep or log them. What you type into your AI app is covered by that app&apos;s policy.
              </li>
            </ul>
          ),
        },
        {
          id: "services",
          title: "Services the site relies on",
          body: (
            <>
              <p>Like any web host, each of these sees your IP address when your browser connects to it, under its own policy:</p>
              <LegalTable
                head={["Service", "What it does here", "When", "Its policy"]}
                rows={[
                  [
                    "GitHub",
                    "Hosts the pages, the live seat file and the status file the banner reads",
                    "Every page",
                    <Out key="g" href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">
                      GitHub&apos;s privacy statement
                    </Out>,
                  ],
                  [
                    "Supabase",
                    "Runs the sign-in, the reviews, your account and the API",
                    "Pages that show reviews, live buses, and signing in",
                    <Out key="s" href="https://supabase.com/privacy">
                      Supabase&apos;s privacy policy
                    </Out>,
                  ],
                  [
                    "Google or Microsoft",
                    "Confirms your Illinois account",
                    "Only when you sign in",
                    <span key="m">
                      <Out href="https://policies.google.com/privacy">Google</Out>, <Out href="https://www.microsoft.com/privacy/privacystatement">Microsoft</Out>
                    </span>,
                  ],
                  [
                    "OpenFreeMap",
                    "Draws the map's streets and labels, so it sees which part of the map is on screen",
                    "Only when you open a map",
                    <Out key="o" href="https://openfreemap.org/privacy/">
                      OpenFreeMap&apos;s privacy policy
                    </Out>,
                  ],
                ]}
              />
              <p>Fonts are served by the site itself, not by a font service.</p>
              <p>
                <strong>Links to other sites.</strong> Course Explorer, Self-Service, Rate My Professors, the Academic Catalog, the bookstore and the
                other sites the pages link to only see you if you open the link, under their own policies.
              </p>
            </>
          ),
        },
        {
          id: "safety",
          title: "How it's protected",
          body: (
            <>
              <ul>
                <li>The site and its server are reached over HTTPS, so what&apos;s sent is encrypted on the way.</li>
                <li>Saved plans and reviews are in private tables that the site&apos;s public key can&apos;t open. The public view of a review leaves out who wrote it.</li>
                <li>Once a sign-in is gone, your address is kept only as keyed hashes, and the key isn&apos;t in the database or the public code.</li>
                <li>The code is public, so anyone can check that this page is true.</li>
              </ul>
              <p>
                No system is perfectly safe. If you find a hole, report it privately, as the{" "}
                <Out href={`${repo}/blob/main/SECURITY.md`}>security policy</Out> says.
              </p>
            </>
          ),
        },
        {
          id: "delete",
          title: "Seeing, downloading and deleting it",
          body: (
            <>
              <ul>
                <li>
                  <strong>On the server.</strong> <YourData /> shows your reviews and account as they&apos;re stored, downloads them, and deletes them.
                </li>
                <li>
                  <strong>In this browser.</strong> The button below deletes everything in the table above from this browser, and any service worker
                  left from the seat alerts the site once had. The Remove buttons on each page, or your browser&apos;s settings for this site
                  (&ldquo;Clear site data&rdquo;), work too. It doesn&apos;t touch your account.
                </li>
              </ul>
              <ClearData />
            </>
          ),
        },
        {
          id: "changes",
          title: "Changes to this page",
          body: (
            <p>
              Changes to what the site keeps are made in public, in the same pull request as this page, and dated at the top. Earlier versions are in{" "}
              <Out href={`${repo}/commits/main/web/app/privacy/page.tsx`}>the page&apos;s history</Out>.
            </p>
          ),
        },
        {
          id: "contact",
          title: "Questions",
          body: (
            <p>
              Illini Scheduler is an unofficial student project, not run by the University of Illinois. Ask about this page, or report something it
              gets wrong, privately at{" "}
              <a className={LINK} href={`mailto:${CONTACT_EMAIL}`} data-testid="contact-email">
                {CONTACT_EMAIL}
              </a>{" "}
              or in public in a <Out href={`${repo}/issues/new`}>GitHub issue</Out>. The rules for using the site are in the{" "}
              <Link className={LINK} href="/terms/">
                terms of use
              </Link>
              .
            </p>
          ),
        },
      ]}
    />
  );
}
