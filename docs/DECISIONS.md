# Decisions

Every judgment call behind the site, newest last: a threshold, a rule, a trade-off, or something left out on purpose.
The first phases (D0 to D12) were the autonomous first build; later entries are numbered one per feature or issue.

To add one, append a `## <What it's about> (<date>, issue #N)` section at the end with the next number (`D66.1`,
`D66.2`...), one bold-titled bullet per call saying what was decided and why. When a call replaces an older one, say
which ("replaces D39.3"). Refer to entries by number from code comments and other docs.

## Phase 0

- **D0.1 Public repo.** The doc says `gh repo create --public`. The owner first asked for a private repo, then
  switched to public so GitHub Pages works on a free plan (Pages on a private repo needs GitHub Pro/Team).
- **D0.2 No GitHub remote from this session.** The cloud session's GitHub token is scoped to repositories
  attached at session start; `POST /user/repos` is refused (403, "sessions are bound to their configured
  repositories") and attaching another repo was refused by the session's permission policy. Work happens in a
  local git repo at `/home/user/illini-scheduler`; "create the repo and push" is in Needs a human.
- **D0.3 Network.** `courses.illinois.edu` and `www.ratemyprofessors.com` are denied by this session's egress
  policy (proxy 403 on CONNECT). `raw.githubusercontent.com`, `github.com`, PyPI and npm work. With no remote,
  the GitHub Actions fetch fallback cannot run here, so:
  - **Course Explorer data comes from Wade Fagen-Ulmschneider's `course-catalog/` mirror** in
    `wadefagen/datasets` (a CSV per term, scraped from the same Course Explorer API: CRN, section, type,
    times, days, room, building, instructors, enrollment status, description, degree attributes). This is
    real data, not a stand-in. The direct XML crawler (`pipeline/course_explorer.py --source api`) is also
    implemented and will be used automatically where the network allows (GitHub Actions).
  - **RMP** cannot be reached; the client is implemented and cached, the pipeline records
    "RMP unavailable", and the UI links out to RMP search instead of showing numbers.
- **D0.4 Python 3.13** is what the container has (doc says 3.11+). CI pins 3.11 to prove the floor.
- **D0.5 Web toolchain pins.** Next 15.5 (App Router, static export), React 19.1, TypeScript 5.9,
  Tailwind 4.1, Vitest 3.2, ESLint 9 + eslint-config-next 15. Newer majors (TS 7, ESLint 10, Next 16) were
  skipped to avoid compatibility churn. `@playwright/test` is pinned to 1.63.0 to match the pre-installed
  Chromium (no browser re-install).
- **D0.6 Generated data is not committed.** `data/raw/`, `data/illini.db` and `web/public/data/` are
  rebuilt by `make data` (local and in the nightly workflow), keeping the repo small. Small, real samples for
  the four reference courses are committed under `fixtures/` so tests run offline.

## Phase 1 — Course Explorer ingestion

- **D1.1 Terms.** Current term = Fall 2026 (`2026-fa`); next published term = Spring 2027 (`2027-sp`). The pipeline
  loads 14 terms (Fall 2022 to Spring 2027, including summers) so Phase 4 has offering history.
- **D1.2 Fields stored** (from the Course Explorer schema, as exposed by the XML `mode=cascade` course document and
  by the CSV mirror's columns): term, CRN, subject, number, section number, status code, part of term, section
  status, enrollment status, section title, section credit hours, section text, section notes; per meeting: type
  code + name, start, end, days, room, building, instructors. Course level: label, description, credit hours,
  courseSectionInformation, sectionDegreeAttributes (gen-ed), classScheduleInformation. The XSD on the docs page
  could not be read (host blocked); the list comes from the CSV mirror's columns, which the mirror's scraper takes
  1:1 from that XML. `section_text` / `section_notes` are only present in API mode; the CSV mirror leaves them blank.
- **D1.3 Linked-section rule.** A section is `primary` unless all its meetings are secondary types
  (DIS, OD, LAB, LBD, OLB, Q, PR). If every section code starts with two letters and some first-letter group holds
  two or more components (e.g. `AL1` + `AD1..ADn`, `EL1` + `EDA..EDN`), sections link only within that group.
  Otherwise any primary pairs with any secondary of each needed type (`*`, e.g. STAT 107 `L1/L2` + `Y01..`).
  Courses with only one component (RHET 105: every LCD/ONL section is standalone) have one-section bundles. A CRN
  with several meetings (e.g. lecture + lab in one CRN) is one section with a `meetings` list.
- **D1.4 Extra `meetings` table.** The spec's `sections` row holds one time/place; multi-meeting CRNs (692 rows in
  Spring 2027) need all of them for conflict checks, so `sections` keeps the primary meeting and `meetings` has all.
- **D1.5 Type codes.** Course Explorer uses numbered variants (`S1`, `L2`, `E3`, `BD1`...). Types are normalised by
  their *name* (Lecture-Discussion -> LCD, Online -> ONL, ...).
- **D1.6 "At least one LEC" for CS 124** is read as "a lecture-type section": in both loaded terms CS 124's lectures
  are `OLC` (Online Lecture), so the test accepts LEC/LCD/OLC/OLD.
- **D1.7 Enrollment status freshness.** The CSV mirror's snapshot date is the upstream commit date of that term's
  file (Spring 2027: 2026-10-30, before registration opened, so status is blank; Fall 2026: 2026-03-25). The UI
  shows that date as "checked at" and always links to live seats.
- **D1.8 Mixed encodings.** The GPA and gen-ed CSVs mix UTF-8 lines with Windows-1252 lines; `pipeline/textio.py`
  decodes line by line.
- **D1.9 Handmade XML fixtures.** `fixtures/course-explorer/HANDMADE_*.xml` are generated from the real CSV slice
  in the documented XML layout so the XML parser is tested offline; a test asserts the XML and CSV parsers agree.
  Replaced by real saved responses on 2026-11-17 (fixtures/README.md, #32).

## Phase 2 — GPA and grade disparity
- **D2.1 Real columns** of `gpa/uiuc-gpa-dataset.csv`: Year, Term, YearTerm, Subject, Number, Course Title,
  Sched Type, A+, A, A-, B+, B, B-, C+, C, C-, D+, D, D-, F, W, Students, Primary Instructor. 110,326 rows,
  terms 2005-fa to 2026-su (upstream updated 2026-10-29). `Students` = graded students (W not included).
  Gen-ed file is `geneds/gened-courses.csv` (not `uiuc-geneds-dataset.csv` as the plan said): Year, Term,
  TermYear, Course, Course Title, ACP, CS, HUM, NAT, QR, SBS; Spring 2027 only, 926 courses.
- **D2.2 Windows.** `avg_gpa` covers Fall 2015 onward (ten years; older grading would skew the averages).
  `recent_avg_gpa` covers the last 8 regular terms in the dataset (Fall 2022 to Spring 2026). Both ranges travel
  with every number to the UI.
- **D2.3 Grade disparity delta** = the instructor's GPA minus the course GPA *in the same terms*, weighted by the
  instructor's students. A plain "instructor avg minus all-time course avg" would penalise anyone who taught
  before grade inflation. Instructors with < 60 students are flagged `limited_data`.
- **D2.4 Percent buckets** (A/B/C/DF) are shares of graded students; W% is W / (graded + W).
- **D2.5 RHET 105 has no GPA data in the window.** Its sections hold at most 20 students, and FERPA exclusions drop
  those from the dataset after 2013. The UI says "No grade data" and doesn't borrow numbers from other courses.
- **D2.6 Instructor identity** for GPA rows is `names.instructor_key` ("last|first"); see Phase 3.
- **D2.7 Never publish what the University withholds (#192).** The University leaves small sections out of the GPA
  data under FERPA, because their grades could identify a student. Wade's README, quoting the University's FOIA
  answer: "courses with 20 or fewer students were excluded (the smallest course in the dataset has 21 students)."
  `gpa.compute` checks every row it is given, inside the GPA window or not, and stops the build
  (`gpa.WithheldGradeData`, `make data` exits 1) when `Students` or the letter-grade total (A+ to F, W not counted)
  is under 21, naming up to 20 of the rows. It doesn't drop them quietly: a small row means the source changed or
  someone added data, and a person should look. A course with no rows (RHET 105, D2.5) keeps showing "No grade data";
  nothing fills it in from another course, term or source.

## Phase 3 — Instructor matching and Rate My Professors

- **D3.1 instructor_key** = `last|first` (letters only, accents stripped, suffixes dropped) when a first name is
  known, else `last|initial`. GPA-dataset identities always have first names, so Course Explorer names
  (`Last, F`) link to them through `InstructorMatcher`; unlinked names get a `last|initial` key of their own.
- **D3.2 Truncation.** The GPA dataset cuts last names at 15 characters ("Fagen-Ulmschnei", "de la Garza Val").
  A 15-character raw last name may prefix-match a longer one (letters only, at least 8 letters).
- **D3.3 Matching order.** (1) `data/name_overrides.csv`; (2) same subject, last name + compatible first
  name/initial; ties go to whoever taught that exact course most recently; still tied -> logged, not linked;
  (3) no candidate in the subject -> accept a *unique* global match (cross-listed courses are often recorded
  under one subject only, e.g. STAT/CS 107); several -> logged. Everything not linked goes to `data/unmatched.csv`.
- **D3.4 Match-rate denominator.** The GPA dataset only names the *primary* instructor of record, so TAs leading
  discussions/labs can never match. The report shows both "all names" and "names on primary (lecture) sections".
- **D3.5 RMP.** Implemented per spec (school id from RMP's own search, exact last name + compatible first name +
  plausible department, two-person initial collisions are not guessed, 2 concurrent / 0.5 s delay, 7-day cache,
  3 snippets ≤ 200 chars; who is looked up, the cache and the matching changed in D18). The host is blocked here, so `meta.rmp_status = unavailable` and the UI links to RMP's
  search page. Tests used HANDMADE fixtures with invented placeholder values until 2026-11-17; now real
  saved answers (fixtures/README.md), which showed that RMP sends no rating tags any more.
- **D3.6 Teachers Ranked as Excellent.** Instructor-role rows since Fall 2020 are joined on (last name, course
  number, compatible initial) among instructors who taught that number; only unique matches get a badge.

## Phase 4 — Offering history and course changes

- **D4.1 History window.** The last 8 regular terms *published* (Fall 2023 to Spring 2027) plus the last 3 summers.
  Course Explorer only publishes one term ahead, so the prediction targets the first unpublished term
  (**Fall 2027**). For Spring 2027 the UI uses the published schedule directly ("Offered in Spring 2027: yes/no").
- **D4.2 Labels.** Every fall and spring / Fall only / Spring only / Fall|Spring, odd|even years /
  Almost every fall and spring (7 of 8) / Irregular (k of the last 8) / Summer only / Not offered recently, with
  ", plus summers" when it ran in at least 2 of the last 3 summers.
- **D4.3 Prediction.** High = ran every time in that season in the window (or matches an odd/even-year pattern);
  Medium = at least half the time and at least once in the last 4 regular terms; otherwise Low. The reason string
  says which.
- **D4.4 Changes** compare consecutive *regular* offerings (summer listings often differ in format) over the whole
  window, so the UI can show a timeline. Text is compared after lower-casing and stripping punctuation/whitespace;
  long text gets a word-level diff. Delivery mode buckets primary sections by online share (≥ 90% online,
  ≤ 10% in-person, else hybrid) and needs a 30-point swing to count. "New instructor" is only computed for the
  latest offering against all earlier ones (more than 3 new names collapse into one line), because multi-section
  courses like RHET 105 rotate dozens of instructors every term.
- **D4.5 Prerequisite summaries** say "now lists CS 413", not "now requires", because most UIUC prerequisite
  lists are alternatives ("One of CS 173, CS 413, ...").
- **D4.6 Renumbering** isn't detected; there's no structured link between old and new numbers in the data. Known gap.
  Linked by hand since #29 (D23).

## Phase 5 — Exam and grading format

- **D5.1 Schema.** n_midterms, has_final (yes / no / optional), exam_mode (in-person / CBTF / online / take-home),
  curve (yes / no), attendance_required, homework_platform (list), group_projects, textbook_required. Each field
  stores value, agree, total and up to 4 evidence items (source, quote ≤ 120 chars).
- **D5.2 Rules.** Negative patterns ("no final", "not curved", "attendance is not mandatory") are checked
  before positive ones within a sentence. Rules are written to avoid domain false positives found in real
  descriptions: "curve fitting", "normal curve", "take-home devices", "computer-based testing" (as a topic) and
  "ALEKS placement score" don't count.
- **D5.3 Sources available in this build.** Course descriptions and section info (real). Section text/notes need
  the XML API, and RMP reviews need ratemyprofessors.com; both were blocked. No student notes have been
  submitted, so `data/notes/` ships with only a README (no invented notes). Result: 66 course/instructor profiles
  with at least one supported field. Everything else is "unknown", which the UI says plainly.
- **D5.4 Course-level evidence** (description) applies to every instructor of that course and is stored under the
  `*` key too, so the course page can show it when no instructor-specific evidence exists.
- **D5.5 Clipped names.** The GPA dataset cuts "Primary Instructor" at 25 characters ("Driggs-Campbell, Katherin").
  When a lone first name might be clipped, the display uses the initial.

## Phase 6 — Course search and course page

- **D6.1 Hybrid rendering.** 7,026 course pages are pre-rendered (`generateStaticParams`) with the header and the
  "Before you register" summary in the HTML. Sections, instructor cards, chart, changes and notes render
  client-side from `data/course/{SUBJ}/{NUM}.json`. Server-rendering everything would roughly double each page
  (HTML + RSC payload) for 7,000 pages. Full build: 34 s, 294 MB including 45 MB of JSON.
- **D6.2 Default term** on a course page = next term (Spring 2027) when the course has sections then, else the
  latest term it has (e.g. MATH 221 opens on Fall 2026 with "Not offered in Spring 2027").
- **D6.3 Seat status.** The Spring 2027 snapshot predates registration, so status reads "Not published" with the
  snapshot date and a "Check live seats" link per section (Course Explorer `?sectionId=CRN`). "% sections open"
  appears only when status is known; otherwise the summary shows the number of lecture sections listed.
- **D6.4 Mobile layout.** Sections render as a responsive grid that becomes stacked cards below 768px, so there is no
  horizontal scrolling at 375px (no wide `<table>`).
- **D6.5 Source on hover.** `<Metric>` shows source + term range + sample size in a tooltip on hover and keyboard
  focus (and as `title`).
- **D6.6 RMP link-out** uses RMP's generic search (`/search/professors?q=<name> University of Illinois`), so no
  school id is guessed or hard-coded.
- **D6.7 "Suggest a note"** opens a prefilled issue at `https://github.com/illini-scheduler/illini-scheduler/issues/new`
  (label `student-note`). It works once the repo exists (Needs a human #1).

## Phase 7 — Gen-ed finder

- **D7.1 Rows** = every course with a gen-ed code (UIUC gen-ed list for Spring 2027, merged with the codes parsed from
  Course Explorer "Degree Attributes") that has a page: 841 courses, including ones not offered in Spring 2027
  (shown "Not offered") so the "next term only" filter has a purpose.
- **D7.2 Category filter** selects gen-ed *codes* (HP, LA, NW, ...) grouped by category; a course matches if it
  has any selected code. "Double-dips" = 2+ categories.
- **D7.3 "Open next term"** uses published seat status when known; Spring 2027 status isn't published yet, so it
  becomes "Has sections in Spring 2027" and the label says so.
- **D7.4 Time filters** (no 8am, no Friday, online only) pass if *some* valid section bundle (lecture + linked
  sections) satisfies them; the bundle summaries are precomputed in the export.
- **D7.5 Small samples.** A "GPA from 200+ students" filter keeps tiny courses (n=23) from topping the GPA sort;
  every row shows n.
- **D7.6 HTML entities.** Upstream titles contain `&amp;` etc.; the pipeline now decodes them (`html.unescape`).

## Phase 8 — Schedule builder

- **D8.1 Bundles** reuse the Phase 1 link rule (one section per component inside a link group). Sections with
  status code `P` (pending) are skipped. Bundles with identical meeting times, parts of term and campus areas are
  merged (the best by GPA/RMP is shown, with "+N same-time options"), which shrinks the search a lot (RHET 105:
  106 sections become 24 bundles).
- **D8.2 Conflicts.** Overlap on a shared day = conflict; online/arranged never conflict; first-half (A) and
  second-half (B) sections never conflict with each other. Back-to-back = gap ≤ 10 minutes (UIUC's passing
  period); it counts as a "rushed walk" only when the two buildings are in different coarse campus areas
  (`lib/campus.ts`: Engineering, Main Quad, South, East; unknown buildings never count).
- **D8.3 Search.** Exact branch-and-bound: courses with the fewest bundles first, best bundles first, and a
  pairwise conflict/walk table precomputed once. Bounds: days used, early days and rushed walks only grow;
  GPA/RMP take each remaining course's best bundle; compactness counts as perfect. A heavy 6-course cart (PHYS 211,
  RHET 105, CHEM 102, MATH 231, CS 124, ECON 102: 3.1 M combinations) is solved exactly in about 0.5 s. A 1.5 s
  budget is the safety net (the UI says when it stopped early).
- **D8.4 Rules vs preferences.** "No classes before", "No Friday" and blocked times are hard filters (the
  acceptance test needs *no* 8am at all); the six weights (GPA, RMP, before-10am days, days off, gaps, walks) are
  0-3 sliders. Expected GPA = credit-weighted instructor GPA for that course (limited-data instructors skipped),
  falling back to the course GPA.
- **D8.5 .ics** uses America/Chicago with a VTIMEZONE, weekly RRULE with UNTIL in UTC, half-term sections clipped
  to their half, and the break week removed with EXDATE. Instruction dates are **estimates**
  (`web/lib/terms.ts`; the academic calendar page was blocked) and the UI says so.
- **D8.6 Cart** lives in localStorage and in the URL (`?c=CS124,MATH231!12345&t=2027-sp`; `!CRN` = locked;
  `@21-660` = a time lock, days mask and start minute, after any `!CRN`: one of the course's sections must meet
  then, #139).
  A URL with `c` replaces the stored cart so shared links open exactly.

## Final QA — fixes from the independent reviewer

- **D9.1 Impossible schedules explain themselves.** When nothing fits, the builder lists course pairs that can
  never coexist ("GER 261 (TR 11:00am–12:20pm) always overlaps STAT 200 ..."). When one course can't fit, it says
  why (invalid locked pair, only special sections left, or which rules exclude it), and the schedules are labelled
  "(without X)" instead of looking complete.
- **D9.2 Share links don't overwrite your list.** If you already have a saved list, a shared link is shown with
  "Use this list / Back to my list". Links now carry the rules (`e`, `nf`, `b`, `w`, `sp`) and the open schedule
  (`i`), and a link with rules regenerates automatically. Rules are also remembered in localStorage.
- **D9.3 Special sections.** Sections with a symbol in the code (`AD@`) or a lecture whose letter group lacks the
  discussion/lab every other group has (CS 124 `WWC`, `CSP`/online-program sections) are flagged "special" on course
  pages and skipped by the builder unless "Include special sections" is on or the CRN is locked (48 sections in Spring
  2027: 41 lecture-without-discussion, 7 symbol codes).
- **D9.4 Locks** are one select per component (Lecture / Discussion / Lab), so "any section" clears a lock and two
  lectures can't both be locked.
- **D9.5 One GPA basis per number.** Instructor cards show the instructor's all-time GPA (the same basis as the ±
  delta, which compares with the course *in the same terms*), with recent GPA in parentheses. The course figure
  in that section is labelled "All-time course average" with its term range. The summary box keeps the
  recent average and says so.
- **D9.6 Gen-ed finder** keeps filters in the URL (Back, reload and links preserve them), defaults to "Only GPA from
  200+ students" so one-term n=42 courses don't top the list, shows % A, and adds Composition I.
- **D9.7 Smaller fixes:** Enter in the builder's search adds the course; lower-case course URLs redirect; "cs-124"
  parses; "biggest recent change" only looks at the last two terms; "New instructor" wording says "no record of
  teaching it Fall 2022 to Fall 2026"; full last names from Course Explorer replace the GPA dataset's clipped ones;
  the RMP weight is disabled while RMP is unavailable; cart count in the nav; compact mobile nav and calendar labels.
- **D9.8 Not changed:** typo-tolerant search ("calclus") and "calc 2" synonyms, and collapsing near-duplicate
  schedules that differ only by a same-time discussion (they're listed under "Same-time alternatives").
  Known issues.

## Deploy

- **D10.1 Partial Course Explorer failures.** The first GitHub run died on one course page (TAM 416) that kept
  failing. The crawler now tolerates up to 10% failed course pages, fills just those courses from the CSV mirror,
  and falls back to the mirror for the whole term beyond that.
- **D10.2 RMP time budget.** About 3,400 instructors teach next term; at 2 concurrent / 0.5 s that's longer than a
  CI job should run. Each run looks up instructors with the most lecture sections first for up to
  `RMP_BUDGET_SECONDS` (20 min), then uses cached answers only; the 7-day cache (restored by actions/cache) lets
  coverage grow nightly. Coverage is recorded in `meta.rmp_coverage`.
- **D10.3 HTTP 202 from Course Explorer** means "page still being generated": the second GitHub run got it for
  1,180 of 4,450 Fall 2026 cascade pages. The crawler now waits with a capped backoff (up to 8 tries) and makes a
  second pass over failed pages after 30 s before falling back to the mirror.
- **D10.4 RMP loop crash** (`KeyError`) for instructors matched to GPA rows older than the stats window: they now
  get an identity from their Course Explorer name. Regression test added. This only appeared with real RMP access.
- **D10.5 First successful refresh on GitHub** (run 41771969328): Fall 2026 came live from the Course Explorer API
  (12,835 sections). For Spring 2027, 3,054 of 4,516 cascade pages were still "being generated" (HTTP 202) even
  after the second pass, so that term fell back to the mirror (snapshot 2026-10-30), as designed. RMP worked: 20 min
  of lookups, exam profiles went from 66 to 530. The RMP cache is now saved even when later steps fail (separate
  restore/save steps), so lookups are never thrown away.
- **D10.6 RMP access and `tisuela/ratemyprof-api`.** Early in the build, this session's network policy blocked
  `www.ratemyprofessors.com` (proxy 403), so RMP could only run on GitHub Actions. The allowlist now includes it
  (the bare `ratemyprofessors.com` is still blocked but unused). The suggested library scrapes the legacy
  `/filter/professor/?...&sid=` endpoint, which now returns **404**; RMP moved to the GraphQL API our client already
  uses, so the library wasn't adopted. Two fixes came from verifying real data: a profile with 0 ratings is shown as
  "no ratings yet" (RMP reports it as 0.0, which read as a terrible score), and name searches return 20 results
  instead of 8 so common last names ("Thomas, D") don't push the right person off the list.

## After launch

- **D11.1 Seat availability.** The Course Explorer XML feed stopped carrying `enrollmentStatus`, so once Fall 2026
  came from the live API every section read "Not published". The public course page
  (`courses.illinois.edu/schedule/{year}/{season}/{SUBJ}/{NUM}`) still shows "Availability: Open / Closed /
  Open (Restricted) / CrossListOpen / Pending" per section, so `pipeline/availability.py` reads it for the current
  and next term: one page per course, ≤ 4 concurrent requests, retries, a 15-minute budget, about 3 minutes for both
  terms. It never fails the pipeline. "Checked at" is the time of that fetch. **Seat counts (capacity, seats left,
  waitlist) are only in Self-Service behind a NetID login and are never scraped**; the site links there.
- **D11.2 Throttling on GitHub.** The first deploy with availability read Fall 2026 for only 4,735 sections and
  Spring 2027 for none. Pages failed right after the Course Explorer API crawl had made thousands of
  "still generating" (HTTP 202) retries. The same requests work from elsewhere, so the runner was most likely
  throttled. Changes: the API crawl probes 60 pages first and skips straight to the mirror if more than 30% aren't
  ready; availability uses 2 concurrent requests, pauses all workers on 429/503 (honouring Retry-After), retries
  failures once after a 60 s cool-down, and logs the failure reasons. A section without a status in a term that has
  statuses shows "Unknown" (not "Not published").
- **D11.3 Separate, slow availability job.** Even with backoff, the nightly build got HTTP 202 for most Course
  Explorer pages (26,644 refusals for Fall, 34,412 for Spring) while the same pages loaded fine from elsewhere. So:
  `.github/workflows/availability.yml` runs daily at 04:17 UTC for up to 4.5 h, reading about one page per second,
  next term first, oldest-checked courses first. It cools down 15 s after a refusal and 5 min after 10 in a row,
  saves progress every 100 pages, and commits `data/availability/<term>.json` (CRN → status + time checked). The
  nightly site build reads those files (`AVAILABILITY_MODE=file`) and no longer calls the Course Explorer XML feed
  (`SOURCE=csv`): sections come from the mirror. Each section's badge shows when it was checked (on hover). The
  first files were seeded from the build session, which Course Explorer doesn't throttle.

## Next steps 1–3 (2026-11-05)

- **D12.1 Sections from the course pages.** The slow availability job now parses the whole Course Explorer course
  page (`parse_course_page`): title, credits, description, gen-eds and every section row with all its meetings
  (type, code, times, days, room/building, instructors), part of term and section notes / restrictions. The nightly
  build replaces the mirror's sections for every course the job has read (`apply_web_rows`) and adds courses that
  aren't in the mirror. The job also discovers courses from Course Explorer's subject index, falling back to the
  mirror's list if that index can't be read. Example of why it matters: CS 124's WWC section meets W 4:00 and
  M 5:00 per Course Explorer; the March mirror said M/R 4:30. The XML API crawler stays for local use only.
- **D12.2 Special sections from notes.** Only special-program wording ("is for students at…", "learning community",
  "reserved for", "only for students") marks a section special. Ordinary "Restricted to <majors>" doesn't; that
  shows as the Restricted status instead. Section notes appear under each section row.
- **D12.3 Seat-change history.** Each section keeps `[status, checked_at, since]`; a status change appends an
  event (kept 21 days). Course pages show a "Seat changes" timeline and "since <day>" on recently changed badges.
  Every course gets an RSS feed (`data/feeds/{SUBJ}/{NUM}.xml`) for watching seats in a feed reader or a
  Slack/Discord feed bot. A **Just opened** page lists the last week's openings, filterable by term and subject.
  A static site can't send email/push itself; RSS is the no-backend way to alert. Checks are about daily, so every
  surface says to confirm in Self-Service.
- **D12.4 Search.** Typo tolerance (edit distance ≤ 1 for 4–7 letters, ≤ 2 for 8+, adjacent swaps count as one)
  on title words and instructor last names; a small alias table ("calc 2" → MATH 231, "intro cs" → CS 124, ...),
  each checked against real titles. A code-like query whose "subject" doesn't exist ("calc 2") is not treated as a
  course code.
- **D12.5 CI hygiene.** Actions moved to their current majors (checkout/setup-python/setup-node v7, cache v6,
  upload-pages-artifact/deploy-pages v5), runners pinned to `ubuntu-24.04`, `next lint` replaced by the ESLint CLI,
  and the build runs Lighthouse on a course page (fails below performance 0.80 or accessibility 0.90).
- **D12.6 Lighthouse in CI uses the median of 3 runs.** The first gated build scored performance 0.76 on GitHub's
  runner; locally the same page scored 0.89 and 0.99 on back-to-back runs, with only total blocking time moving
  (shared-CPU noise). Thresholds are unchanged.
- **D12.7 The data-summary commit can't block a deploy.** A run failed because main moved while it ran and its push
  was rejected. The step now rebases and retries 3 times and is `continue-on-error`.
- **D12.8 Co-instructors.** Course Explorer separates co-instructors with `<br/>` inside one cell; the first parser
  joined them ("Choi, Y Lee, S Malvandi, A", 737 Spring courses affected), which the instructor count on the live
  site gave away (3,059 instead of ~3,300). The parser now reads text nodes; names already stored are repaired with
  a "Last, Initial" splitter when the build loads them (no re-crawl needed). Spring 2027 now has 3,307 instructor
  names from the pages, 3,215 of them also in the mirror.

## Redesign and degree planner (2026-11-16)

- **D13.1 RMP partial failures.** RMP answered one teacher search ("Cheslow") with an error from its own search backend
  and `teachers: null`. The client only treated a response with *no* data as a failure, so it cached this one for 7
  days and `search_teachers` crashed, which stopped `make data` (and would have stopped every run for a week). Now a
  response with `errors` is never cached and a null result is "no match this run"; the next run retries it. This is
  the only change to `pipeline/rmp.py`.
- **D13.2 Windows.** The RSS feeds are written as UTF-8 explicitly (the default locale encoding on Windows, cp1252,
  can't encode "→"). Everything else the pipeline writes is ASCII JSON.
- **D13.3 Visual direction** (DESIGN.md). Illinois brand web palette and fonts (Source Sans 3 + Montserrat, self-hosted
  through `next/font` at build time, so builds need network access the way `make data` already does). Each colour has
  one meaning: Industrial blue for every link and action, green/red only for above/below the course average, three
  seat colours. Tailwind's type and radius scales are reset so only five sizes and one radius exist.
- **D13.4 Course page around professors.** One row per professor teaching the selected term, on a column grid shared by
  every row: GPA in this course, difference from the course in the same terms, grade bar, RMP quality / difficulty /
  would-take-again with the number of ratings, the Teachers Ranked as Excellent badge, and lectures taught with how
  many are open. The row expands to that professor's sections, grades, tags, reviews, exam notes and RMP link. Only
  instructors of a lecture (primary) section are "professors"; people who only lead discussions or labs are listed
  behind "Discussion and lab instructors (n)" with the same row design (MATH 221 Fall 2026 had 2 lecturers and 17
  discussion instructors as 19 identical cards). Section rows name their professor as a button that opens and scrolls
  to that row. "Compare" shows the same professors as a sortable table.
- **D13.5 Reviews.** Each review shows the course it was written for and its date; reviews for this course come first,
  others are labelled "Written for CS 105" and listed after. Two show by default. The pipeline keeps the 3 most recent
  snippets per professor across all courses (D3.5), so often none are for this course; keeping more would mean
  changing the RMP client, which this work leaves alone (the cached responses already hold 20 ratings, so it would cost
  no extra requests). Listed under Next steps.
- **D13.6 Grades over time** (removed 2026-11-30, D98.2) was a table with one horizontal stacked bar per term (newest first) instead of an SVG
  column chart: the SVG's 9-unit labels rendered at about 5px on a 375px phone.
- **D13.7 Sources behind (i).** Every number keeps its source, term range and sample size, now in an `Info` popover that
  opens on hover, keyboard focus and tap (the old dotted-underline tooltip needed a mouse).
- **D13.8 Other pages** (Phase 3) use the same tokens and components with no change in behaviour. Any list of courses
  is a `CourseRow` (search results, gen-ed finder, later the degree checklist). Errors and warnings use an alert icon
  and the neutral panel, not red, because red only means "below the course average". The page grew from 64 to 72rem so
  a course row fits its columns beside the gen-ed filters; rows use container queries, so the same row stacks in the
  schedule builder's 22rem sidebar.
- **D13.9 Schedule builder colours.** Courses keep a colour each in the calendar and cart (categorical, from the brand's
  supporting colours: Industrial, Berry, Arches, Altgeld, Illini Blue, Storm; green and the seat-status hues are left
  out). The cart cards lost their tinted backgrounds; a coloured edge is enough to match the calendar. The lock menus
  dropped the padlock emoji.
- **D13.10 Degree data** lives in `data/degrees/<id>.yaml` (schema in `docs/DEGREE-DATA.md`): requirement groups
  with rules `all`, `n_of`, `hours` and `manual`; items can be a code, a sequence that counts as one ("RHET 101 +
  RHET 102") or a list of alternatives; `from` takes number ranges ("FIN 400-499") and gen-ed codes; `exclude`,
  `max_hours`, `min_from`, `not_with` and `exclusive` cover the catalog's caveats. The first file is the Finance + Data
  Science BS, 2026-2027 catalog, read 2026-11-16, with the campus gen-ed groups the page says apply. Schema errors stop
  `make data`; codes missing from the loaded Course Explorer terms are logged and exported as `unknown`.
- **D13.11 Double counting is data, with its quote.** Each program file lists the rules it rests on, checked in order:
  no course for two Cultural Studies categories, and a Cultural Studies course may count elsewhere
  (gened.illinois.edu/requirements); program courses may count as gen-eds ("Some Gen Ed requirements may be met by
  courses required and/or electives in the program", the program page). Any other pair (two program groups, or two
  non-Cultural-Studies gen-ed categories) is shown as "rules unclear" instead of guessed. "Four additional" 400-level
  Finance courses becomes `not_with: [finance-required]`, so FIN 411 can't count twice.
- **D13.12 Language requirement** is `manual`: high-school study and proficiency exams satisfy it, so a list of courses
  can't decide it. The checklist lets the student tick it.
- **D13.13 Test hygiene.** Python 3.13 warns about SQLite connections left open; ten existing tests never closed theirs
  and the warning surfaced once more tests ran. `pipeline/tests/conftest.py` closes every connection a test opens.
- **D13.14 My courses** (`web/lib/mycourses.ts`) works like the cart: localStorage plus the URL (`?p=<program>&m=STAT107,
  MATH220~c,CS124~p&x=language`; no suffix = completed, `~c` = AP or transfer credit, `~p` = in progress). A shared
  link shows a "Use this list / Back to my list" choice instead of overwriting a saved list. Nothing leaves the browser.
- **D13.15 How the checklist counts** (`web/lib/degree.ts`). Groups are filled in catalog order with completed courses
  before in-progress ones; AP and transfer credit count as completed. A course already used elsewhere counts again only
  when the program's rules allow that pair; when they say no or don't say, it isn't counted twice and the group explains
  why ("the catalog doesn't say whether it can count here too... ask your advisor"). A group met only through
  in-progress courses is "in progress". Variable-credit courses count at their minimum hours, with a note. Options for
  an open group are its missing listed courses, or its eligible list limited to courses offered in the loaded terms,
  ranked by the best-pick score with the course's best next-term professor. Options that would also fill another open
  requirement say so ("Also counts for ..."), or say the catalog is unclear, or that they count for only one.
- **D13.16 Prerequisites are never judged.** If a course's prerequisite text names a course that isn't in My courses (or
  names none), the row shows "Check prerequisites:" with the catalog text; it never says the student is or isn't
  eligible.
- **D13.17 Smaller fixes found on the way.** Bare dates ("2026-11-16") were shown a day early because they were read as
  UTC midnight and printed in Chicago time (this also shifted RMP review dates); badges wrap instead of overflowing a
  phone screen; the checklist waits for the saved list before drawing, so it doesn't shift (CLS 0).
- **D13.18 The best-pick score** (replaced 2026-12-04 by D118) (`web/lib/score.ts`, one function for every page). Six parts, each put on 0–1:
  - course GPA *g* (recent, *n* graded students), shrunk toward the subject's student-weighted recent GPA *m*:
    g' = (n·g + 200·m) / (n + 200); part = (g' − 2) / 2. A 23-student 4.0 in a 3.3 subject becomes 3.37.
  - the professor's GPA difference from the course in the same terms *d* (*n* students), shrunk toward 0 (the course
    average): d' = n·d / (n + 150); part = d' + 0.5. A professor with no grade history counts as the course average (0.5)
    rather than being left out, so a brand-new instructor isn't ranked on RMP alone.
  - RMP quality *q*, difficulty and would-take-again, each shrunk toward the UIUC mean over every rated instructor with
    k = 10 ratings: q' = (r·q + 10·mean) / (r + 10); parts = (q' − 1) / 4, (5 − difficulty') / 4, wta' / 100. Three
    ratings of 5.0 become 3.97 with the current mean (3.67).
  - open seats (removed 2026-12-04 with seat tracking, D114.3): share of the professor's (else the course's) lecture
    sections that are open.
  Score = 100 × Σ wᵢ·partᵢ / Σ wᵢ over the parts that have data; a part with no data (no RMP match, no grade data,
  status not published) is left out and named in the breakdown. Default weights: course GPA 2, professor vs course 2,
  quality 2, difficulty 1, would take again 1, open seats 1; each 0–3, set by the student ("Adjust the best pick
  score", saved in the browser). The means come from the data (`meta.score_priors`, D13 export), not constants. A
  course is scored with its best next-term professor; with no professor listed, with the course alone.
- **D13.19 Schedule builder.** Its GPA weight stays as it was: it ranks by the schedule's expected GPA, a number students
  read in the summary, and limited-data instructors are already skipped. Its RMP weight now uses the same shrinkage as
  the score (few ratings pulled toward the UIUC mean), because a professor with two 5.0 ratings beat one with 200 ratings
  of 4.6. All existing schedule tests pass unchanged; a regression test covers that case.
- **D13.20 Gen-ed finder** sorts by the best-pick score by default (`?sort=gpa` and the other sorts still work) and its
  "Best professor" column is the professor the score chose, as on the degree checklist.
- **D13.21 Final exams** (Phase 7). Course Explorer course pages load their final-exam table with htmx from
  `/ajax/finalexam/{year}/{season}/{SUBJ}/{NUM}`; without the `HX-Request: true` header the server redirects. The slow
  availability job reads it right after a course page that lists sections, with the same pacing and backoff as pages,
  and at most once a week per course (`FINALS_DAYS`), so the job's load barely grows. Rows go into the term file
  (`finals`), the `final_exams` table and each exported section (`fx`: date, start, end, type). "Conflict" rows are the
  official make-up slot, not the exam, so they never trigger a warning. The schedule builder warns when two courses'
  main finals overlap on the same day and points to the conflict exam; course pages show each section's final. Spring
  2027 finals aren't published yet, so for now only Fall 2026 has them. Fixtures are real saved responses
  (`fixtures/course-explorer-web/finalexam_2026-fa_*.html`).
- **D13.22 One rule, two copies, one fixture.** The lecture + linked-section bundle rule is implemented in Python (gen-ed
  time filters, `export.bundles`) and TypeScript (the schedule builder, `buildBundles`). Rather than generate one from
  the other, `fixtures/bundle-parity.json` holds shared cases (letter groups, any-with-any, standalone) that both test
  suites check, so a change to one copy fails the other's tests until both agree.

## After v0.2.0 (2026-11-16, owner's review of the live site)

- **D13.23 Gen-ed categories combine with AND.** Picking several gen-ed categories now shows only courses that count
  for every one of them (before: any of them), and an empty list with "No course counts for all of ..." when none does.
- **D13.24 Gen-ed results are a table** with row and column rules (course, every category it counts for with the
  picked ones ticked, score, recent GPA, best professor, RMP, open lectures, add). On a phone the table scrolls
  sideways inside its own box; the page doesn't.
- **D13.25 One typeface.** Montserrat (the geometric headline face) is gone; everything is Source Sans 3, the Illinois
  brand's main face, with heavier weights for headings. One font download instead of two.
- **D13.26 Footer** sits at the bottom of short pages (the body is a full-height column) and uses the header's Illini
  Blue band with the orange rule.
- **D13.27 RMP compound surnames.** CS 173's "Gonzalez, Daniel" is "Daniel Gonzalez Cedre" on RMP; the matcher wanted
  equal surnames, so he had no ratings. An RMP surname of several words now matches when its first word is ours (first
  name and department must still agree); the GPA dataset's 15-letter truncated surnames still match their full form.
- **D13.28 Every undergraduate program.** `pipeline/catalog_import.py` reads the catalog's undergraduate index and each
  program page (and the concentration pages of programs whose requirements live there), 1 request per second, cached
  in `data/raw/catalog`, and writes `data/degrees/<id>.yaml`: 171 programs. It turns only what the tables state into
  rules: required lists ("all"), "or" alternatives, "&" pairs, "Select N of the following", "N hours from". Comment
  rows split a table, so required courses stay required and only the courses after "Select one of the following" are
  a choice. Anything the catalog writes as prose (technical electives, focus areas, concentrations, free electives),
  and any list that follows such prose, becomes a `manual` group showing the catalog's own words and the courses it
  lists, with a checkbox: never a guessed rule. The campus gen-ed table on every page maps to the same gen-ed groups as
  the hand-checked file; the program-and-gen-ed double-counting rule is added only when the page carries that sentence.
  Generated files are marked `generated:` and the page says so; hand-checked files (no `generated:`) are never
  overwritten, and a program a hand-checked file covers is skipped. Course codes outside the loaded terms are logged.
- **D13.29 Degree data size.** Every course with a gen-ed code goes once into `degrees/gened-courses.json` (234 KB);
  each program file keeps only its own listed courses (10–145 KB), and the page fills gen-ed groups' options from the
  shared file. 173 files, 3 MB in all, instead of ~280 KB per program.

## v0.4.0 (2026-11-17, owner's requests)

- **D14.1 Search by CRN.** `pipeline/export.py` writes `crns.json`: every section of the next and current term as
  `{term: {crn: [subject, number, section code, type]}}`, next term first (25,010 sections, 1.1 MB, ~190 KB gzipped).
  It's a separate file because most searches never need it: the search box downloads it only when the query is 3 to 5
  digits (optionally "CRN 31152"). Five digits is an exact match; fewer list the sections that start with them. A hit
  opens the course page at `#crn-31152`, which switches to that section's term, expands the list if it's past the first
  40 rows, scrolls to it and highlights it. In the schedule builder, a CRN adds the course with that section locked (it
  replaces the course's other locks, so the pick is predictable), and "Add this section" buttons do the same.
- **D14.2 Live seat changes without a backend.** Course Explorer sends no cross-origin headers, so a browser can't ask
  it directly, and the site is static. `pipeline/live_seats.py` runs in GitHub Actions (`live-seats.yml`) every 10
  minutes, re-reads the busiest next-term courses for about 6 minutes and force-pushes `live.json` (events from the last
  48 hours plus the latest status of each section in them) and `state.json` (its memory) to a `live-seats` branch that
  always has exactly one commit, so the repo doesn't grow. The page polls `live.json` from raw.githubusercontent.com,
  which allows cross-origin reads and caches for 5 minutes, every 2 minutes while the tab is visible. A change is on
  the page about 5 to 15 minutes after it happens, instead of up to a day. No cache-busting query: every poll would then
  reach GitHub's origin.
- **D14.3 Which courses, and how politely.** "Busy" comes from the daily crawl's term file: recent seat changes (×3),
  closed sections (×2, up to 10), a bonus for any closed section, and size (sections / 4, up to 5). Courses with every
  section open and nothing changing are skipped. Of the top 400, the 60 busiest are re-read every run and the rest
  rotate, least recently re-read first; a run gets through about 240, so those come round every 15 to 20 minutes. One
  request at a time, 1.5 s apart, the project's User-Agent, and the run stops after 5 pushbacks in a row (HTTP 202, 429,
  503). It runs every 30 minutes instead of 10 between 04:00 and 09:00 UTC, while `availability.yml` reads every
  course, so the two jobs together stay under about 2 requests a second.
- **D14.4 One list from two sources.** The daily crawl and the live job can find the same change hours apart. The page
  merges both, walking oldest to newest and dropping an event that only repeats the status already known for that
  section, so the earlier detection wins and open → closed → open stays three events. Each row says when the change was
  found and the section's latest known status ("Still open (4 min ago)", "Now closed"). If `live.json` is missing or
  older than 45 minutes, the page says "Daily" and explains, rather than calling stale data live. "New" marks and the
  optional browser notification only cover changes that arrive while the page is open (no push backend; [#16](https://github.com/illini-scheduler/illini-scheduler/issues/16)).
- **D14.5 Gen-ed finder keeps to picking courses.** The time filters (no 8am, no Friday, online only) are gone: times
  and days belong to the schedule builder, which applies them to whole weeks. "Only courses with an open section" is on
  by default (`?nx=0` turns it off); old links with `e`, `nf` or `on` still open, without those filters. The pipeline
  still exports each course's section start times and days (`opts`) and the bundle rule keeps its parity test (D13.22).
- **D14.6 Gen-ed names that fit.** Long names ("Humanities: Lit & Arts") wrapped and stacked in the "Counts for"
  column. Category chips in the filters and the table now use short names under their group headings ("Lit & Arts"
  under "Humanities & the Arts"), one chip per category on its own line, with the full name in the tooltip and for
  screen readers.
- **D14.7 Navigation.** Five pages, two words each, in the order students use them: Course search, Gen-ed finder,
  Degree checklist, Just opened, Schedule builder (with the cart count). Hairline dividers between items, an icon per
  page, and the current page marked with a light fill, bold text and an orange bar that joins the header's orange rule
  (orange stays brand chrome, D13 colour rules). Below 1024px a Menu button opens the same list, one item per row.
  The footer lists the pages too.
- **D14.8 Logo.** The old favicon was a generic calendar glyph. The new mark is the "ili" of Illini drawn as three
  timetable columns: white day strokes, orange squares for the dots of the i's (classes dropped into a week). Flat
  Illini Blue, white and Illinois Orange; deliberately not the Block I, which is the University's trademark. The header
  shows the mark with "**Illini** Scheduler".
- **D14.9 Home page.** Search first (now with CRNs), then four numbers from the build (course pages, courses offered
  next term, gen-eds, professors teaching), the live "Just opened" panel (one row per course so a big course doesn't
  fill it, CRN to copy), the four other pages with the question each answers, where you left off (your saved courses),
  and a three-step "How it works". Ruled rows and one panel, no wall of cards (DESIGN Part 2).
- **D14.10 Schedule builder: must-haves and priorities.** The left column is three blocks: Your courses, Must-haves
  (never broken) and What matters to you (ranking). Must-haves gained a latest end time, any set of days off (replaces
  "No Friday"), a lunch break (45 free minutes between 11am and 2pm on every day with class) and "Open sections only"
  (sections you lock are kept). Priorities gained "Sections open right now" (default Low) and "Avoid classes after"
  (default Off), and both time-based ones take the time the student picks (8am to noon, 3pm to 9pm). Each slider shows
  Off / Low / Medium / High, and five presets set them in one click (Balanced, Best grades, Sleep in, Fewer days on
  campus, Can register now). The branch-and-bound bound stays optimistic for the new terms (late days and open sections
  use the same per-course best case as GPA); the lunch rule is checked on complete schedules only. On a phone the two
  rule blocks start folded with a one-line summary.
- **D14.11 Schedule builder: results.** After the first "Generate schedules", results follow every change (250 ms
  after the last one), since a full run takes well under a second. Each schedule shows six numbers (expected GPA,
  credits, days off, day span, gaps a week, open sections), seat status per section, the days off shaded in the
  calendar, and a table comparing the top schedules with the sections each one changes from the top pick (otherwise
  near-identical rows looked the same).
- **D14.12 Old links keep working.** Builder links from before v0.4.0 used `nf=1` and 6-digit weights; `nf=1` now means
  Friday off and a 6-digit weight string keeps the two new weights at their defaults. New parameters (`l`, `do`, `lu`,
  `oo`, `se`, `sl`) are written only when they differ from the defaults.

## v0.5.0 (2026-11-17, owner's requests)

- **D15.1 Searching for a program.** A select of 171 programs meant scrolling. The picker is now a combobox: type and
  the list filters; open it without typing and every program is there, grouped by college, the current one in the
  middle. A query matches when every word of it matches. Matches score, from highest: an acronym of the name or of
  one part of a joint name ("mcb", "me", "ds" in "Finance + Data Science"), the start of the name, the start of any
  other word, another ending of a long word ("accounting" finds Accountancy), and lastly the college ("gies", "las",
  "engineering" also lists Grainger programs). Ties go to the shorter name, so the plain major comes before its
  "+ X" programs. A short list of nicknames covers what students type and the catalog never says ("cs" means computer
  science, so it finds Statistics & Computer Science and not Crop Sciences; "polisci", "ischool").
  Everything runs on the 171-row index already in the page, so there's nothing extra to download.
- **D15.2 One version, changed only by the tool.** The version lives in `web/package.json`, its lock file and
  `pyproject.toml`; they were bumped by hand and could drift. `tools/release.py` (`make release V=...`) changes all of
  them and the changelog together, and CI fails when they disagree. pyproject keeps PEP 440 spelling (0.6.0b1) for
  pre-releases.
- **D15.3 Keep a Changelog.** CHANGELOG.md, written for people using the site, is the one record of what each version
  brought. The release notes, the docs index and the site footer point to it rather than keeping their own lists. Older
  versions were filled in from the tag messages.
- **D15.4 Tags are made on `main`, by a workflow.** Until v0.4.0 a tag was pushed from the feature branch before the
  pull request was merged, so a tag could point at something that never shipped. Now the version is bumped in the pull
  request and `release.yml` tags the commit that reached `main` and publishes the GitHub release, including the
  releases missing for v0.2.0-beta.1 to v0.4.0. It only does what's missing, so re-running it is safe.
- **D15.5 Branch names and cleanup.** `type/short-name` with seven types (CONTRIBUTING.md), checked in CI so the branch
  list stays readable. Merged branches are deleted by a workflow, because the setting that does it needs admin rights.
  A branch is only deleted if its tip is still the merged commit, so later work on it is never lost.
- **D15.6 Protection as files.** Branch and tag protection need an admin, so `.github/rulesets/` holds them as JSON for
  the owner to import. `main` changes only through pull requests with `test` and `versions` passing; `v*` tags can only
  be made by the release workflow. Both let GitHub Actions through, because the nightly data jobs commit to `main`.
- **D15.7 Merge commits.** Pull requests are merged with merge commits, as #1 to #5 were, so each branch's commits stay
  visible and a release tag sits on a commit that was actually deployed.

## v0.6.0 (2026-11-17, AP credit from CITL)

- **D16.1 Copied by hand, three years.** CITL's 2026-2027 table only appears in a page that needs filters clicked,
  and the older pages have slips (docs/AP-CREDIT.md lists each correction). About 40 exams change once a year, so
  `data/ap-credit/<year>.yaml` is typed from the page with its URL and read date, the way degree files are (D13.10).
  2024-2025, 2025-2026 and 2026-2027 are included: students follow the table for the year they first enrolled, and those
  three cover today's juniors to freshmen.
- **D16.2 Corrections are visible.** Where the page contradicts itself (a course credited without its hours, hours for
  a course not credited, a course that doesn't exist), the file takes the reading the rest of the page or the
  neighbouring year supports and says so in `fix`, quoting the page. The checklist shows that note under the exam.
  Placement messages are otherwise word for word.
- **D16.3 Scores in the link, not courses.** `a=CALCBC-3-4`, `y=2025`, `d=MATH220`. Working the courses out each
  time keeps links short, shows where each course came from, corrects old links when a table is fixed, and holds
  elective credit (`MATH 1--`), which the `m=` format can't. Exam ids stay the same across years, so switching the year
  keeps the scores.
- **D16.4 Subscores only when they matter.** The subscore box appears only when the chosen score has rows that depend
  on one. For Calculus BC a missing subscore counts as "no subscore" (the table has a row for that); Music Theory has
  no such row, so a link without one shows the exam with no credit until it's re-added with the aural subscore.
- **D16.5 Grainger rows from the program.** Calculus AB and BC have separate rows for the Grainger College of
  Engineering. The college of the chosen program decides; without a program the other rows apply and the panel says
  Grainger differs.
- **D16.6 Counting.** AP courses count as completed credit at CITL's hours (AP French gives FR 205 at 2 hours, the
  catalog says 3). One course from two exams (RHET 105 from both English exams) counts once; elective credit in one
  subject from two exams adds up, since each exam posts its own. Elective credit fills a subject range only when the
  range takes every number at that level (`RHET 100-199` takes `RHET 1--`; `RHET 150-199` doesn't), and otherwise
  only the hours line. The student's own entry for a course wins over AP credit for it.
- **D16.7 No gen-ed column.** A credited course keeps the gen-eds the course has in the site's data rather than CITL's
  column, which sometimes disagrees with the course (2026-2027 lists CS 101 as QR I; the course is QR II).
- **D16.8 Declining credit.** Each credited course has a checkbox. CITL and Grainger note it's sometimes better to take
  the course; unticking keeps the score but drops that course from the checklist, and the link keeps the choice.
- **D16.9 MATH 234 vs 220/221.** No special rule: a program that lists MATH 234 counts it, one that needs MATH 220 or
  221 doesn't, and CITL's message ("If your program requires MATH 220 or MATH 221, you will not receive credit towards
  graduation for MATH 234") is shown with the score.
- **D16.10 Hours so far.** The checklist header now adds up the hours in My courses (AP credit at CITL's hours,
  variable-credit courses at their minimum, courses with unknown hours listed), next to the program's minimum. Without
  it elective credit would count toward nothing visible.
- **D16.11 Loaded on demand.** The three tables are 57 KB of JSON, fetched by the degree page rather than built into
  it. While a list with AP scores waits for the file, the checklist shows "Loading requirements…" instead of a
  checklist that changes a moment later.

## v0.7.0 (2026-11-17, issues #9 and #24)

- **D17.1 Rating link.** RMP has no posting API, so the site links to RMP's own form,
  `ratemyprofessors.com/add/professor-rating/<id>`, using the numeric id the pipeline already stores (all 4,475 matched
  professor entries in the 2026-11-17 build have one). An id in any other shape falls back to the profile page. New
  ratings reach the site through the nightly RMP job. Same tab, like every other external link on the site.
- **D17.2 Where it shows.** In the open professor panel next to the profile link, and in the row itself only for
  professors on RMP with no ratings yet (606 entries), where the row has room because it has no numbers to show.
- **D17.3 My courses.** My courses keeps no term or professor (D13.14), so "after the term ends" can't be known.
  Completed courses link to their course page's professor list (`#professors`) with one line inviting a rating; AP
  and in-progress courses don't.
- **D17.4 AP year notes.** Each year file's top-level `notes` (AP-CREDIT.md, until now shown nowhere) are listed word
  for word under the expected AP credit for the chosen year. The footer no longer paraphrases the elective-credit note.

## RMP coverage and matching (2026-11-17, issues #8, #11, #13)

- **D18.1 Who is looked up.** Everyone a course page shows, not only next term's teachers: next term's (most primary
  sections first), then this term's, then past instructors (latest term taught, then students graded). Kim Whittlesey
  taught MATH 221 in Fall 2026 but not Spring 2027, so she was never looked up and MATH 221 said "No RMP match" over
  her 104 ratings (#8). Course pages show RMP for past instructors too; before, only current and next-term teachers
  got it.
- **D18.2 Cache.** (Since D120: once a semester, kept 240 days.) An answer is asked again after 7 days when the run's 20-minute budget reaches it, and used for up to
  90 days. Before, an answer older than 7 days that the budget didn't reach was dropped, so coverage stopped growing
  once the lookups needed more than one night. If RMP stops answering mid-run, older answers are used for the rest of
  the run; the status is "unavailable" only when nothing at all could be read.
- **D18.3 Matching.** The department check passes if it fits any subject the professor teaches (it used the
  alphabetically first). A nickname from a fixed list ("Bob" for Robert), a middle name RMP lists first ("Robert Lee
  Deville" for Lee DeVille) or a one-letter spelling difference (Elisabeth/Elizabeth, RMP's "Micheal") counts only
  with stronger evidence: a review for one of their subjects, or a department from the subject list. When the name
  fits several people, a review for one of the professor's own courses decides; without one an initial alone is still
  not guessed. A surname that fills RMP's 20 results ("Lee") is searched again with the first name. On the cached
  answers, the 37 new matches with a loose name fit were checked by hand and are all the same person; the 2 matches
  that changed both moved from an empty duplicate profile to the one with reviews.
- **D18.4 A profile only shows on subjects it fits (#13).** Course Explorer prints "Anderson, J" for James Anderson
  (Education, EPOL 552) and for a different J. Anderson who teaches MATH 221 and 231; both got one key, so MATH 221
  showed his AFRO 310 and EPS 310 reviews. Export now shows a profile on a course page only when its department is
  plausible for that subject or one of its reviews is for a course in it (`rmp.fits_subject`).
- **D18.5 Reviews (#11).** The client keeps all 20 ratings a search returns (each still cut to 200 characters); a course
  page gets 6 per professor, that course's first. Older ratings for a course aren't fetched: that would take a request
  per professor and course.
- **D18.6 Measured.** Re-running this step on the 2026-11-16 database with cached answers only (no new requests): 1,867
  instructors matched instead of 1,263, no match lost; professor entries on course pages with RMP 4,475 → 7,834 of
  25,775 (17% → 30%), entries with a review written for that course 739 → 2,169. The rest come as the nightly runs
  reach names never searched before (about 4,600 surnames at roughly 1,000 a night).

## Course reviews go to RMP (2026-11-17)

- **D19.1 No GitHub route for reviews.** "Suggest a note" opened a GitHub issue, which most students can't or won't do.
  The course page now asks students who took the course to rate their professor on Rate My Professors and pick the
  course there; those reviews come back through the nightly RMP job (D18). The issue form and intake planned in #31
  were dropped. `data/notes/` stays for notes a maintainer adds with a source.

## Gen-ed finder reads the builder's times (2026-11-17, issue #30)

- **D20.1 One set of times.** The gen-ed finder doesn't get its own time filters back (D14.5). It reads the schedule
  builder's saved must-haves (start time, end time, days off) from browser storage and marks each course "Fits your
  times", "Outside your times", "Only special sections" or "No open section". "Only courses that fit them" (`fit=1`)
  hides the rest. The times are always the viewer's own, so a shared `fit=1` link filters by the reader's times, and
  does nothing for a reader who hasn't set any. A builder open in another tab updates the finder as the times change.
- **D20.2 Same answer as the builder.** "Fits" means the builder would keep at least one way to take the course under
  those must-haves, so a student who adds it finds a schedule. `opts` in `geneds.json` is now
  `[earliest start, latest end, day mask, flags]` for each distinct bundle, counting timed meetings only (as `hardOk`
  does). The flags say whether a section was Closed (for "Open sections only") and whether the builder makes the
  bundle by default or only with special sections allowed. Blocked times and the lunch break aren't checked: they need
  every meeting, and lunch depends on the other courses.
- **D20.3 The Python bundle rule caught up.** `export.bundles` now drops bundles whose meetings clash with each other
  (first- and second-half sections never clash) and can leave special sections out, as `buildBundles` does.
  `fixtures/bundle-parity.json` has a case for each, so the parity test (D13.22) covers them.
- **D20.4 Hand-off.** Courses still go to the builder one by one with "Add". Once any are in the schedule, a "Plan
  them in the schedule builder" link above the results opens the builder, which already has the courses and the
  must-haves. Sending the whole filtered list wouldn't work, because the builder schedules every course in its list
  together.

## Sections to watch (2026-11-17, issue #27)

- **D21.1 Waitlist mode is the default.** The builder already plans with closed sections unless "Open sections only" is
  on, and "Sections open right now" under What matters to you already ranks schedules by how many of their sections
  are open. No separate mode was added. What was missing is the list: under the shown schedule, "Sections to watch"
  names each section in it that was Closed at the last check, with its CRN and a link to its row on the course page.
- **D21.2 No waitlist numbers.** The site knows only open or closed (LIMITATIONS "Open or closed only"), so the list
  says that and links to Self-Service. It links to Just opened with `?mine=1`, which picks "My schedule" in its
  Show control (#242). Watching a section so the live job checks it more often is #15.

## Renumbered courses (2026-11-18, issue #29)

- **D23.1 A file of links, each with a source.** `data/renumbered.csv`: old code, new code, the first term the data has
  under the new number, and a quote from Course Explorer or the catalog (or CITL's AP tables, which changed codes for
  the same exam and score). `python -m pipeline.renumbered --suggest` lists candidates from Course Explorer text
  ("formerly", "Credit is not given for both", old and new as alternatives in a prerequisite); none is added
  automatically. Kept: an explicit "formerly", or one of the other statements with the same title and the new number
  starting right after the old one (at most one regular term between). Left out: title changes (except SPAN 141 →
  SPAN 203, named in #29), many-to-one merges (the SPED 44x courses, SOC 500/501), topics courses, longer gaps, and
  pairs taught at the same time (ECON 528 / FIN 574 was a cross-listing, not a renumbering). A new code can have one old
  code, and a link can't chain. 33 links.
- **D23.2 One rename, early.** The GPA rows of the old code before the change are rewritten to the new code before
  anything aggregates (`renumbered.apply_gpa` in `run.py`), and the offerings stage maps section and catalog rows the
  same way. So whole-course GPA, GPA by term, each professor's GPA in the course, instructor matching, the offering
  pattern and the change timeline all see one course. The old code's rows from the change on stay under the old code,
  since a number can be reused. No term is counted twice: a pytest splits real fixture data at a renumbering and checks
  that merging gives the original terms and students exactly. On the 2026-11-16 data, SOCW 296 shows SOCW 300's 22 GPA
  terms, and SPAN 210's offering pattern is "Every fall and spring" instead of looking new.
- **D23.3 What the page shows.** Under the course code: "Formerly SPAN 200 (until Spring 2026)", with the source in the
  (i). Rows from before the change are marked "as SPAN 200" in Grades over time, and What changed says "Renumbered:
  SPAN 200 is now SPAN 210" in the first term under the new number (it's also the term's biggest change). When the
  two compared catalog entries straddle a renumbering, codes renumbered in between are compared in the new numbers, so
  a prerequisite that only changed number isn't reported. The old URL redirects from the 404 page using
  `renumbered.json` (an old number that still has its own page keeps it), and searching the old number finds the new
  course, labelled "Formerly SPAN 200".
- **D23.4 Not done.** My courses and the degree checklist don't translate old numbers, so SPAN 200 in My courses
  doesn't count for a requirement that lists SPAN 210. CITL's AP tables already use each year's numbers.

## Watching sections (2026-11-18, issue #15)

- **D22.1 Two halves, no backend.** #15 offered (a) a watch list people add to by pull request, (b) a small endpoint,
  or (c) watching in the browser only. This does (c) for students and the job's half of (a) for maintainers; (b)
  waits for the push backend (#16). D19.1 dropped GitHub routes for students, so the site doesn't send students to
  open issues or pull requests to have a course watched.
- **D22.2 In the browser.** "Watch" on each section row of a course page (current and next term) and in the schedule
  builder's Sections to watch. The list (`web/lib/watch.ts`) is kept like the cart and My courses: localStorage, and
  a share link `/opened/?w=2027-sp.CS124.AL1.31152,...`. Each entry stores term, course, section code and CRN, so Just
  opened can show it without downloading the 1.1 MB CRN index. Up to 40 sections, which keeps a link around 1 KB. A
  shared link adds to the reader's list only when they press "Watch them too" (as D9.2: a link never replaces a list).
- **D22.3 On Just opened.** "Sections you watch" lists each watched section with its latest status and when it was
  checked: the newer of the course page's daily status and the seat feed, moved forward to the time the live job last
  re-read the course when it logged no change there. `live.json` now carries `read` (when each course was last
  re-read in the 48-hour window, about 16 KB for 400 courses, on a 175 KB file) and `watched` for that. "Only
  sections I watch" (`?watch=1`) filters the changes, so "Notify me" can cover only those, and watched rows in the
  list say "Watching". The live-status line said "N courses watched" for the courses re-read; it now says "re-checked"
  so "watch" means one thing.
- **D22.4 In the job.** `data/watch.txt` lists courses or CRNs (a CRN stands for its course, since one page read has
  every section), optionally with a term. They're re-read first on every run, busy or not, up to 30 per term
  (`MAX_WATCHED`); the log names entries left out or not offered. They come on top of the 60 busiest, so a full list
  stretches the rotation of the other 340 from about 20 to about 30 minutes (three runs of ~240), which the tests
  check. For Spring 2027, 1,144 courses qualify as busy and the job considers 400, so the list is for quiet courses
  that matter, not a way to cover the long tail.

## New-term check (2026-11-18, issue #33)

- **D24.1 Published, not listed.** `pipeline/term_watch.py` reads Course Explorer's schedule index for the two newest
  calendar years, then the page of each term after `NEXT_TERM`. The index lists terms long before they exist: on
  2026-11-18 it already had Summer and Fall 2027, whose pages were 404, while Spring 2027's page listed 188 subjects.
  So a term counts only when its page lists at least one subject. At most five requests a week, with the project's
  User-Agent and patient retries on HTTP 202.
- **D24.2 An issue, not an automatic bump.** `term-watch.yml` runs on Mondays and opens one issue per new term
  ("Course Explorer lists a new term: Fall 2027") with the rollover checklist: `fetch.py` terms, the Registrar's dates
  in `web/lib/terms.ts`, the GPA dataset, the AP table, the catalog year, `data/watch.txt` and `data/renumbered.csv`,
  and a release. The rollover touches data checked by hand, so a person does it. An open issue with the same title
  stops a duplicate; a summer term gets its own issue saying there's nothing to roll over yet (#35), and the fall term
  after it still gets one.
- **D24.3 Not done here.** The Fall 2027 bump itself waits for March 2027, so #33 stays open. Repo size: `.git` is
  well under the ~200 MB the issue set as the point to move `data/availability/*.json` to a separate branch.

## Best professor in the schedule builder (2026-11-18, issue #49)

- **D25.1 The same score as the course page.** Each lecture option gets its professor's best-pick score for the chosen
  term (`rankProfs` in `web/lib/rank.ts`: course GPA, the professor's GPA difference, RMP and open seats, small samples
  shrunk, with the student's own score weights). The builder's "Best pick" is therefore always the professor the course
  page ranks first. A lecture with two scored professors takes the higher score; one with none counts as average (0.5),
  not as zero, so an unrated new lecturer isn't pushed to the bottom.
- **D25.2 A priority, not a rule.** "Best professor" sits with the other priorities (default Medium, 2). It is the
  average score of the schedule's scored lectures, on the same 0-1 scale as the rest. It overlaps Higher expected GPA
  and Better-rated professors on purpose: those stay for students who care about one part only. A "Best professors"
  starting point sets it to High.
- **D25.3 Same-time sections.** Sections with identical times and campus area are merged into one choice; the one
  shown is now the one with the best professor too (when the priority is on), and the others stay listed as
  same-time alternatives.
- **D25.4 Search bound.** The branch-and-bound needs an optimistic estimate for a partial schedule. An average is never
  above the larger of the average so far and the best score still available, so that is the bound; a unit test
  compares the top schedule with an exhaustive search on 300 random carts.
- **D25.5 Links.** Weights are written as digits; Best professor is the ninth. Links with 8 digits (before this) keep
  its default.

## Choice lists in imported degree data (2026-11-18)

- **D26.1 The bug.** `catalog_import.py` meant to keep a list under a heading like "Urbanism (select one)" or "Course
  List" from becoming "take all of these" (D13.28), but its word-boundary pattern held two backspace characters where
  `\b` was meant, so it never matched. 23 such lists in 12 programs were imported as required: Political Science's
  five concentration course lists (16 to 28 courses each), Speech and Hearing Science's three "(Select one)"
  requirements, the Fine & Applied Arts online options, Instrumental Music's per-option lists, Materials Science's
  per-area lists and others. They are now `manual` groups with the catalog's heading as the note.
- **D26.2 Not every "elective" heading.** Simply fixing the pattern would also have demoted 15 correct lists:
  "… Major Core Requirements and Electives" heads the required core in five business programs and Integrative
  Biology; "Introductory Economics Elective" holds one item (ECON 102 or ECON 103) that is exactly one requirement;
  and a heading also named the next table below it (NPRE + Data Science's required CHEM/MATH table sat under
  "Introductory Economics Elective"). So choice words (select, choose, pick, option, list, focus, area) always count,
  even for the further tables under one heading ("Instrumental Music Options" has one table per option); "elective"
  counts only on the list's own heading (an area row, or the page heading right above that table), without core or
  required wording, and with more than one item. Every group keeps its id, so ticked groups in saved links still match.
- **D26.3 Regenerated files.** The 12 programs were re-parsed from the cached pages (`--offline`); `read_on` keeps the
  date the pages were read. `computer-science-bioengineering-bs.yaml` also picked up an earlier parser fix ("Select 15
  hours of technical elective credit" is now an hours rule). Files whose only change was the date were left alone. A
  test now fails if any source file contains a control character.


## IB credit in the degree checklist (2026-11-18, issue #25)

- **D27.1 Source and years.** CITL's cutoff score tool (the source of the 2026-2027 AP table) also holds the IB rows,
  with a Level column (HL or SL) and one row per score band. Only **2026-2027** is copied: the tool's 2025-2026 IB rows
  have no level column, so a subject's Higher and Standard Level rows can't be told apart, and the older IB page is
  prose with several scores and courses per line. `data/ib-credit/2026-2027.yaml` was converted from the tool's data
  with a one-off script and then checked row by row against it; the six rows corrected are listed in AP-CREDIT.md.
- **D27.2 Same file format, two differences.** IB scores run 1 to 7, and every row names its level. IB rows have no
  subscore, college or other-exam conditions, and the validator refuses them. The overlap check runs per level, so an
  HL row and an SL row for the same score are fine. Exam ids are ours and stable (`ECON`, `MATHAA`, `SPANB`), because
  links store them. Subject names are ours too: the tool writes them in capitals with typos ("CHINESE B - MADARIN").
  Mandarin ab initio, which the tool files under Chinese B with the level "SL ab initio", is its own exam.
- **D27.3 No diploma rule.** CITL gives credit per exam; its pages say Illinois "recognizes the value of the IB Diploma
  Programme" but list no credit for the diploma itself, so there's nothing to model.
- **D27.4 One starting year for both.** The checklist's "Starting term at Illinois" picks the AP and the IB table. A
  starting year with no IB table copied keeps the student's IB scores (so they can be removed) and says so, with a link
  to CITL. IB and AP credit merge: the same course from both counts once, elective credit adds up. Links carry
  `i=ECON-HL-6`.
- **D27.5 Watched like AP.** `citl_watch` compares the tool's IB rows with `data/ib-credit/citl/2026-2027.txt` every
  Monday. A year in the tool older than the newest file isn't reported as new, because 2025-2026 is left out on
  purpose; a newer one (2027-2028) is.
- **D27.6 Transfer and dual credit: not tabulated.** Illinois publishes its transfer course equivalencies through
  Transferology (the Registrar's "Transfer Credits to Illinois" page), which needs an account to search and has no
  public table to copy, and the equivalencies run to hundreds of colleges. So the site doesn't work them out: the
  checklist links to Transferology and the student adds the Illinois course as "AP, IB or transfer credit", as before.

## Summer courses (2026-11-18, issue #35)

- **D28.1 Which summer.** The newest summer term loaded (`HISTORY_TERMS`). Course Explorer publishes a summer around
  March, so until then that is last summer's, and the page says so; each class shows how many of the last three
  summers it ran in, since most run every year. Once the next summer is loaded and is still ahead of the current term,
  the page presents it as the coming schedule. The term-watch issue for a new summer now asks for that one line.
- **D28.2 Classes only.** A course is listed when a primary section meets as a class: not only independent study,
  internships, research, study abroad, travel or packaged sections. Secondary sections (discussions, labs) aren't
  counted. Summer 2026: 656 classes, 416 of them undergraduate, 447 online only.
- **D28.3 Sessions.** Course Explorer's summer part-of-term codes, read from one Summer 2026 section page each
  (2026-11-18): S1 is Session I (May 18 to Jun 12), S2 Session II (Jun 15 to Aug 6), S2A and S2B its halves, S18 the
  first 8 weeks, A and B the first and second 6 weeks, and 1, SF and LF the full 12 weeks. Labels give lengths and
  rough starts ("from mid-May"), not dates, because the dates move each year.
- **D28.4 Not in the schedule builder, no winter.** The builder plans the next fall or spring term with live seats and
  the Registrar's dates; a summer term would need all of that. The page links to the course page when the course runs
  in the current or next term, and to Course Explorer otherwise. Winter session has no open data source (the issue's
  own comment), so it isn't listed.
- **D28.5 Six pages in the header.** The sixth link didn't fit a 1024px header, so between 1024 and 1279px the header
  links show without icons and with less padding.

## Instructor name matching (2026-11-18, issue #12)

- **D29.1 Measured first.** `python -m pipeline.names --report [--subjects CS,MATH,STAT]` prints, per subject, how
  many of next term's lecture (primary section) names link to a GPA-dataset identity, and lists the unlinked ones with
  the reason. On the 2026-11-16 build: CS 83.1% to **85.6%** (137 of 160), MATH 85.7% to **91.4%** (64 of 70), STAT
  78.9% to **86.8%** (33 of 38); all subjects 67.8% to 69.3%. No previously linked name changed person.
- **D29.2 Every course, not the first.** A name was matched once per subject using whichever course came first, so
  "Wang, S" in STAT failed on STAT 578 (taught by neither STAT Wang S before) although Shulei Wang is the only one who
  taught STAT 428. Each course is now tried, and the name links when the courses that resolve agree.
- **D29.3 Cross-listed twins.** The catalog's "Same as STAT 410." links MATH 464 to STAT 410, and the GPA dataset
  often records a cross-listed course under one subject only. When the name has no candidate in its subject, or
  several, the one candidate who taught the course or a twin most recently wins ("cross-listed"): MATH 463 = STAT
  400 (Hyoeun Lee), MATH 357 = CS 357 (Mariana Silva), STAT 551 = MATH 561 (Soobin Cho).
- **D29.4 Sections that meet together.** Course Explorer lists one class under several courses: CS 498 "Applied
  Large Language Models" meets with NPRE 498, on the same days, at the same time, in the same room, under the same
  name. An unlinked name there takes the identity it has in the others when that is one person ("meets-with").
  Sections with no time or no room don't count.
- **D29.5 One name, two people.** When a name's courses resolve to different people, it is two people in that
  subject: "Li, H" in HIST is Haiyi Li in HIST 120 and Hanping Li in HIST 100; "Sethi, S" in BADM and "Li, Y" in SE
  likewise. Before, the first course's person was shown on every course. `instructor_aliases` now has a `number`
  (blank = every course under that name in the subject), and the export and exam notes look a course up first.
- **D29.6 Course-only evidence stays on its course.** A cross-listed or meets-with match says who teaches that one
  course: GWS 240 is CLCV 240, which Craig Williams teaches, but that says nothing about the "Williams, C" who
  teaches GWS 202. Only in-subject evidence (one candidate, the course's most recent teacher, an override, a unique
  name across the dataset) spreads to a name's other courses.
- **D29.7 Who taught where, before renumbering.** The renumbering of #29 moved Kyu Jung Kim's NPRE 470 grades to ES
  470, so the matcher no longer knew him as an NPRE instructor. It now indexes GPA rows under both numbers.
- **D29.8 No overrides added.** Course Explorer gives initials only (`firstName="C"` in its XML), and of the lecture
  names still unlinked most have no grade history anywhere (new instructors, seminars, special topics), which no
  override can fix. The rest have no primary source that settles them: "Wang, Y" in MATH 220 could be Yi or Ying Wang,
  both of whom taught MATH, and the department's pages don't say. `data/name_overrides.csv` gained a `source` column,
  and the loader refuses a row without one.

## Hand-checking the largest majors (2026-11-18, issue #17)

- **D30.1 Checked by hand.** Computer Science, Psychology, Economics, Mechanical Engineering, Finance and Accountancy
  were compared line by line with their 2026-2027 catalog pages. Each file says so in its header, with the URL and the
  date, and has no `generated` key, so the importer leaves it alone. Where the catalog is precise, prose became rules:
  CS technical electives are 18 hours of CS 397 and 400-level courses (not CS 400-403 or 491, not the core; CS 397 and
  CS 499 capped at 6 each, since the schema can't cap them together), the team-project course is one of a list and may
  also count as a technical elective (a `within` rule quoting the catalog), and the science elective is one natural
  science gen-ed in addition to those used for the gen-ed (`not_with: [nat]`), without ASTR 100, PHYS 101/102 and
  CHEM 101. Economics: 11 hours of 300-/400-level ECON beyond the core, without ECON 398/399. Mechanical Engineering:
  6 hours of 400-level ME/TAM except ME 470. Finance: 12 hours of 400-level FIN except FIN 494/495, with FIN 490 capped
  at 3, plus one more FIN course at the 200 level or above. Rules the catalog states in words stay tick boxes.
- **D30.2 Focus areas are one requirement.** The CS focus areas ("at least three ... from a single focus area") were
  eight tick boxes, so the checklist could never be complete. They are one requirement now, with each area's courses
  in its notes.
- **D30.3 Importer fixes, found while checking.** Each has a test on a saved catalog page (`fixtures/catalog/`):
  - A comment that only advises ("Highly recommended, optional 1 credit hour course, CS 100") is a note. It used to
    turn the required list around it (CS 210 or CS 211) into a tick box.
  - A rule right above a named list that points at it ("... chosen from the list below", then "Team Project Course
    List:") is that list's rule, not an extra empty tick box.
  - "(choose one)", "(choose 2)" in a heading is a counted choice, and spans the sub-lists under it ("Psychological
    Science Breadth, Group 1 (choose one):" over two lists). "One course chosen from" and "chosen from one of the
    following" pick one. "... chosen from the departmentally approved list below" with hours in its row is an hours
    rule.
  - A heading with hours and no list ("Additional Advanced (300- or 400-level) PSYC or BCOG Courses", 6 hours) is kept
    as a tick box; it was dropped. One course under a colon heading is required, not a choice.
  - A rule heading names its own group instead of inheriting the heading above ("MechSE electives ..." was filed under
    "Statistics elective").
- **D30.4 Tried and dropped.** Two broader rules made things worse and were reverted. Treating a short "Heading:"
  comment as a heading made choice lists required ("Theory:", "Methods:" in African American Studies). Letting only
  rules that say "below" or "following" govern later lists made "At least one Theory and one Methods course beyond the
  core" stop applying. Across all programs, a list newly marked required was reviewed by name; only CS's orientation
  and one Materials Science list (whose labs are "recommended, optional") changed, both correctly.
- **D30.5 Concentrations are programs.** 37 programs have concentration pages; 120 of those pages have requirements of
  their own (Psychology's ten hold its 28-29 concentration hours, which the main page only names). Each is imported as
  a program ("Psychology: Cognitive Neuroscience, BSLAS"), and the main page is kept so saved links still open. Pages
  with a requirements tab but no course tables (three Interdisciplinary Health Sciences concentrations, Music
  Composition) are skipped.
- **D30.6 Unknown course codes.** The live data lists 258 distinct codes (433 uses in 128 programs) that aren't in the
  loaded terms. Checked against the 2026-2027 course catalog: 216 are real courses that just aren't offered in those
  terms (often graduate or irregular), and 42 aren't in the catalog at all (retired or renumbered, still listed on
  program pages; GEOG is now GGIS). None is an importer typo: codes come from the catalog's own course links. The
  count therefore stays about the same; they're shown greyed out.


## r/UIUC signal, built but not switched on (2026-11-18, issue #14)

- **D31.1 Blocked on Reddit, not on code.** Reddit's Data API now issues OAuth tokens only to apps it approves under
  the Responsible Builder Policy (late 2025), and its Data API Terms limit use to the approved use case. Only the
  repository owner can apply. So `pipeline/reddit.py` and a weekly workflow are built and tested offline, and the
  workflow does nothing until the secrets exist (docs/REDDIT.md has the application text). No other source:
  unauthenticated requests and third-party copies of Reddit aren't allowed by those terms.
- **D31.2 Narrow attribution.** A course needs a code, a one-course nickname from the site's own `ALIASES`
  (web/lib/search.ts, read by the pipeline so the two never disagree), or a bare number in a one-subject thread. A
  professor needs that course: only its teachers' surnames are looked for, short surnames only when capitalized, and
  a shared surname matches nobody. Missing a comment costs less than pinning it on the wrong professor.
- **D31.3 No quote, no number.** Claude Haiku 5.5 through Message Batches (half price, no rush) with a JSON schema;
  every field needs a quote found word for word in the comment, or it's dropped (D5.1). The comment is passed as
  data, and the system prompt says to ignore instructions in it.
- **D31.4 Counting.** One comment per author per course per thread; a 2-year half-life and a small upvote weight;
  shrinkage toward the course mean with k = 5 comments (the RMP prior, D13.18, uses 10 ratings; Reddit comments are
  fewer and longer); a rating from 3 comments up.
- **D31.5 No usernames, deletions honoured.** Authors become a salted hash before anything is written (needed only to
  count one author once); every run asks Reddit which cached items were deleted or removed and drops them; nothing
  raw is committed or published.
- **D31.6 Nothing on the site yet.** The course-page column comes after the labelled check (about 200 comments from
  CS 124, MATH 221, STAT 107 and RHET 105: field agreement, and correlation with RMP and GPA), in its own pull request,
  because the check decides which fields are good enough to show. Issue #14 stays open until then.

## Double counting from written policy (2026-11-18, issue #18)

- **D32.1 Written policy first, advisors for the rest.** #18 asks advisors which "rules unclear" pairs may count
  twice, from a written policy where one exists. Over every major in the live data, almost all gen-ed pairs involved
  Advanced Composition or Quantitative Reasoning II, and the gen-ed board's written policy answers those. For
  Finance + Data Science (the issue's example) no two program groups list the same course, so after D32.2 the only
  unclear case left there is CMN 199 (below).
- **D32.2 ACP and QR II count for their other category.** The policy (EP.17.74 1.8, on gened.illinois.edu's course
  criteria page): "Individual courses will be approved to satisfy only one General Education requirement except as
  follows. Exceptions are the Advanced Composition, Quantitative Reasoning II, and the Cultural Studies
  requirements." The same page lists the categories that "may be combined with any other Gen Ed category" (ACP, QR II,
  Cultural Studies); a course approved for two categories under that exception counts for both. A rule's new
  `approved_for: [ACP, QR2]` limits it to courses approved for one of those plus another category, so `canShare`
  now takes the course. Every program with an ACP or QR gen-ed group gets the rule (253 files, inserted as the
  importer now writes it, without re-reading the catalog). HIST 140 (ACP, HP, WCC) fills Advanced Composition,
  Humanities and Western cultures at once.
- **D32.3 Still unclear, on purpose.** CMN 199 (special topics) shows HP and SS because its sections carry different
  approvals; the policy doesn't let one course combine those, so it counts once. Two program groups that list the
  same course are still unclear: 374 course-and-pair cases in Grainger programs, 20 in LAS, 6 in FAA, and they need
  the advisors #18 names. Finance, BS's "One additional ... Finance course" gets `not_with: [business-core]` by the
  D13.11 reading of "additional", so FIN 221 doesn't count twice; it was the only Gies case.

## Locks from the results and the lunch window (2026-11-18, issues #67 and #56)

- **D33.1 Lock from the schedule you're looking at.** Each section of a shown schedule has a Lock toggle that writes
  the same `!CRN` lock as the course list's menus (D8.6, D9.4: it replaces a lock of the same component). The schedule
  on screen stays open: a schedule in the top 50 of a larger set is still in the top 50 of a smaller one containing it.
- **D33.2 Saying when a lock is the reason.** A locked section that breaks a must-have is named with the rule it
  breaks. A clash describes a locked course by its locked sections ("Your locked STAT 107 L2 (MWF 11:00am–11:50am)
  overlaps every section of CS 124 that fits your must-haves"). When nothing fits, the builder tries again without
  each course's locks, stopping at the first schedule that fits (300 ms each), and offers Unlock for every course whose
  unlock helps; if only unlocking all of them helps, it says that, and if none helps, it says unlocking won't.
- **D33.3 Lunch window.** 30 to 90 minutes, a window starting 10:00am-1:30pm and ending 12:00pm-3:30pm, in half hours.
  The menus offer only combinations where the break fits the window; a link with one that doesn't falls back to
  11am-2pm and 45 minutes. `lf`, `lt` and `lm` go into links only when they differ from that. A section choice whose
  own meetings leave no lunch break is dropped before the search, since other courses can only take time away, so a
  course that never allows lunch is named instead of "nothing fits".

## A quarterly data check (2026-11-19, issue #71)

- **D34.1 Most data already refreshes itself; the gap was knowing.** Wade's GPA, gen-ed and Teachers Ranked as
  Excellent files are downloaded every night, and the GPA "recent terms" window is worked out from the data, so a new
  semester of grades appears the night after Wade publishes it. What was missing was a view of how old each source is
  and a reminder for the hand-kept data (term dates, AP and IB tables, the catalog year, hand-checked majors).
- **D34.2 What students see, not the repo.** `pipeline/data_watch.py` reads the live site's `data/meta.json`, since
  `web/public/data` isn't committed and the live file is what matters. It also reads when Wade last changed each file
  (GitHub API, one request a file; the Actions token goes only to the API), and the hand-kept files in the repo.
- **D34.3 Statuses.** GPA data one semester behind the current term is "Waiting" for up to 270 days after Wade's last
  change, because grades take a while. Two semesters, or a file Wade changed more than two days before the live copy,
  is "Check". AP, IB and catalog tables older than the academic year (it starts in August) are "Check"; from April to
  July, a current one is "Waiting" for next year's. Term dates still marked `estimated` are "Waiting".
- **D34.4 Quarterly, as an issue.** The 10th of January, April, July and October lines up with the term cycle. In
  January fall grades are pending; in April the next fall is published and CITL posts next year's AP table; in July
  spring grades and the new catalog arrive; in October the next spring is published. Like term-watch and citl-watch,
  it opens one issue (none if this quarter's is still open) and changes nothing itself.

## Credit-hour warnings (2026-11-19, issue #82)

- **D35.1 The Registrar's limits, linked.** "Maximum & Minimum Enrollment Levels" (registrar.illinois.edu, read
  2026-11-18): undergraduates may take 18 hours in fall or spring, 9 in summer and one class in winter without
  overload approval ("consult your college office"); 12 or more hours is full-time (also Student Code § 3-301).
  `web/lib/credits.ts` holds these with the URL; every warning links to it rather than restating college-specific
  rules, which some colleges add.
- **D35.2 Hours are a range.** A variable-credit course ("1 TO 4 hours.") adds its least and most, so a schedule
  shows "15–18". A range that crosses a limit says so and names the course that decides it, instead of picking a
  number. A course with no hours listed counts as 3, as the builder already did.
- **D35.3 Over warns at once, under waits.** Over 18 shows as soon as the cart passes it. Under 12 waits for a
  generated schedule, because a cart being filled passes through 6 and 9 hours on its way to 15. The cart shows a
  running total. Summer and winter state no full-time number (it depends on the program and aid), so they only check
  the cap. This replaces the old plain "more than 18 needs approval" line, which counted the most hours of every
  course and had no source.

## Finals week and exam conflicts (2026-11-19, issues #83, #84 and #85)

- **D36.1 The Student Code's two kinds of conflict.** § 3-201(a)(8): two synchronous exams scheduled in overlapping
  periods, or "three or more final exams with starting times all within a 24-hour window". The builder already
  warned about overlaps; `web/lib/finals.ts` adds the three-in-24-hours rule and moves the finals code out of
  `schedule.ts`. Each run of three or more starts under 24 hours apart is one conflict, so four finals in a day is
  one warning that lists all four.
- **D36.2 Exactly 24 hours is a question, not a verdict.** Registrar slots make Monday 8am to Tuesday 8am common;
  whether that is "within" a 24-hour window could go either way, so it is shown as "ask your instructors whether
  this counts" and isn't counted as a conflict in the comparison table.
- **D36.3 Who offers the conflict exam.** § 3-201(a)(11) ranks Registrar "Non Combined" exams above "Combined" ones,
  and the course with the lowest priority sets up the conflict exam; on a tie, the course with the most students.
  Enrollment isn't in the data, so a tie says "whichever has more students". An exam type the rule doesn't name
  gives no answer rather than a guess. "Extra Space" rows are a second room for the same exam and take that exam's
  type.
- **D36.4 Missing finals are said, not assumed.** A course with no final in Course Explorer's schedule (not published
  yet, scheduled by the department, or none) is listed as such and can't be checked. Before the Registrar publishes a
  term's finals, the Finals week view says so.
- **D36.5 Finals in the .ics.** One-off events from the final-exam rows (not the "Conflict" make-up rows), on by
  default when a schedule has finals, with a box to leave them out. The export's text escaping now escapes
  semicolons, which RFC 5545 requires and the code meant to do (the regex replacement lost its backslash).
- **D36.6 Not done.** A "What matters to you" weight against schedules with exam conflicts (#84 left it optional):
  students choose sections by lecture time, and finals are often unknown at registration.

## Registration backups (2026-11-19, issues #74 to #77)

- **D37.1 A backup per section, not per course.** `web/lib/backups.ts` takes each section of the shown schedule and
  finds bundles of that course without it. If a discussion fills, the best backup keeps the lecture and changes the
  discussion; if a lecture fills, it needs another lecture and that lecture's linked sections. Backups that change
  fewer sections come first, then the schedule's score with the backup (the same "What matters to you" score as the
  builder), then same time first. Three per section; the first is shown and the others are behind "more".
- **D37.2 What a backup must do.** Keep every must-have (`brokenRule`), not clash with the other courses, keep the
  lunch break with them when one is required, and not be Closed, even when "Open sections only" is off: a closed
  backup is no help at registration. When none fits, the reason counts the other options by why they fail (closed,
  clashes with a named course, the first broken must-have, no lunch break).
- **D37.3 Locks don't stop backups.** #75 suggested no backups for locked sections; but a locked section can fill
  too, and swapping a backup in is itself a lock (D37.4), after which the old section should show as its backup. So
  every section gets backups.
- **D37.4 A swap is a lock.** "Use this instead" locks the backup's sections for that course and keeps the schedule
  with every other course unchanged on screen (the lock-from-results mechanism, D33.1). Locks are already in the
  cart, the share link and localStorage, so a swap needs no new state and survives reloads and links.
- **D37.5 Live statuses, read only.** While the builder is open it reads the same live feed as Just opened. A live
  status counts only when it is newer than the term's section data (`meta.terms[term].checked_at`). It removes closed
  backups and flags a chosen section that has closed since ("CS 225 AL1 Closed", with its backup), but doesn't
  regenerate the schedules, which would move them under a student mid-registration.

## Section restrictions and About you (2026-11-19, issues #78 to #81)

- **D38.1 Parsed in the browser, from text already exported.** Every section's `text` already carries Course
  Explorer's restriction sentences, so `web/lib/restrictions.ts` reads them where they're used; #79 suggested a
  pipeline step and an exported field, which would have added size and a second copy of the same text. Spring 2027
  and Fall 2026 have 15,641 such sentences; 82% were read at first and the Banner program codes (`NDEG:`, `MCS:`,
  `BSW:`) bring it to 87% (13,563). The rest are cohorts and dated rules, kept as "maybe".
- **D38.2 Three answers, and only a clear mismatch is a no.** Level, class standing, first-time-freshman, graduate
  or non-degree programs, colleges, and majors or minors by name can say "no". A department only says "ok" when it
  shares a word with the major, else "maybe". Unknown groups in "Restricted to" are "maybe"; in "Not intended for"
  they don't flag the section (most students aren't ESL-placed). Every sentence must pass, and the one that fails is
  quoted as the reason.
- **D38.3 Matching Banner's names to the catalog's.** Banner abbreviates ("Materials Sci & Engr", "Electrical &
  Computer Eng", "CS and blended CS majors"); names are compared word by word with a short alias list (CS, DS, Engr,
  Sci, Mgmt...) and prefix matching, so "Computer Science" fits "Computer Science + Economics, BSLAS". A wrong "no"
  would hide a section, so the builder's must-have can be turned off (`eo=0` in the link) and a lock always wins.
- **D38.4 About you.** Level and class standing are saved in the browser (`illini-scheduler:about-you:v1`); the
  major and minor are the degree checklist's (`lib/mycourses.ts`), named and given a college from
  `degrees/index.json`, so changing them in one place changes both. None of it is put in share links: a friend's
  restrictions differ.
- **D38.5 Not done.** The gen-ed finder's "hide sections I can't take" (#81): it works from `geneds.json`, which has
  no sections, and adding them would make that file much larger. Course pages and the builder have the check.

## Summer everywhere and a simpler home page (2026-11-19, issues #121 to #124)

- **D39.1 The home page is the search.** It had the search, four build numbers, a grid of the other pages, your saved
  courses, "How it works" and a data line. Everything below the search went: the header already names every page and
  the builder shows your courses. What's left is the search with often-searched courses and the Just opened box,
  which now has no fill and a 2px `action` border so it reads as one box beside the search.
- **D39.2 Summer is a term, not a page.** The Summer courses page (#35, D28) became the gen-ed finder's Summer view
  (`?term=summer`), next to next term's gen-eds behind a two-button switch. It keeps the old page's filters, defaults to
  gen-eds only, and "Any course" still lists every class. Course pages get a Summer line in "Before you register" from
  `summer.json`, read once at build time. The search loads `summer.json` on the first keystroke, like `crns.json`
  for CRNs, marks courses that run in summer, and also finds summer classes that have no page (no fall or spring section
  this term or next), which open Course Explorer. The schedule builder's search leaves summer out: it plans next term
  (D28.4).
- **D39.3 Five tabs, and old links still work.** `/summer/` is a static page that redirects in the browser to the
  Summer view with the same filters; a link without a gen-ed asks for every class, as the old page showed. With five
  tabs the header fits its icons at 1024px (measured: about 100px to spare), so D28.5's no-icons band is gone.

## Named schedules and build_schedules (2026-11-19, issues #117 to #119 and #100)

- **D40.1 The open plan stays in the old keys.** The cart (`illini-scheduler:cart:v1`) and must-haves
  (`illini-scheduler:prefs:v1`) are read by the header's count, course pages, the gen-ed finder and Just opened. They
  stay the open plan's, and `illini-scheduler:plans:v1` (`lib/plans.ts`) keeps the list: each plan's name, courses and
  must-haves, and which one is open. Switching saves the open plan and moves the other one into the old keys, so no
  other page had to change. The first visit moves the old cart and must-haves into "Plan A". At most 10 plans.
- **D40.2 A share link never overwrites a plan.** A link is the open plan (same courses, and the same rules if it
  carries rules), another saved plan (which opens, with a note), fills the open plan if it has no courses, or opens as
  a new plan named by its `pn` parameter or "Shared plan", with "Back to Plan A" and "Don't keep it". A link with one
  of your plans' courses but other must-haves or priorities opens that plan with the link's rules, unsaved, and asks:
  use them in the plan, save them as a new plan, or keep the plan's (0.14.0 made a new plan without asking, which
  filled the list with copies of the same courses). Past 10 plans a link is shown unsaved and the student picks:
  replace the open plan or go back. This replaces "Use this list / Back to my list": a plan you didn't want is easier
  to undo than a list you replaced.
- **D40.3 New, Duplicate, Delete.** "New plan" is blank: no courses and the default must-haves and priorities, so it
  never carries rules the student forgot they set (0.14.0 kept the open plan's). Duplicate copies everything,
  including the must-haves. Delete has Undo instead of a confirm dialog, and the last plan can't be deleted. A plan's name goes in its link (`pn`, left out for "Plan A")
  and in its `.ics` file name.
- **D40.4 Comparing plans uses each plan's own rules.** The compare view generates each plan's schedules with that
  plan's must-haves and priorities and shows its best one in a column, with the top-schedules table's numbers. What
  differs is measured against the open plan: courses added or left out, a class at another time, days off gained or
  lost. Picking a plan there opens it and shows its schedules.
- **D40.5 build_schedules is the builder.** The MCP tool (#100) builds each course's input with the builder's own
  `courseInput` (`lib/inputs.ts`: best-pick scores and restrictions), then runs `generate`, `explainEmpty`,
  `clashingPairs` and `locksToBlame`. It answers for a student who just opened the site: default best-pick weights and
  no About you. Its must-haves go through the site's URL round trip (`prefsToParams`, `prefsFromParams`) before
  ranking, so each schedule's `open_on_site` link (term, cart, must-haves and `i`, the schedule's place in the list)
  opens that schedule. The builder now generates on opening a link with `i` even when the rules are the defaults.

## More than one minor (2026-11-19, issue #111)

- **D41.1 A list, at most three.** `MyState.minors` (`lib/mycourses.ts`) replaces `minor`. The issue asked for a
  second or third minor, and a cap keeps a hand-edited link from asking for 50 checklists. Storage keeps the `n` key
  and the link keeps `mn=`, both now comma-separated lists, so a saved list or link with one minor reads the same.
  Duplicates and ids that aren't program ids are dropped.
- **D41.2 Tick ids name their minor.** A minor's hand ticks are `<minor id>--<group id>` (`minorTick`, `ticksOf`).
  Program and group ids never contain `--`, so two minors can't collide with each other or with the major. The old
  `mn--<group>` ticks belong to the first minor and are rewritten when they're read. A minor's ticks are dropped when
  it's removed or swapped, as before, and ticks for a minor that isn't picked are dropped when a link is read.
- **D41.3 Two minors sharing a course: rules unclear.** Each minor's checklist counts every course you have, as the
  minor's did beside the major. When one course is counted by two of your minors, both checklists say so and send you
  to your advisor (D13.11): no quoted rule says whether that's allowed. A few minors' pages do say it (for example
  Landscape, World Literature and Hip-Hop: "distinct from credit earned for your major or another minor"); turning
  those into limits is #112.
- **D41.4 The pickers.** One picker per minor, then an empty "Another minor" picker until there are three. A minor
  you've picked isn't offered again in the others. Removing a minor moves the ones after it up. About you (D38.4)
  sends every minor's name to the restriction check, so "major(s) or minor(s)" sections accept any of them.

## Four-year plan, part 1 (2026-11-19, issue #114)

- **D42.1 Only the terms ahead.** My courses keeps no terms (D17.3), so everything in it counts as already done and
  the plan holds only future terms (`MyState.plan`, `lib/plan.ts`). A course can't be planned if it's in My courses,
  or planned in two terms.
- **D42.2 Which terms show.** The next term through the expected graduation term, springs and falls, plus summers when
  "Summer terms" is ticked. Any other term that has courses also shows (one that has passed since the plan was made,
  a summer, a term after graduation), so nothing in the plan is ever hidden. Graduation can be any spring or fall in
  the next six years.
- **D42.3 "Finished in".** The checklist is worked out again with each term's courses added in order, counting them
  like in-progress courses; a requirement's term is the first one where it's met. Hand-ticked requirements can't be
  predicted, so they get no term. Hours per term count variable-credit courses at their minimum, marked "+".
- **D42.4 The link.** `g=<graduation term>`, `gs=1` for summers and `pl=2027-fa.CS225.MATH231_2028-sp.CS233`: "-", "."
  and "_" need no escaping in a URL, so the link stays readable. At most 12 courses a term and 21 terms; anything
  unreadable is dropped. Storage keeps the same three keys next to My courses. Old links and saved lists have none
  and open with an empty plan. Moving courses between terms is #115, and the warnings (offering terms,
  prerequisites, hours) are #116.

## Minors' overlap with the major (2026-11-19, issue #112)

- **D43.1 What the pages say.** Of the 125 minors, the imported requirement text of 8 limits overlap with the major,
  and every one asks for a minimum of distinct coursework rather than capping shared hours: six advanced hours
  (Ecology and Conservation Biology, Integrative Biology, Hip-Hop Culture and Arts, Landscape, Minoritarian Aesthetics,
  Urban Studies and Planning, World Literature) or two advanced courses (Animal Sciences). Six of them also say "or
  another minor". Each is a `major_overlap` rule with the sentence it rests on (DEGREE-DATA.md). The rest stay "rules
  unclear" (D41.3): no rule is guessed.
- **D43.2 Pages not read again.** The catalog now answers scripts with an AWS WAF challenge (HTTP 202,
  `x-amzn-waf-action: challenge`), so the minor pages couldn't be fetched to check their Overview tabs, which the
  importer doesn't read. The list above comes from the requirement text already imported. Checking the Overview tabs
  in a browser is what's left of #112, and the importer itself can't refresh pages until the challenge is lifted or
  allowed for it.
- **D43.3 "The major" is its own requirements.** A course counts as the major's when the major's checklist uses it in
  a program requirement. Gen-eds are campus requirements, not the major, so a course the major uses only as a gen-ed
  stays distinct. Courses on the major's hand-ticked lists can't be placed, so they're counted with a note that they
  may count toward the major.
- **D43.4 The minor's coursework.** Courses in My courses that the minor's lists take (hand-ticked lists included) or
  that match the rule's `from`, at its level. Animal Sciences and Urban Studies name their electives only in words
  ("additional 300- or 400-level ANSC courses", "Elective courses offered by UP"), so their rules carry `from` ranges
  read from that sentence.
- **D43.5 Kept through re-imports.** These rules are added by hand to generated files. `catalog_import.write` carries
  `major_overlap` from the old file into the new one, so the file stays generated (and re-importable) without losing
  them.

## Four-year plan, part 2: moving courses (2026-11-19, issue #115)

- **D44.1 Native drag and drop, plus a menu.** Planned courses and the checklist's course options are draggable
  (HTML drag and drop, type `application/x-illini-course`), and every term accepts a drop. Phones don't fire these
  events for touch, so each planned course also has a "Move to" select listing the other terms. A select is what
  keyboard and screen-reader users already know, and it's the same control at 375px, where terms stack. A polite
  live region says what moved ("Moved MATH 257 from Fall 2027 to Fall 2028"), since the course leaves the list the
  focus was in.
- **D44.2 One rule for every way in.** Typing a code, dropping a course and the menu all go through the same check:
  a course already in My courses can't be planned, and a planned course moves rather than appearing twice
  (`moveToTerm`, `lib/plan.ts`). Typing a code that's planned elsewhere says where it is instead of moving it, so a
  typo can't pull a course out of another term.
- **D44.3 Search.** The site has no course search on the degree page, so "from search" is each term's own box: type a
  code to add it.

## Four-year plan, part 3: warnings (2026-11-19, issue #116)

- **D45.1 Offering patterns in search.json.** The plan holds courses outside the program's lists, so the pattern can't
  come from the degree file, and fetching every planned course's own file is too heavy. search.json, which the
  degree page already loads, gets `o`: the pattern course pages show, as short codes (`f,s` every fall and spring,
  `fo` fall of odd years, `u` summer, `i` irregular, `n` not offered recently; `pipeline/offerings.py pattern_code`).
  A new field, so `format_version` stays.
- **D45.2 Only a clear "no".** A course is flagged only when its pattern says it doesn't run in that season (or that
  year, for odd and even years), or that it hasn't run in four years. Irregular courses and courses without a pattern
  get no warning: the pattern can't say.
- **D45.3 Hours as in the builder.** Each term with courses is checked with the same limits as the schedule builder
  (D35, `lib/credits.ts`): over 18 needs approval, under 12 isn't full-time, 9 in summer. Variable-credit courses are
  named when they decide it.
- **D45.4 Prerequisites wait for #21.** The plan can't tell whether a prerequisite is met until prerequisites are read
  into rules (#21); the free-text check the checklist uses ("check prerequisites") would flag courses with "or"
  alternatives wrongly. That warning is left for #21.

## Building locations (2026-11-21, issue #93)

- **D46.1 OpenStreetMap, not Google Maps.** One Overpass query a week (cached in `data/raw/osm/`, and in CI like the
  RMP cache) returns every named building and campus place around Urbana-Champaign. OSM's data is under the ODbL, so
  the coordinates can be stored in `buildings.json` and shipped; the file and API.md carry its credit. Google's
  geocoding needs a billing account and its terms don't allow keeping the coordinates in a file rebuilt every night,
  and the site has no server to hide a key behind. A student who wants Google Maps can be sent there with a plain link,
  which needs no key.
- **D46.2 Exact names, never similarity.** A building name matches an OSM `name`, `official_name`, `alt_name`,
  `short_name` or `old_name` after ignoring case, "&" and punctuation. Street-address names ("1205 W Nevada") match an
  OSM building with that house number on that street. Everything else goes through `data/buildings.csv`, one row per
  name checked by hand, with "-" for places that are off campus (Chicago, Washington DC) or not one building (South
  Farms). Fuzzy matching would have to choose for "Child Development Laboratory" between two child-development
  buildings on Nevada Street; a name nobody has checked stays without a location and `python -m pipeline.buildings`
  lists it.
- **D46.3 When names repeat, buildings win.** "Illinois Street Residence Halls" is a building and three entrance points
  in OSM: buildings come before other places, and ways and relations before points.
- **D46.4 Room words left on the name.** Seat pages split "FAB LAB Art-East Annex, Studio 2" after the first word, so
  the building arrives as "LAB Art-East Annex, Studio 2" (`availability._split_place`). The four such names are rows
  in `data/buildings.csv`; the splitter is unchanged, because a room can't be told from a building word in general.
- **D46.5 Coverage, 2026-11-21.** 107 building names located, 7 off campus, 11 without a location: 97.3% of Spring
  2027's in-person meetings (8,356 of 8,589). The largest gap is the School of Information Sciences building (614 E
  Daniel St, 105 meetings), which OSM doesn't have; adding it to OpenStreetMap itself would fix it here on the next
  refresh. `meta.json` reports the share every build.
- **D46.6 OSM down.** The build goes on with an empty `buildings` map and `meta.buildings.osm_base: null`, as it does
  without Rate My Professors; a cached answer up to any age is used before giving up.

## Minors' overlap with the major: the Overview tabs (2026-11-21, issue #112)

- **D47.1 Read from the pages already cached.** D43.2 left the minor pages' Overview tabs unread because the catalog
  now challenges scripts. The pages cached on 2026-11-17 (`data/raw/catalog/*-minor.html`, before the challenge)
  hold every tab, Overview included, so they were read from disk: no new requests, nothing worked around. 22 more
  minors state a rule there, so 30 of the 125 minors now have one. Each quote was checked word for word against its
  cached page.
- **D47.2 The 22.** Six hours that don't count toward the major or another minor, 300-level or above: Adult
  Development, American Indian Studies, Art History, Child Health and Well-Being, Aging and Health, Health
  Administration, Public Health, Crop and Soil Management, Data Science, Gender and Women's Studies, Horticulture,
  International Engineering, LGBT/Queer Studies, Semiconductor Engineering, Theatre, Wildlife and Fisheries
  Conservation. At 400-level: ACES and Spatial and Quantitative Methods. The major only (no "another minor"): Public
  Relations. At any level: Dance, Disability Studies and Recreation, Sport & Tourism, whose sentence asks for "six
  hours of advanced" courses and, separately, "six hours of coursework" that are distinct, so the distinct hours
  aren't held to a level. "Not used in any other major or minor" (the three health minors) reads as `minors_too`.
- **D47.3 Not encoded: rules about one named major.** Natural Resource Conservation ("may not be counted toward the
  major in Natural Resources and Environmental Sciences") and LGBT/Queer Studies with a Gender & Women's Studies
  major ("classes may not count towards both") ban any overlap with one major, which `major_overlap` can't say. Nor
  are eligibility rules ("not open to students majoring in chemical engineering", Advertising, Media, Dance,
  Biomolecular Engineering, Political and Civic Leadership, Wildlife and Fisheries, Horticulture and Environmental
  Economics & Law for some concentrations). Both stay in the catalog's words on the minor's page. Eligibility rules
  are now encoded as `not_open_to` (D55); the overlap bans still aren't.
- **D47.4 The importer still can't refresh.** Re-importing needs the pages fetched again, which the challenge still
  blocks; the cached pages are what `--offline` re-parses, and `major_overlap` survives a re-import (D43.5).

## Transcript and DARS import (2026-11-21, issue #20)

- **D48.1 Pasted text, read in the browser.** Self-Service and DARS sit behind a NetID, so the student copies the page
  and pastes it (`lib/transcript.ts`, `components/TranscriptPaste.tsx`), as with AP scores (#198). The text stays in
  the component's state: it isn't saved, put in the link or sent, and the Playwright test checks that no request
  carries any of it. Only the courses the student applies are kept, in My courses as before (D13.14).
- **D48.2 Two layouts, one row reader.** Self-Service's Academic History puts the grade before the credit hours
  ("CS 124 UG Intro A 3.000 12.00", sometimes wrapped so the hours start the next line) under "Term:" headings, in
  sections for institution credit, transfer credit and courses in progress (no grade there). DARS puts the term first
  and the grade after the hours ("FA23 CS 124 3.0 A TITLE"). The reader looks on both sides of the hours. Lines that
  list options ("SELECT FROM: CS 233 CS 341") don't start like a row, so they're not courses taken.
- **D48.3 Grades from the registrar's key.** Letter grades A+ to D-, CR, S and the pandemic pass codes mean completed;
  PS (test-based credit), TR and T, or any passing grade in a transfer or test-credit section, mean AP, IB or transfer
  credit; IP and DFR (deferred), or anything under Courses in Progress, mean in progress. F, ABS, FR, W, NC, U, NP, NZ,
  AU, NR, NV and I aren't added and are listed with why, unless the course was passed in another term. A course
  counts once, at its best status. Honors (H) and GPA marks (*, &) after a grade are ignored.
- **D48.4 Nothing dropped silently.** A line that starts like a course row but can't be read (an unknown grade, a
  malformed number) is shown in the preview, as is elective credit ("ECON 1--"), which has no single course to add.
- **D48.5 Merge, don't replace.** Applying adds new courses and updates statuses (in progress → completed); courses
  already in My courses that the paste doesn't list are kept and named, since students add transfer courses by hand.
  When the paste has test credit (an Advanced Placement or other test-credit heading), the AP/IB estimate's courses it
  doesn't list are switched off (`declined`), with a box to keep them.
- **D48.6 Samples are hand-written.** No real transcript or DARS audit is in the repository. The fixtures follow the
  layout of a UIUC unofficial transcript its owner published and the uAchieve DARS row format; redacted samples from
  volunteers can be added beside them (fixtures/transcript/README.md).

## Prerequisites (2026-11-21, issue #21)

- **D49.1 Read in the browser, from text already exported.** Every course's prerequisite sentence is already in the
  degree files (`pre`) and course pages, so `web/lib/prereq.ts` reads it into an AND/OR tree where it's shown, instead
  of the pipeline exporting a second copy (#21 suggested the pipeline; one reader in one place avoids two copies
  drifting apart, the problem D13.22 solves with a parity test). Results are cached per sentence.
- **D49.2 The reading.** Sentences and ";" are AND; a clause opening with "or" ("; or consent of instructor") is an
  alternative to everything before it in the sentence. "One of", "either" and "A, B, or C" are OR; "A, B, and C" is
  AND; "A or B, C, D or E" is an AND of ORs; "MATH 220/221" is either. "Credit or concurrent enrollment in X" lets X
  share the term. A bare "or equivalent" at the end of a clause is an alternative to the whole clause; "or other
  calculus course" and the like are an alternative to the item next to them. Sentences about what's recommended,
  preferred, restricted or can't be taken alongside are left out, and "additional prerequisites may be specified" is
  noted.
- **D49.3 Wrong is worse than missing.** Consent of the instructor, "or equivalent", standing, GPA, "knowledge of R",
  a minimum grade or an honors section are "can't tell", not met or unmet. A clause the reader can't parse with
  confidence becomes "can't tell" as a whole: "A and B or C", and "A or B, C, or D", which could mean "(A or B) and C,
  or D". A course named as a yardstick ("equivalent to the coverage of ACE 360") isn't required.
- **D49.4 Checking.** Completed courses, AP/IB/transfer credit and courses in progress count (in progress will be done
  by the next term). All: any unmet part makes it unmet, else any "can't tell" makes it can't tell. Any: one met part
  is enough. "Met if taken alongside" ranks between met and can't tell, and names the courses to take with it.
- **D49.5 Measured.** 100 courses from CS, MATH, STAT, ECON and CHEM, picked at random, were labelled by hand before
  any code was written, then the reader was written while reading them: 99 read exactly, 1 gave up safely
  (`fixtures/prereq/labelled.json`). Then 50 courses from every other subject were labelled and read once without
  changes: 44 of 50 exactly; of the 6, 3 were the ambiguous "A or B, C, or D" read as all-OR, 1 required a yardstick
  course, 1 misread "and/or", and 1 was stricter than needed. All but the stricter one are fixed (D49.3), and both
  sets are now tests (`heldout.json`). Of all 1,966 sentences in the degree files, 1,543 read into a tree (562 of
  them with a "can't tell" part), 280 are "can't tell" only and 143 require nothing.
- **D49.6 Where it shows.** Each course option in the checklist (replacing D13.16's "Check prerequisites" note, which
  only looked for named courses and flagged "PHIL 100 or STAT 107" for a student with STAT 107); a **You can take
  next** list under the major (its own requirements, not gen-eds; courses offered next term once the schedule is
  out; best picks first); and the four-year plan, which D45.4 left waiting for this: a course is warned about when
  its prerequisites aren't met by My courses plus the courses in earlier terms, with "take alongside" courses allowed
  in the same term. "Can't tell" gives no warning in the plan; the checklist shows it.
- **D49.7 Checked against the whole catalog.** All 2,734 Spring 2027 prerequisite sentences were read and every
  reading that changed was reviewed. Fixed: a recommendation anywhere in a sentence used to drop the whole sentence
  (CS 438, MATH 441, ME 505 and PSYC 361 read as having no prerequisites); now only the recommended clause goes
  ("ECON 203; MATH 231 are recommended" still drops both). "Either A or both B and C", "One of the following:",
  "Any of", "a B or better", "credit or registration in", "concurrent enrollment or prior completion of" and
  "A or B, or consent" are read. "May be taken concurrently with X" lets X share the term instead of requiring it
  again, and a course named in a form or a placement test, or the course itself, is no longer required.
  "Coursework for these three courses" gives up. Give-ups went from 650 to 624.

## Getting there: where you live and MTD buses (2026-11-21, issue #96)

- **D50.1 MTD's published timetable, not its live API.** `pipeline/transit.py` reads MTD's GTFS zip
  (developer.mtd.org, no key) once a week, cached in `data/raw/mtd/` and in CI. Live departures need MTD's API key,
  which can't sit in a static page (Map 5, #97). MTD's developer terms (2014) license route and schedule data, and
  anything derived from it, for uses that help riders. They ask for "Data provided by Champaign-Urbana Mass Transit
  District" next to the data, and no use of MTD's name or logo to promote anything. The tab shows the credit under the
  times, and API.md passes the terms on. The terms also have the licensee indemnify MTD, which is the project
  owner's call to accept; the #96 pull request asks. **Decided 2026-11-22 (#218):** the owner accepts the terms as
  they are (the [terms](https://developer.mtd.org/terms-of-use/), "Last Updated: September 5, 2014", were read in
  full first) and is also asking developer@mtd.org for written OK for a free student tool that shows the published
  timetable with MTD's credit line. The bus data stays on. If MTD says no or revokes the licence, the bus times come
  off and walking directions and maps keep working.
- **D50.2 A normal week, small.** Each weekday uses the set of services that runs on most of that weekday's dates, so
  Labor Day and Thanksgiving week don't set the times. Only stops within 500 m (about a 6-minute walk) of a class
  building or a place to live are kept, and trips are grouped into patterns: 3,641 trips become 518 patterns,
  ~170 KB, loaded only when someone opens the tab.
- **D50.3 One term behind.** MTD publishes one term's timetable at a time (Fall 2026 runs to 2026-12-19). A Spring 2027
  schedule uses the fall times until MTD publishes spring's, and the tab says which dates its times are for.
- **D50.4 One bus, no transfers, and estimates.** Walking is straight-line distance times 1.3 at 4.8 km/h. A bus is
  suggested when it saves 5 minutes or more, or between classes when walking won't make it and the bus will: be at
  the stop a minute early, at class 2 minutes early. Transfers are left out: the campus routes link the halls and the
  buildings directly, and a transfer suggestion that misses its connection is worse than none.
- **D50.5 Where you live.** OpenStreetMap's named residence halls, houses and apartment buildings, or any class
  building, saved as a name in `illini-scheduler:home:v1` (this browser only, never in share links, like About you).
  "Use where I am now" asked the browser each time and kept the position in the page only; it was removed (D139.1).
  Dropping a pin came with
  the map (D51.5). OSM's points named "... Residence Hall" duplicate the drawn hall complexes and are left out.
- **D50.6 Between classes.** Asked for on #96 (2026-11-19): when the next class is too far to walk in the gap, the
  tab shows the bus that makes it, or how late walking would be. Back-to-back walking times in the calendar are Map 2
  (#94).

## A map of each day (2026-11-21, issue #95)

- **D51.1 MapLibre and OpenFreeMap, not Leaflet and OpenStreetMap's tiles.** #95 planned Leaflet with
  tile.openstreetmap.org. OSM's tile servers are donated and their usage policy asks apps not to lean on them;
  OpenFreeMap serves OpenStreetMap-based vector tiles free, with no key, account or request limit, and MapLibre GL
  (BSD) draws them. The Illinois app uses Google Maps, which would need a billing account and a key in the page
  (D46.1). The map credits OpenFreeMap, OpenMapTiles and OpenStreetMap in its corner, from the tiles' own attribution.
- **D51.2 Loaded only when opened.** "Show Monday's map" loads `DayMapCanvas` with `next/dynamic`, so MapLibre's
  code (1 MB, ~290 KB compressed), its CSS and its 0.5 MB worker never load on a page where no map is opened (Playwright checks no request is
  made). MapLibre 6 finds its worker next to its own module, which the bundler moves, so `setWorkerUrl` points at the
  copy the build emits under `_next/static/media/`.
- **D51.3 What's on it.** One pin per stop in class order, numbered like the list beside it; back-to-back classes in
  one building share a stop. A dashed line joins them in order, and "H" is where you live when it's set. The list
  gives each walk in minutes and the gap before the next class (Map 2's straight-line estimate, `walkMinutes`), and
  marks a walk longer than its gap. The list is the map for screen readers (the map has an `aria-label` naming the
  same stops) and for browsers without WebGL.
- **D51.4 Privacy.** The tiles come from OpenFreeMap's servers, which see an IP address and the area on screen; the
  pins and everything about the schedule stay in the browser. The privacy page says so.
- **D51.5 Drop a pin (#96).** "Drop a pin" opens a map (the same MapLibre setup, `lib/maplibre.ts`, loaded only then):
  click or tap to put the pin, drag it, or pan and use "Put the pin in the middle of the map" from the keyboard. It's
  saved in `illini-scheduler:home:v1` as `pin:<lat>,<lon>` rounded to 3 decimal places (about 110 m by 85 m here): close
  enough for walking and bus estimates, without keeping an exact address. Pins outside Champaign, Urbana and Savoy
  (MTD's area) aren't saved. The pin is "H" on the day maps and the start and end of every trip.

## Walking time between classes (2026-11-22, issue #94)

- **D52.1 Worked out in the browser, from building locations.** Walking minutes are the straight-line distance between
  two buildings in `buildings.json` (#93, D46) with the same formula as Getting there (D50.4: times 1.3 at 80 meters a minute, rounded up,
  `lib/commute.ts`), so a walk takes as long in the schedule as on the map (`lib/walk.ts`). #94 said to work them out at build time. Every pair would be a table of about 300 by 300 that
  says nothing the 12 KB of coordinates doesn't already say, so the builder reads the coordinates instead. Footpaths
  from OpenStreetMap stay for later if this turns out too rough.
- **D52.2 A rushed walk.** Two classes on a shared day, 30 minutes or less apart, where the walk takes longer than the
  gap. This replaces D8.2's campus areas wherever both buildings have a location. Where one doesn't, the old rule
  holds: 10 minutes or less apart in different campus areas. Bundles now merge by building instead of campus area
  (D8.1), since two sections at the same time in different buildings can mean different walks.
- **D52.3 Where it shows.** Each schedule lists its rushed walks ("Mon: CS 124 in Siebel Center to MATH 231 in Altgeld
  Hall, 14 min walk, 10 min gap"). "Avoid rushed walks across campus" under What matters to you ranks by them as
  before, and the must-have **No rushed walks between classes** (`nw=1` in links) never shows a schedule with one.
  The builder waits for `buildings.json` before it builds schedules, and falls back to campus areas if it can't load.

## The best bus line from where you live (2026-11-22, issue #216)

- **D53.1 One line, the most classes.** From every stop within STOP_WALK_MAX (8 minutes) of home, each MTD line that
  runs on weekdays is tried. A class building counts when one ride on that line, from that boarding stop, gets
  within 8 minutes' walk of it, and the walking at both ends is at least BUS_SAVES (5) minutes less than walking all
  the way (D50.4's estimate). A line is scored by the classes it reaches, each class once a week whatever its number
  of meetings, and ties go to less walking. Classes within NEAR_WALK (10 minutes) of home are left to walk.
- **D53.2 Where it shows.** "Your best bus" in Getting there, once where you live is set: the line, the stop to board
  at, where to get off for each class, the classes to walk to, and the next two lines. "Show the line on the map"
  draws the line from its boarding stop ("B"), home ("H") and the class buildings, on D51's map. Times stay with the
  day-by-day trips below it, which already pick each bus.
- **D53.3 The ride counts too (2026-11-23).** D53.1 compared only the walking at both ends with walking all the
  way, so a loop line could win with a longer trip than the walk (22 Illini from Lincoln Avenue Residence Halls: a
  20-minute ride plus 5 minutes' walk against 19 on foot). Now walk + ride + walk must be at least BUS_SAVES
  minutes shorter. A line MTD lists under two route ids (130 Silver) is shown once, and MTD's "N/A to <stop>"
  headsign reads "toward <stop>".

## Undergraduate certificates (2026-11-23, issue #113)

- **D54.1 Not in the catalog.** The 2026-2027 Academic Catalog lists no undergraduate certificates: its certificates
  index is graduate GCRTs only, and the Programs Index's undergraduate column has majors, minors and concentrations.
  LAS keeps its own list (https://las.illinois.edu/academics/programs/certificates), 22 under "LAS undergraduate
  certificate programs", each linking to the unit that runs it. That page isn't behind the catalog's WAF challenge
  (D43.2). The units' pages share no layout, so their requirement tables can't be read the way the catalog's are.
- **D54.2 A link and one box.** `catalog_import --only certificates` writes `<name>-certificate.yaml` with
  `type: certificate`, the unit's page as `source` (an illinois.edu page, not a catalog URL) and one `manual` group the
  student ticks when the certificate is done. LAS's own sentence goes with it: "Certificate programs do not appear on
  the student's official transcript; only courses taken are listed." A hand-checked file (no `generated:`) is kept,
  so a certificate's real requirements can be typed in later without the importer overwriting them.
- **D54.3 In the minor slots.** A certificate is picked beside the major in the same pickers as minors (up to
  MAX_MINORS between them) and rides in the same `mn=` link parameter, so old links open unchanged. Other colleges'
  certificates aren't listed: no campus-wide list exists to import from.

## Minors your major can't take (2026-11-24, issue #230)

- **D55.1 Only what a page says.** A rule is encoded only when the minor's catalog page, its college's catalog page
  (Journalism) or its department's page (Statistics, Chemistry, Business Analytics, Natural Resource Conservation,
  Kinesiology, Public Health) says a major, concentration or college can't take it, and the rule carries that sentence
  and its link. Every minor on the catalog's index was checked on 2026-11-24; a minor whose pages say nothing is open
  to everyone.
- **D55.2 Audience wording isn't a rule.** "Designed for non-majors" (Mathematics, Music, Materials Science),
  "not appropriate for" (Hospitality Management) and "introduces non-architecture students" stay unencoded, so no one
  is blocked on a reading of intent.
- **D55.3 Open only to.** Some minors say who they are for instead of who they aren't: `only_majors` and
  `only_colleges` close them to everyone else (International Business, Business Analytics, Musical Theatre).
- **D55.4 Not encoded yet.** Teacher Education minors name subject areas, not programs; Interdisciplinary Health
  Technology's "same program" rule has no matching major; Economics + Data Science isn't in the catalog yet, and
  neither page says whether Mathematics & CS or Statistics & CS majors count as "Computer Science programs" for the
  CS minor, so the rule says so in a caveat instead of blocking them.
- **D55.5 Kept, not dropped.** A link, a saved list or a change of major that produces a combination the rules close
  keeps the minor and shows the rule at the top of its checklist; the picker only stops new picks.

## Joint-college majors (2026-11-24, issue #231)

- **D56.1 Every index link is accounted for.** `index_links` sorts each `/undergraduate/...` link on the index into a
  program page or a skip with its reason (undeclared, individual plan of study, a concentration read from its
  program's page, not a program page), and the importer prints each skip and the count. 21 majors had gone missing
  silently because joint-college folders (`eng_las/`) have an underscore and Statistics sits at
  `las/academic-units/stats/statistics-major/`.
- **D56.2 Ids without the college or unit.** A joint program's id is its slug (`statistics-computer-science-bslas`),
  and a unit's program drops `academic-units/<unit>` (`statistics-major`, the id #230's rules already use). The
  catalog serves the same Statistics page at `las/statistics-bslas/`; the index links the `academic-units` path, so
  that is the source.
- **D56.3 Any requirements tab.** Most pages call the tab `degreerequirementstextcontainer`; Music Composition, BMUS
  calls it `requirementstextcontainer`, and the ABE BS + BSAG dual degree keeps its course tables on a second tab
  (`abebsagrequirementstextcontainer`, "in addition to completion of" the ABE BS). The importer takes the degree tab,
  else the first requirements tab with course tables.
- **D56.4 Saved from a browser.** The catalog still challenges scripts (D43.2), so the 31 pages were saved with a
  headless Chromium, one at a time, into `data/raw/catalog/` under the importer's names, then read with `--offline`.
- **D56.5 Suspended concentrations stay out.** Interdisciplinary Health Sciences' health-aging,
  health-behavior-change and health-diversity stop admitting in Spring 2027, have no course tables, and are
  replaced by concentrations already in the checklist. English, Political Science and the other parents whose main
  page has no course tables still come in through their concentrations only.

## SAT and ACT scores (2026-11-25, issue #104)

- **D57.1 Same table, ranges.** ACT and SAT tables use the AP file shape with `range: [lowest, highest]` rows, expanded
  to every score on export, so the checklist matches, shows and counts them with the AP and IB code.
- **D57.2 The Rhetoric page over the tool.** Where the 2026-2027 Rhetoric Placement page and the cutoff tool disagree
  (SAT EBRW 530), the page wins: it's the department's policy page, updated the same day. The `fix` quotes both.
- **D57.3 Placement on the card.** Placement messages show under each score in My courses, not on the Composition I
  and chemistry rows of every program; only RHET 105 credit changes a requirement.

## Tracks, the footer and the header (2026-11-25)

- **D58.1 A track is a group named "... Track".** The importer already keeps each track as groups with that name; two
  or more different names make a choice. The checklist shows only the picked track's groups (`withTrack`), and a
  "Pick a track" requirement until one is picked. Industrial Engineering's "Track Option Electives" lists options by
  area, not "... Track" groups, so it isn't a choice here yet.
- **D58.2 The footer names the current version only.** Earlier ones are a click away on What's new; three version
  links and a paragraph of sources were noise on every page.
- **D58.3 Four header links.** Just opened is a feed students reach from the home page, a course or the schedule
  builder; the header keeps the four planning pages (replaces D39.3's five).

## The header after its critique (2026-11-26, redesign branch)

- **D59.1 Why.** An Impeccable critique of `SiteNav` scored the header 26/40: Just opened, the most time-critical page,
  wasn't in the header or the phone menu; the header's focus ring was 2.08:1 on navy; course pages had no search and
  the header scrolled away; the Menu button was 36px tall and ignored Escape; the cart count's `aria-label` sat on a
  plain `<span>`, so screen readers never heard it; and "Add to schedule" led nowhere. The critique is saved in
  `.impeccable/critique/` (local only).
- **D59.2 Just opened is a tab again.** This reverses #242's "since 0.16 it's in the footer, not the header": the owner
  chose a fifth tab after the critique. Five tabs plus a Search button fit at 1024px (the nav ends at 943px of a
  1009px row). The footer's Plan group is now just the same list.
- **D59.3 One search, everywhere.** The header's Search opens the existing `SearchBox` in a panel under the header (a
  compact box, results scrolling inside it, its own id so it can share a page with the builder's search). Not on the
  home page, which is the search. `/` opens it; Escape or a tap outside closes it and returns focus.
- **D59.4 Hide on the way down, back on the way up.** A sticky header that always shows costs 56px on every scroll; one
  that never shows means a long trip back on a phone. It slides up after scrolling down past 120px and returns on any
  scroll up, on focus, or while a panel is open. It publishes its height as `--site-header`, and the course page's
  sticky "On this page" bar uses it, so the bar sits under the header instead of behind it.
- **D59.5 Small fixes.** White focus ring inside the header (CSS on `.site-header`, the search panel keeps the blue
  one); 44px phone buttons; the cart count as `aria-hidden` digits plus screen-reader words (no `aria-label` on a span),
  with a calendar glyph on the Menu button; "Open schedule builder" next to "In schedule" on course pages
  (`AddToCart builderLink`).

## Schedule builder: the left column (2026-11-26, issue #238, UI redesign branch)

- **D60.1 What stays in view.** The term, the search and each course; No classes before, Done by and Days off; the six
  priority presets. That's three selects and no option checkboxes on a fresh visit (the Days off toggles are
  checkboxes underneath, styled as buttons). The list was posted on #238 and approved by the maintainer first.
- **D60.2 More options says what's on.** Lunch break, Blocked times, Open sections only, No rushed walks, Only
  sections I can register for (with About you under it, the only thing it feeds) and Include special sections are
  folded under one "More options". Folded, it counts the rules that differ from a fresh visit ("2 on"), so a share
  link with a lunch break and a blocked time shows that before it's opened.
- **D60.3 Picking a section before generating stays.** #238 proposed dropping the per-course lock dropdowns and
  locking only from the calendar and result rows; that would have meant generating schedules before you could pin a
  section. They fold behind "Pick sections" (a native `<details>`) instead, and the course row says what's locked,
  with one Unlock.
- **D60.4 Customize.** The sliders and their two time selects fold behind "Customize". When they match no preset, a
  "Custom" chip shows in the preset row, so a folded custom setting is still visible.
- **D60.5 The header and scrolling.** With the sticky header (D59.4), `html` gets `scroll-padding-top:
  var(--site-header)`, so anchors, keyboard focus and scroll-into-view leave room for it instead of landing under it.
- **D60.6 Unchanged.** `Prefs`, the localStorage keys and every share-link parameter: layout only.

## Three header tabs (2026-11-26, UI redesign branch)

- **D61.1 The gen-ed finder belongs to Course search.** Both answer "which course should I take?", so they share one
  tab. The home page has a "Popular gen-eds" row under "Often searched": each chip opens the finder with that category
  picked (`/geneds/?codes=ACP`), and "All gen-eds" opens it with none. The Course search tab stays lit on the finder.
  The six chips (Advanced Comp, Non-Western, Western, US Minority, Hist & Phil, Quant Reasoning I) are a hand-picked
  start, like the often-searched courses.
- **D61.2 Just opened leaves the header again.** The owner's call, reversing D59.2. The page is unchanged and still
  reached from the home page's live feed, course pages, the schedule builder's sections to watch and the footer.
- **D61.3 The footer's Plan group** lists the three tabs, then Gen-ed finder and Just opened.

## One wording for seat changes (2026-11-26, issue #242)

- **D62.1 One helper.** `seatChangeText` in `web/lib/format.ts`, next to `seatVerb`, gives the words every page uses:
  "Opened", "Opened, restricted", "Closed", or "Changed" for anything else (open to restricted, say). Home, Just
  opened, the course page and the schedule builder all call it, so a new place can't invent its own wording.
- **D62.2 Just opened's Show control.** "Only my schedule's courses" and "Only sections I watch" became one Show
  control (All, My schedule, Watched), since the two never made sense together. "Show closings too" is "Closings too".
  `?mine=1` and `?watch=1` still open it on My schedule and Watched.
- **D62.3 Rows on the builder and course page.** The schedule builder's and course page's seat blocks move onto their
  section rows in #239 and #241, with this wording: "Closed: Watch, or use backup AD4" on a closed builder row, and
  "Opened 2 days ago" on a course page section row.

## One plan control and one shared-link banner (2026-11-26, issue #240)

- **D63.1 One "Plan: name" control.** The plan buttons and their five actions wrapped onto three lines on a phone. Now
  one button names the open plan (and "of 3" when there are more) and opens a menu: the plans, with a check on the
  open one, then New plan, Duplicate, Rename, Delete and Compare plans. Escape or a click outside closes it. It's a
  disclosure with plain buttons, not an ARIA menu, so Tab and Enter work as everywhere else on the page.
- **D63.2 One banner, two buttons.** A shared link shows one of three banners: it opened as a new plan (Back to
  yours, Don't keep it), it has your plan's courses with other must-haves (Save as a new plan, Keep yours), or you
  already have 10 plans (Replace yours, Back to my plan). "Use them in Fall main" went from the second, since saving
  them as a plan keeps both; when there's no room for a new plan it takes Save's place. How the must-haves differ
  is under "How they differ".
- **D63.3 Toasts.** "This link is your plan" and "Deleted Fall main. Undo" need nothing from the student, so they
  are toasts at the bottom (`ui/Toast.tsx`) that go away after 6 and 8 seconds, held while hovered or focused.
- **D63.4 Unchanged.** `lib/plans.ts`, `MAX_PLANS`, the storage keys and every share-link parameter.

## Popular gen-ed courses, the header search and the term row (2026-11-26)

- **D64.1 Popular gen-eds are courses.** The home page's "Popular gen-eds" row showed six categories (Advanced Comp,
  Non-Western...), which read like requirements, not things to take. It now shows course codes: the six gen-ed
  courses offered next term that the most students took over the recent terms (graded students in the GPA data),
  leaving out any already under "Often searched". Each opens its course page, and "All gen-eds" opens the finder.
  This replaces D61.1's hand-picked categories.
- **D64.2 Search is a tab-strip cell.** The boxed Search button beside the tabs looked like a different control. It's
  now the strip's last cell, with the tabs' height, divider, hover and current-page bar, and a `/` hint for the
  shortcut.
- **D64.3 The gen-ed finder's term row.** "Spring 2027 | Summer" became a row of nine terms in order (Summer, Fall,
  Spring...) with their years, from the first term the finder has data for, filling the page's width from its left
  margin. Only next term (gen-eds) and the summer `summer.json` holds can be picked; the others are greyed out, and
  screen readers hear "not out yet" or "not in the finder". On a phone the row scrolls, with the picked term kept in
  view. Summer is labelled with its year, so "Summer 2026" says plainly it's last summer's classes until the next
  summer's schedule is out.

## Stepping through professors on the degree checklist (2026-11-27)

- **D65.1 One professor at a time, any of them.** Each option row showed only the best next-term professor. Its
  Professor column now has Previous and Next arrows ("2 of 4") that go through every next-term lecturer (up to six,
  as exported), best first by the student's own weights, wrapping around. Arrows rather than a list keep the row the
  same height (DESIGN Part 5, "rows don't grow"), and the count is read out when it changes.
- **D65.2 The row follows the professor.** Score, RMP and open lectures use the professor shown; GPA is their own
  recent GPA in the course (new `profs[].g`), or the course's average, labelled "course", when they have no grade
  history. Open lectures are theirs when seat status is known. The option list stays ranked by each course's best
  professor, so stepping never reorders it.

## No `/` hint on the header search (2026-11-27)

- **D66.1 The shortcut stays, the hint goes.** D64.2 put a boxed `/` after "Search" in the tab strip. It read as a
  stray character in the navy header rather than a key, and no other cell carries one. `/` still opens the search
  (`aria-keyshortcuts="/"` tells screen readers), and DESIGN Part 5 no longer asks for the hint.

## The course page says each thing once (2026-11-27, issue #241)

- **D67.1 Changes live under Biggest recent change.** The What changed section repeated the "Before you register"
  row. The row keeps the biggest change and an "All changes" button that opens the same 12-term list in place; the
  section and its in-page link are gone.
- **D67.2 Seat changes go on section rows.** The Seat changes list said the same as Just opened and the Sections
  list. Each row in Sections shows its latest open or closed change from the course's `seat_events` (the last three
  weeks, so "Opened yesterday" or "Closed Nov 12") where it used to say "since ..."; rows without a change keep
  "since ...". The RSS link moved to the Sections heading as "Seat feed (RSS)".
- **D67.3 One line for reviews, weights behind a button.** Took this course? repeated the "Rate them on RMP" link in
  each professor row, so it's one line under Professors. The best pick weights (`WeightsControl`) sat above every
  professor list; they're now the last control under it, as "How the best pick is scored".

## The schedule builder's results say each thing once (2026-11-27, issue #239)

- **D68.1 Four numbers, no sentence.** The summary sentence repeated the stat row. The row keeps Expected GPA, Credit
  hours, Days off and Day span; Gaps a week and Open now moved to Compare the top schedules. The footnote (each
  course's GPA and the calendar dates) is an `Info` popover next to Expected GPA. A schedule that leaves a course out
  says so in the "can't be scheduled" box above, not in the summary.
- **D68.2 Six things on a row.** A section row shows the course, section, times, seat status, Copy CRN and Lock. The
  instructor, professor score, restriction you qualify for, special-section note, "Keep this time, any section",
  same-time alternatives and backups open from "Professor, backup and more". A closed section or one that may not be
  for you (`eligibility` "no" or "maybe") shows that on the row itself (DESIGN Part 5, budget rule 3).
- **D68.3 A closed section is explained once.** The just-closed box, the backup line and Sections to watch said the
  same thing three times. Now a closed row (closed at the last check, or in the live feed since) has one line: Watch,
  or use its first backup with its CRN. One line under the list links to Just opened and the watched sections. The
  waitlist paragraph went: Register in Self-Service is beside the list.
- **D68.4 One menu for saving.** Register in Self-Service (the next step) and Copy all CRNs stay as buttons. Download
  .ics with "Include final exams", Copy share link and Ask your AI are in one "Save or share" menu that closes on
  Escape or a click outside, like the plan menu (D63).
- **D68.5 The comparison starts closed.** Compare the top schedules opens on request, with Expected GPA, Days off, Day
  span, Gaps a week, Open now and what's different from the top pick. Earliest and Latest became Day span; the Finals
  column went, since exam clashes are in the warnings and the Finals week tab. Gaps stayed, as the only place they're
  shown now.

## 1.0.0 re-released as 0.17.0 (2026-11-27)

- **D69.1 Still a beta.** "Release 1.0.0" went out on 2026-11-27 without checking Semantic Versioning: 1.0.0 is for
  when the site can be relied on outside the beta (CONTRIBUTING, Versions), and nothing in it broke old links or data.
  Its GitHub release and `v1.0.0` tag were deleted (it never reached npm), the release commit was reverted, and the same
  changes are 0.17.0, the next minor after 0.16.0.
- **D69.2 A withdrawn version can be replaced by a lower one.** `tools/release.py check --base` refused any version
  that goes down. It now allows it when the old version has no `v` tag, so a release whose tag was deleted can be
  re-released lower. Lowering past a tagged release still fails.

## Pull request commands that skip the checks (2026-11-27)

- **D71.1 `/no-checks-main` merges and deploys without waiting.** A small change took 15 to 25 minutes to go live:
  the pull request's checks (3 to 4 minutes), a review, then `pages.yml`'s build with lint, unit and browser tests
  (7 to 13 minutes). The comment merges at once with the workflow's token, which the `main` ruleset already lets
  through (GitHub Actions is its bypass actor, for the bots), then dispatches `pages.yml` with `skip_checks`, which
  drops about 2.5 minutes of tests and the post-deploy smoke run. A merge made with that token starts no push
  workflows, so the command starts `pages.yml`, `release.yml` and `api.yml` itself when their paths changed, and
  deletes the branch as `branch-cleanup.yml` would.
- **D71.2 `/no-checks-pr` skips `test` and `e2e`, not `versions`.** A `gate` job in `ci.yml` reads the pull request's
  labels live; with `no-checks-pr` the two slow jobs are skipped, which counts as passing for the required checks.
  `versions` takes seconds and catches broken version files, so it stays. If `gate` fails, the tests run.
- **D71.3 Who can use them.** Anyone with write access, checked against the API, on pull requests from this
  repository's own branches. `/no-checks-main` skips the one-review rule too, which is the point (a solo change you
  want live now); the merge comment names who used it.

## Only the current contributors can skip checks (2026-11-27)

- **D72.1 A locked list, not write access.** D71.3 let anyone with write access use the commands. Now the
  commenter must also be in `.github/pr-command-users.txt`: the five contributors on 2026-11-27 (kamransingri,
  ishaanman7898, smyans, NityaGehlot, MC-git-lab). The list is locked: `tools/test_rulesets.py` holds the same five
  names and fails if one is added, so a newcomer can't be given the commands by editing one file. The script reads
  the list from `main` through the API, never from the pull request, and `/.github/` is owned by kamransingri and
  ishaanman7898 in CODEOWNERS.
- **D72.2 `/no-checks-main` only merges pull requests by someone on the list.** It skips the review, so a pull request
  by anyone else (a new contributor, a fork) still needs one, even when someone on the list comments.
- **D72.3 A hand-added label doesn't count.** Anyone with write access can add the `no-checks-pr` label. `ci.yml`'s
  `gate` job now looks up who added it last: the checks are skipped only if it was the command (github-actions[bot])
  or someone on the list. Otherwise they run, with a warning.

## Gen-ed finder tab, RMP colours and course-only reviews (2026-11-27)

- **D73.1 The gen-ed finder is a tab again.** D61 and D64 folded it into Course search through a "Popular gen-eds"
  row on the home page, which students missed. It's now the second header tab (`web/lib/nav.ts`), lit on `/geneds/`,
  and the home page row is gone. Four tabs still fit the strip from 1024px.
- **D73.2 External links open in a new tab.** Every link to another site (`target="_blank" rel="noopener noreferrer"`),
  so a student checking RMP or Course Explorer doesn't lose their place in a plan.
- **D73.3 RMP bars are coloured by what's good for a student.** Each bar goes from `--color-down` (red) to
  `--color-up` (green) through `color-mix`: quality and would-take-again by their value, difficulty by its inverse
  (1 is green, 5 red). That replaces the "lower is easier" note. The numbers and the screen reader sentence are
  unchanged, so colour isn't the only signal.
- **D73.4 Reviews are this course's only.** A professor's RMP reviews for other courses crowded out the few for this
  one (STAT 107 showed nine STAT 212 reviews). Now a course page shows only reviews tagged with this course or its old
  numbers; if there are none, it shows the professor's other reviews under "No written reviews for X yet".
- **D73.5 Seats and restrictions in one word.** "may be restricted" became "restricted" (on the course page and in
  the builder; the reason is still in the badge's tooltip and the section notes), and the "since" date and the
  latest-change line next to a section's seat status are gone (D67.2); the date stays in the badge's tooltip, and
  changes are on Just opened and in the RSS feed.
- **D73.6 Two-part surnames on RMP.** RMP lists some hyphenated surnames under one part: Course Explorer's
  "Fagen-Ulmschneider, W" is RMP's "Wade Fagen", so searching the whole surname found no one. `RmpClient.lookup` now
  searches each part (three letters or more) when the whole name finds no match, and the usual given-name and
  department or review checks decide.

## Winter courses (2026-11-28)

- **D74.1 Winter comes from Wade's dataset, like summer.** LIMITATIONS said there was no open source for winter, but
  Wade's course catalog has `2024-wi` to `2026-wi` (57 to 66 sections each, nearly all online). `HISTORY_TERMS` now
  loads the last three winters, and `pipeline/winter.py` writes `winter.json` from the newest one. Replaced by D76.1:
  `pipeline/summer.py` builds `winter.json` and `pipeline/winter.py` is gone.
- **D74.2 The next winter is listed before it's published.** Winter 2027 sorts before Spring 2027, so the term watch,
  which looks past `NEXT_TERM`, never flags it. `2027-wi` is in `HISTORY_TERMS` and `NOT_YET_PUBLISHED_OK`: while
  Wade's file is a 404 the fetch and the build skip it, and the first nightly build after it appears loads it. Replaced by D76.2: the
  coming winter is read from the Course Explorer API, so `NOT_YET_PUBLISHED_OK` is gone.
- **D74.3 A winter tab only for courses that run in winter.** About 60 courses run in a winter, so a tab on all 7,100
  pages would almost always say "Not offered". Only a course in `winter.json` gets the tab and the Winter line.
- **D74.4 "Plus winter" by the summer rule.** A course gets ", plus winter" when it ran in at least 2 of the last 3
  winters (the same threshold as ", plus summers"), and the `o` code gains `w`. Winter stays out of the schedule
  builder (D28.4) and the four-year plan.

## Teaching awards after Teachers Ranked as Excellent (2026-11-27, #267)

- **D75.1 One list, both awards.** CITL's Teachers Ranked as Excellent ended with Summer 2025, when the FLEX survey
  replaced ICES; the Illinois Student Government FLEX Award took its place. Wade publishes both in
  `highly-ranked-instructors.csv`, and `uiuc-tre-dataset.csv` stays at Summer 2025, so the pipeline reads the combined
  file. Its TRE rows match the old file exactly (127,880 rows, 0 differences, checked 2026-11-27).
- **D75.2 Each badge names its award.** `tre` keeps one label per term, now with `ISG FLEX Award` as a ranking. The
  badge says "Teaching award ×N" and lists each term's award, because the two awards are given on different surveys
  and shouldn't read as one.

## Winter session (2026-11-27, #269)

- **D76.1 Winter has an open source after all.** D28.4 left winter out for lack of one, but the Course Explorer API
  lists Winter 2027 (Dec 18, 2026 to Jan 15, 2027: 62 sections, 59 classes, all online) and Wade's mirror has every past
  winter. `pipeline/fetch.py` adds `2024-wi` to `2027-wi` to `HISTORY_TERMS`, and `winter.json` is built by the same
  code as `summer.json` (`pipeline/summer.py`, `season="wi"`).
- **D76.2 The coming winter from the API, slowly.** Wade mirrors a winter only after it's over, so `WINTER_TERM` is
  read from the API even though the nightly build uses the mirror (`SOURCE=csv`, D11.3): one request at a time and not
  from the crawl cache, about 90 pages (5 s on 2026-11-27). A failure leaves winter out of that build; it never stops
  it.
- **D76.3 "Winter only".** Offering patterns still count fall and spring. Winter adds ", plus winter" by D74.4, and a
  course with no fall or spring offering is "Winter only" (HIST 262, JS 262, IS 199) or "Summer and winter only"
  (`o` = `w` or `u,w`). The four-year plan says "Usually runs in winter only".
- **D76.4 Winter on the site the way summer is** (#270). The gen-ed finder's term row gets the coming winter between
  fall and spring (`?term=winter`, the same `SummerFinder` with `season="winter"`), course pages a Winter line next to
  the Summer one, and the search a winter badge and winter-only hits. Winter is one session, so its view has no
  session filter or column and says "Winter session". A winter that has ended isn't in the term row; course pages say
  it ran until the next one is listed. No new header tab (D73).

## The degree checklist in three steps (2026-11-28, #243)

- **D77.1 Three numbered steps.** 1 Your program, 2 What you've taken, 3 What's left, each an `h2` (`Step` in
  `web/components/DegreeChecklist.tsx`). The program's own headings moved down a level under them.
- **D77.2 One box, three tabs.** "Add what you've taken" replaces four blocks: Type a course, Paste your transcript,
  Exam scores (the AP, IB, ACT and SAT form with the score paste under it). The tabs follow the tablist pattern
  (arrow keys, Home and End), and only the open tab is on the page.
- **D77.3 Level and class standing live in step 1.** They were only in the schedule builder's About you. Both pages
  now use `AboutYouFields` and the same saved value (`illini-scheduler:about-you:v1`), so nothing saved is lost and
  setting it on either page sets it on both.
- **D77.4 What's left first.** In each catalog section, open requirements come first in catalog order and finished
  ones follow, one line each with their courses behind the expander.
- **D77.5 "Plan by term" after the requirements.** The four-year plan is closed until it has a course, so a new visitor
  sees the three steps first; a plan from a share link or saved earlier opens as before.

## What to buy, from text the University publishes (2026-11-27, #61)

- **D78.1 Two sources, rules only.** `pipeline/materials_text.py` reads Course Explorer section text and section
  information, and the official course pages in `data/course-pages.csv` (`*.illinois.edu` only, where `robots.txt`
  allows, cached 7 days, one request a second). Keyword rules like `exam_format.py`, no AI: every item keeps the
  sentence it came from (at most 160 characters), and nothing is added from a course title or a guess.
- **D78.2 `need` only when the text says it.** From the sentence ("required", "must", "need to", "recommended",
  "optional"), else from the page heading above it ("Required Materials", "Optional Materials"). A bare mention, such
  as "WebAssign homework is due every Friday", has no `need`. Day1Access has none either: the charge is printed, but
  students can opt out (go.illinois.edu/Day1Access).
- **D78.3 iClicker: one answer per page.** Remote only when the same line rules the app out ("not the phone app",
  "the app is not compatible"), app only when it rules remotes out, both as `choose-one` when it offers either, and
  `iclicker` (option not stated) otherwise; a specific answer from another page of the course replaces the unstated
  one. "Either the older iClicker+ or the newer iClicker 2" is two remotes, not a choice of option.
- **D78.4 Placement tests and other fees aren't purchases.** "An adequate ALEKS score" and math.illinois.edu/ALEKS are
  the placement exam. Lab fees and class materials fees charged to the tuition bill count; field trip, program,
  internship and ID verification fees don't.
- **D78.5 Free platforms are listed as free.** PrairieLearn, PrairieTest and Canvas get `price: "free"` when the text
  names them, as #61 asks, so a student can tell them apart from paid ones.
- **D78.6 The campus iClicker rules are quoted, not paraphrased.** `meta.json`'s `iclicker_notes` are five sentences
  from the campus guide (answers.illinois.edu/120820). The guide says the app is required in attendance-only courses,
  so we don't say such courses need nothing (#61's wording).
- **D78.7 Hand check.** 30 large courses (PHYS 100-214, CHEM 102-105, MATH 220-241, ECON 102 and 103, STAT 100 and
  107, PSYC 100, CS 107, 124, 128 and 173, RHET 105, ACCY 201 and 202, MCB 150, IB 150), Fall 2026 and Spring 2027: 55
  items, 54 right against their source. The one doubtful item is PHYS 100's "recommended" textbook: the page says
  there's no physical textbook and any introductory one is a good reference.

## A contributor's new login keeps their place on the locked list (2026-11-28)

- **D79.1 Same person, new account.** ishaanman7898 now works as ishaanmanoor. The login is swapped in
  `.github/pr-command-users.txt`, `tools/test_rulesets.py` and CODEOWNERS. Nobody is added: the list still holds the
  five contributors of D72.1, and the 48 issues assigned to the old login are assigned to the new one.

## The first Dependabot updates (2026-11-28, #279)

- **D80.1 PostCSS through an override, not Next 16.** Next 15.5.29, the newest Next 15, bundles PostCSS 8.4.31, which
  has four advisories (GHSA-qx2v-qp2m-jg93, GHSA-6g55-p6wh-862q, GHSA-fxqj-rqcc-2cmp, GHSA-r28c-9q8g-f849). npm's fix
  is Next 16, a major update. `web/package.json`'s `overrides` makes Next use our own PostCSS (8.5.33) instead:
  `npm audit` finds nothing, and the build, unit tests and lint pass. Remove the override once Next ships a fixed
  PostCSS.
- **D80.2 `@types/node` stays on 22.x.** Dependabot proposed 26, but CI, the Pages build and the API run Node 22, and
  types for a newer Node let code use what Node 22 doesn't have. It's 22.20.7, and Dependabot skips its majors.
- **D80.3 TypeScript stays on 5.9.3.** TypeScript 7 doesn't work with typescript-eslint 8.74 (through
  `eslint-config-next`), which needs below 6.1. `web/`, `mcp/` and `api/` share `web/lib`, so all three stay on the same
  version. Dependabot skips TypeScript majors until the linter supports them.
- **D80.4 Vitest 5 uses Oxc for JSX.** Vite 8 no longer reads `esbuild` options, so `web/vitest.config.ts` sets
  `oxc.jsx.runtime: "automatic"` (`tsconfig.json` keeps `jsx: "preserve"` for Next).

## API limits a caller can't sidestep (2026-11-29, #275)

- **D81.1 The limit is keyed on the connection.** `caller()` in `api/src/index.ts` reads `CF-Connecting-IP`, which
  Supabase sets on every request, then `X-Real-IP`. The first `X-Forwarded-For` entry is whatever the caller sent, so a
  script could send a new one each time and never be limited.
- **D81.2 A full limiter drops its quietest addresses.** At 10,000 addresses `memoryLimiter` drops expired entries, then
  the half with the fewest requests in one sorted pass. It used to clear everything, so 10,000 made-up addresses reset
  every real caller's count.
- **D81.3 Bodies are capped by the bytes read.** The `Content-Length` check stays as a quick answer, but the body is
  read through a reader that stops at 20,000 bytes, because a chunked request has no `Content-Length`.

## The shared github.io origin (2026-11-29, #276)

- **D82.1 Disclose now, a domain later.** The site's `localStorage` (My courses, About you, where a student lives,
  plans, watches) belongs to the origin `https://illini-scheduler.github.io`, which every Pages site of that account
  shares, and a user site at the account's root could also register a service worker for the whole origin. A custom
  domain fixes it but costs money each year and needs the owner to buy it and set DNS, so for now the privacy page says
  so, LIMITATIONS lists it, and README asks that no other Pages site is published from the account. #276 stays open
  for the domain.

## The alert server's subscription checks (2026-11-29, #277)

- **D83.1 Only browsers' push services.** The alert server POSTs to each subscription's `endpoint`, so
  `checkSubscription` (`api/src/subscriptions.ts`) accepts only `https` URLs on `fcm.googleapis.com`,
  `updates.push.services.mozilla.com`, `*.push.apple.com` and `*.notify.windows.com`, each taken from its maker's
  documentation. A browser that adds a new push service will be refused until it's added here.
- **D83.2 40 sections a subscription.** The same number as `MAX_WATCH` in `web/lib/watch.ts`, since alerts are only
  for watched sections. CRNs are five digits, as every CRN in the data is (24,373 in Fall 2026 and Spring 2027).
- **D83.3 Written before the server.** The server (#91) isn't built; the checks are a tested module it imports, and
  docs/PUSH.md lists what it must also do (the API's rate limit, no redirects when sending).

## A Reviews tab, with drafts until reviews can be posted (2026-11-29, #128)

- **D84.1 A fifth header tab.** DESIGN Part 5 rule 6 held the header to four tabs and sent new pages to the footer.
  Reviews is a tab instead, `/reviews/` (`web/lib/nav.ts`), so students find where to write one; the rule now says five.
  Five tabs fit the strip from 1024px, with 17px to spare (checked on the fixtures build).
- **D84.2 Drafts only, in the browser.** There's no review server yet (#89, #132), and nothing a student types may leave
  the browser without one. "Save draft" keeps the review in `illini-scheduler:reviews:v1` (`web/lib/reviews.ts`, listed
  on the privacy page), one per course and term, the same limit posted reviews will have. Up to 50 drafts.
- **D84.3 Provisional questions.** The form asks the course, the term (the current term and the eight before it),
  hours a week spent on the class with lectures (0 to 40), whether it's for your major, whether attendance is
  required, difficulty (1 to 5), whether you'd take it again, and an optional comment of up to 1,000 characters,
  mostly from #131's list. #131 decides the final questions before posting opens; drafts in the old shape are dropped
  then.
- **D84.5 Tags for the professor.** Up to 5 of 14 fixed tags (`TAGS` in `web/lib/reviews.ts`), 7 good in green and 7
  bad in red, all about the teaching, never the person. Picked tags move to the top of the review box, and a saved
  review shows them first, good before bad, so a reader gets the gist without reading the comment. Fixed tags, not
  free text, so nothing personal gets in through them.
- **D84.6 The course box is a dropdown.** It uses the site's search (`courseOptions`, which calls `search()` in
  `web/lib/search.ts`): a subject ("CS") lists all its courses by number, "CS 1" narrows to 100-level, and words find
  courses by title. Up to 400 options, in a list that scrolls inside the box.
- **D84.7 One screen at 1280px.** The form is two columns (questions left, tags and comment right) and fits a
  1280 by 800 window down to Save draft; `reviews.spec.ts` checks it. Drafts sit below.
- **D84.4 The course code is checked against search.json**, as the degree checklist's "Add a course" does, so a review
  is always for a course this site has. `/reviews/?course=CS124` starts the form on a course.
- **D84.8 Find reviews first, next to Write a review.** The page opens on both options side by side. Find reviews goes
  class, then professor, then their reviews; the class and professor are in the link
  (`/reviews/?course=CS124&prof=challen|geoffrey`), and Back returns to the step before. `?write=1` opens the form,
  with the class and professor filled in when they're in the link.
- **D84.9 Professors from the course file.** The list is everyone in `course/<S>/<N>.json`'s `instructors`
  (`courseProfs`): those teaching a coming term first, newest term first, then by the last term they taught it.
- **D84.10 A professor's reviews by source, kept apart.** Ours (none until posting opens), your own drafts for that
  class and professor, then Rate My Professors: the course page's meters and only this class's written reviews, or
  their other classes' marked as such (`rmpReviewsFor`, moved from `ProfessorLedger.tsx` to `web/lib/reviews.ts` so both
  pages use it).
- **D84.11 Drafts name the professor.** The form's Professor was optional ("Not saying"; required since D134.7) and lists the class's
  professors. A draft keeps the key and the name (`prof`, `profName`); drafts saved before this read as no professor.

## The Supabase project and its keys (2026-11-29, #310)

- **D85.1 One project, owned by a maintainer.** The project is `ttmnndoukapuazzqyxhi` on Supabase's free plan, created
  and owned by the maintainer ishaanmanoor. It holds the API (#247) and, later, the database and sign-in (#149). Another
  maintainer gets access as a member of its Supabase organization, not by sharing a login.
- **D85.2 Public keys in the repository, the rest never.** The project URL and the publishable (anon) key only allow
  what row-level security allows, so they can be committed, as the push public key is (#91). The service-role key, the
  database password and personal access tokens live only in Supabase and in Actions secrets, which only a repository
  admin can add.

## Where posted reviews are kept (2026-11-30, #318)

- **D86.1 A private schema, read through views.** Reviews are in `private.reviews`, which the REST API doesn't serve and
  the public key has no access to, not in `public` with row-level security policies. A policy that let the public
  read approved rows would let anyone count a course's reviews below the 5-review threshold (#131) or ask for the
  `reviewer` column; the views `course_reviews` and `course_review_summaries` show only courses with 5 or more approved
  reviews and only the review's answers. They run with their owner's rights on purpose, so Supabase's advisor flags
  them as security definer views.
- **D86.2 A keyed hash, not the address.** `reviewer` is HMAC-SHA256 of the address with a key kept as a function
  secret. It's enough for one review per student, course and term; without the key, a list of `@illinois.edu`
  addresses can't be hashed to find who wrote what. How the address is checked without storing it is #131's call.
- **D86.3 The form's limits in the database.** Hours 0 to 40, difficulty 1 to 5, attendance, up to 5 of the 14 tags,
  each once, and a comment of up to 1,000 characters are check constraints, so a bug in the API can't store what the
  form wouldn't accept. When #131 changes the questions or tags, a migration changes them here too.
- **D86.4 Posted reviews show no time.** The views give no `created_at`, and a review's `id` there is a random
  `public_id`, not the table's counter, which would give away the order reviews were posted in. Rows are sorted by
  that random id.
- **D86.5 Five a term, not only five a course.** A course with 5 approved reviews could still have just one from a
  small summer class, and showing its term would point to the student. `course_reviews` gives a course's terms only
  when every term its reviews are from has 5 approved reviews; otherwise `term` is null on all of them. Hiding only the
  small term's would still point to it, since every other review would show its term.

## The repository moves into an organization (2026-11-29)

- **D87.1 Why.** The owner moved the repository from the `kamransingri` account into a new, free GitHub organization,
  `illini-scheduler`, and made the five collaborators admins of the repository (members of the organization, not its
  owners). An organization also lets repository rules give the GitHub Actions app a bypass, which a personal account
  can't (#146), so `main` can be protected without stopping the nightly data commit and release tags.
- **D87.2 New addresses.** The site is `https://illini-scheduler.github.io/illini-scheduler/` and the repository is
  `github.com/illini-scheduler/illini-scheduler`. GitHub redirects the old repository links, but not the old Pages
  address, so every place that names it (the Cloudflare build's `DATA_URL`, the MCP package's `SITE_URL`, the API, the
  pipeline's links and feeds, the docs and tests) was changed in the same pull request. The Cloudflare copy
  (`illini-scheduler.kamransingri.workers.dev`) keeps its address: it belongs to the Cloudflare account, not GitHub.
- **D87.3 Saved data doesn't follow.** What the site saves lives in the browser per origin, so schedules, plans and My
  courses saved on `kamransingri.github.io` don't appear on `illini-scheduler.github.io`. A share link carries them
  over. The shared-origin rule (D82) now applies to the organization: no other GitHub Pages site in it, and no
  `illini-scheduler.github.io` repository.

## No Cloudflare (2026-11-30, #245, #333)

- **D88.1 GitHub Pages is the one site.** A second copy ran on Cloudflare's free plan
  (`illini-scheduler.kamransingri.workers.dev`) to compare its speed with GitHub Pages (#184, #189). The difference
  wasn't big enough to matter, and two hosts meant a second build, a second deploy job and a second set of docs on
  every change. The `cloudflare` job in `pages.yml`, `web/wrangler.jsonc`, `web/scripts/cloudflare-build.mjs`, the
  `wrangler` dependency, `NEXT_PUBLIC_DATA_URL` and docs/CLOUDFLARE.md are gone, and so are the `CLOUDFLARE_*` secrets.
- **D88.2 What fitting its limits left behind stays.** Cloudflare takes at most 20,000 files a deploy and the build
  was about 21,900, so the daily seat files moved to their own branch (#180), committed screenshots went (#181), unused
  files were cleaned out (#182) and history was rewritten once (#183): a fresh clone went from about 44 MB to under 9 MB.
- **D88.3 The backend isn't on Cloudflare either.** The API, the database and the jobs planned for Workers run on
  Supabase (docs/BACKEND.md, D85).

## No more /no-checks-main (2026-11-30, #146)

- **D89.1 Removed.** `/no-checks-main` (D71.1, D72.2) merged a pull request through the API with the workflow's token,
  which the `main` ruleset let past as its bypass actor. In the organization, GitHub refuses the GitHub Actions app as
  a bypass actor, so with the rulesets on (#146) it couldn't merge anyway, and keeping it would have meant a GitHub App
  just for it. Pull requests merge once `test`, `versions` and `e2e` pass and someone approves. `/no-checks-pr` stays:
  it only labels the pull request and re-runs its CI. Commenting `/no-checks-main` now gets an answer saying so.


## The MCP package on GitHub Packages (2026-11-30, #167)

- **D90.1 Published there too, with no secret.** `release.yml` publishes each release's MCP package to GitHub's npm
  registry with the workflow's own token (`packages: write`), so it needs no `NPM_TOKEN` and no npm account. GitHub
  only takes scoped names, so it's `@illini-scheduler/illini-scheduler-mcp`; the workflow renames only its throwaway
  copy of the tagged commit, and `mcp/package.json` keeps `illini-scheduler-mcp` for npm.
- **D90.2 It doesn't replace the release link or npm.** GitHub asks for a token to install any package from its npm
  registry, public or not, so `npx -y @illini-scheduler/illini-scheduler-mcp` only works after adding a token to
  `~/.npmrc`. The setup guide keeps the release link first, and #167 (npm, `npx -y illini-scheduler-mcp`) stays the way
  to get updates without a token.

## The main ruleset is on, without the bots (2026-11-30, #146)

- **D91.1 On now, with no bypass.** `main` had no rules after the move to the organization. `.github/rulesets/main.json`
  is now enforced, minus its one bypass actor: GitHub refuses the GitHub Actions app (15368) as a bypass actor in an
  organization's repository rulesets. Nobody, admins included, can push to `main`, force-push or delete it; changes
  need a pull request with `test`, `versions` and `e2e` passing.
- **D91.2 What stops.** The nightly `data: nightly refresh` commit (`data/unmatched.csv`, `data/snapshot/meta.json`,
  the last step of `pages.yml`) can't push, and the manual `fetch-data.yml` can't commit fixtures to `main`. The step
  is `continue-on-error`, so the site still builds and deploys every night with fresh data. Both come back when a
  GitHub App the organization owns is the bypass actor (#346).
- **D91.3 The tag ruleset waits.** `tools.release publish` pushes the `v*` tag with the workflow's token, so
  `version-tags.json` without its bypass would stop every release. It goes on together with the App.
- The ruleset files keep the bypass actor (`tools/test_rulesets.py` checks it): they describe where we're going, and
  CONTRIBUTING.md says what's applied.
- **D91.4 No required approval.** The same day, the maintainers dropped the one approving review the ruleset asked
  for: with five maintainers and every push dismissing an approval, merges kept waiting on a second person for
  changes CI had already checked. A pull request and passing `test`, `versions` and `e2e` are still required, and
  GitHub still asks the code owners (`.github/CODEOWNERS`) to review. A review is welcome, not required.
## The old address forwards, with what was saved there (2026-11-30, #334)

- **D92.1 On the owner's own site, not a new repository.** GitHub doesn't redirect Pages after a move, so
  `kamransingri.github.io/illini-scheduler/` answered 404. The issue asked for a new `kamransingri/illini-scheduler`
  repository with Pages, but a repository with that name ends GitHub's redirect from the moved one (D87.2): old
  clones' remotes, links to issues and releases, and AI apps set up with the old release link
  (`github.com/kamransingri/illini-scheduler/releases/latest/download/illini-scheduler-mcp.tgz`, in mcp/README.md
  before the move) would all break. The owner's site, `kamransingri/kamransingri.github.io`, is the same origin and
  its `404.html` already answers every old path, so the redirect is a script at the top of that page that only acts on
  `/illini-scheduler` paths. Its source is `tools/old-address.js`; `web/tests/unit/oldsite.test.ts` runs it.
- **D92.2 In the fragment, until 2027-06-01.** The script sends the visitor to the same path, query and fragment here,
  and adds `#old-site=` with the saved keys (base64url JSON, the link's own fragment inside), which browsers never send
  to a server. From 2027-06-01 it only redirects: the date is in the script, so nobody has to remember. This replaces
  D87.3's "a share link carries them over" as the way saved data moves.
- **D92.3 Asked once, and nothing saved here is replaced.** `OldSiteImport` puts the link's own fragment back at once
  (so `#crn-...` and `#prof-...` links still work) and asks only when something would change. A key that holds
  something here is left alone. The schedule's three keys (courses, must-haves, plans) move together: when the
  schedule here has no courses, all three come over, replacing at most the empty "Plan A" a first visit saves;
  otherwise the old plans with courses are added to the list without opening one, skipping a plan with the same
  courses and must-haves and stopping at 10. Writing them one key at a time would put old plans around new courses,
  and an old share link fills a plan here before the question is answered.
- **D92.4 Not seat alerts.** A push subscription belongs to the origin that made it, so the list of sections with
  alerts on can't work here. Watched sections come over; alerts are turned on again.
- **D92.5 Where it shows.** At the top of `main`, not as a toast: the question waits for an answer, and the builder's
  toasts use the bottom of the screen. An old share link to the builder can show the builder's link banner below it;
  both show once, so this is the one exception to DESIGN.md Part 5's one banner at a time.

## The site builds from the data repository's site-data branch (2026-11-30, #337)

- **D93.1 One-commit branch, replaced only after checks.** illini-scheduler/data's `nightly.yml` (09:00 UTC) refreshes
  every source, runs its lint and tests, checks `docs/API.md` against the export and that it has at least 95% of the
  courses the site serves now (`tools/check_export.py`), and only then force-pushes `web/public/data/` as the one
  commit on `site-data`. A failed source leaves yesterday's data in place instead of a half-empty site.
- **D93.2 This repository downloads it.** `pages.yml` and the `e2e` job in `ci.yml` run `tools/site-data.sh` instead of
  the pipeline, so they don't need the cached `data/illini.db` any more. The site's nightly run moved to 10:00 UTC, an
  hour after the data's; no token links the two repositories yet (#333). The `[refresh data]` switch is gone.
- **D93.3 What a pipeline change loses here.** A pull request that changes `pipeline/` in this repository no longer gets
  browser tests against its own export; pipeline work happens in the data repository, and #339 removes the copy here.
  `make data` still runs the pipeline here until then; `make site-data` is the quick way to get today's data.
- **D93.4 Python still runs for the checks.** `make lint` and `make test` keep running ruff, mypy and pytest on the
  pipeline copy until #339; the data and the build use no Python.
## The Supabase project moves to the project account (2026-11-30, #346)

- **D94.1 A new project, not a transfer.** D85.1 put the project on a maintainer's own Supabase account. The project
  now belongs to the shared project account (#346): `gdohyixadwipbmeennlt`, made on that account's organization. Moving
  `ttmnndoukapuazzqyxhi` across with Supabase's project transfer didn't work for us, so the API, the MCP server over
  HTTP and the database were set up again on the new project, from `supabase/migrations/` and `api/`.
- **D94.2 What changed for callers.** The API and hosted MCP addresses moved to `https://gdohyixadwipbmeennlt.supabase.co/functions/v1/api`.
  They had only been announced under Unreleased, so no released version pointed at the old one. The old project
  holds no reviews (posting isn't open, #132) and can be deleted once nothing calls it.
- **D94.3 Keys.** The project URL and publishable key are public, as before (D85.2), and are in `keepalive.yml`. The
  access token, database password and any function secrets live only in Supabase and in Actions secrets, set by an
  admin with `gh secret set`.

## The source workflows move to the data repository (2026-11-30, #338)

- **D95.1 Every workflow that reads a source runs there.** `availability.yml`, `live-seats.yml`, `term-watch.yml`,
  `citl-watch.yml`, `data-check.yml`, `reddit.yml` and `fetch-data.yml` moved to illini-scheduler/data, with their
  schedules, next to `nightly.yml`. The `availability` and `live-seats` branches were copied there first. This
  repository runs no job that reads a data source.
- **D95.2 Issues open in the data repository.** The term, CITL and quarterly checks open their issues there, with the
  same labels: a workflow's own token can't open issues in another repository, and the work they ask for (a rollover,
  a CITL table, a source check) is data work now.
- **D95.3 `live.json` moves with `meta.json`.** The site reads the live feed's address from `meta.json` `live_url`,
  which the data repository's export now sets to its own `live-seats` branch, so the site follows at the next nightly
  run with no code change. This repository's old `live-seats` and `availability` branches stay, unwritten, until #339.
- **D95.4 Fixture refreshes become pull requests.** `fetch-data.yml` pushes to `data/refresh-fixtures` instead of
  committing to `main`, which only takes pull requests (D91).

## Find reviews lists only recent professors (2026-11-30, #357)

- **D96.1 Teaching it, or taught it in the last 3 years.** D84.9 listed everyone in the course file, back as far as the
  grade data goes: MATH 221 had 30 professors, 11 of them last teaching it between 2015 and 2024. `courseProfs` now
  keeps those teaching it this term or a coming one, and those whose last term is at most 9 terms (3 years of spring,
  summer and fall) before the current term (`recentSince`, Fall 2023 when it's Fall 2026). A student reviewing a
  class took it within about 3 years, and older professors' reviews say little about the class now. The list says
  who is in it.
- **D96.2 A named professor stays.** A link (`?prof=`) or a saved draft that names an older professor still lists
  them, so neither stops working. When the current term can't be read, everyone is listed.
- **D96.3 Terms in time order.** The list sorted terms as text, which put summer after fall in the same year; it now
  sorts them spring, summer, fall.
- **D96.4 A box to find a professor by name (#360).** Recent professors can still be many when they all teach the
  class now (LAS 101 lists 106, RHET 105 69). Above a list of more than 8 (`PROF_SEARCH_MIN`, about what the list shows
  at 1280px without scrolling), a search box keeps the names that contain what's typed, ignoring case, accents and
  punctuation (`matchProfs`), and says how many match. It empties when the class changes.
## The pipeline leaves the site's repository (2026-11-30, #339)

- **D97.1 What left.** `pipeline/`, `data/`, `fixtures/`, `requirements-reddit.txt`, `tools/api_docs.py`,
  `tools/availability-files.sh`, and the data-format docs (`DEGREE-DATA.md`, `AP-CREDIT.md`, `REDDIT.md`) are only in
  illini-scheduler/data now. `make data` here downloads `site-data`; `make test` and `make build` need no Python.
- **D97.2 `docs/API.md` stays here.** It's the public reference people find with the site, and it also documents the
  HTTP API. The data repository checks its export against this copy (from its `site/` checkout), so there's one file
  and a new field is documented here before the data change that adds it merges.
- **D97.3 The only Python left is the repo tools.** `tools/release.py` (versions; `pyproject.toml` keeps the site's
  version), `quick_test.py` and `test_rulesets.py`, run by `make lint-tools test-tools` in CI. The data repository has
  its own `pyproject.toml` and version.
- **D97.4 One shared fixture, two copies.** `fixtures/bundle-parity.json` holds section bundles the pipeline's export
  and the site's schedule generator must agree on (D13.22). The data repository keeps it in `fixtures/`, the site in
  `web/tests/unit/fixtures/`; a change to the cases goes into both.
- **D97.5 Issues.** Data issues open in the data repository (the Data template moved there). Open `data-pipeline`
  issues here weren't transferred: a transfer drops milestones and labels the other repository doesn't have.

## Course page: sections in a dropdown, no grades over time (2026-11-30)

- **D98.1 Sections start closed.** The section list (up to 40 rows before "Show all") pushed everything under it far
  down the page, and most students come for the professors. It now sits behind a **Show N sections** button
  (`Expandable`). A `#crn-12345` link, a `#sections` link and the **Sections** link in the "On this page" bar open it,
  so search by CRN still lands on the highlighted row. "Not offered" and the summer and winter lines stay visible.
- **D98.2 Grades over time is gone.** The per-term table (`GpaChart`) repeated what the all-time grade bar under
  Professors and each professor's row already show, so it was removed with its "Grades" link in the page bar.

## Posting reviews, anonymously (2026-11-30, #132)

- **D99.1 No email, no sign-in.** #132 planned a one-time link to an `@illinois.edu` address. The maintainer chose
  anonymous reviews instead. A link needs an email sender: Supabase's built-in one only sends to the project's own
  team, about 2 an hour, so students' addresses would need an outside SMTP account. It would also tie a review to an
  address, even hashed. Nothing proves the writer took the class, so moderation is the check (D99.4), and LIMITATIONS.md
  says so.
- **D99.2 A random ID per browser, hashed.** The browser makes 32 random bytes once (`reviewerId`, kept as
  `illini-scheduler:reviewer:v1`) and sends them with each review. The API stores HMAC-SHA256 of them keyed with
  `REVIEWER_HASH_KEY` in the existing `reviewer` column, so the one-per-course-and-term rule (D86.2) still holds per
  browser, and the stored hash can't be matched to a browser without the key. A cleared browser can post again; the
  limits below and moderation cover that.
- **D99.3 Limits.** 10 reviews an hour per address, counted in the function's memory (the address isn't stored), and
  10 a day per browser, counted by `post_review`. A review of a course or professor that isn't in the site's data is
  refused (400), using the same `postProblems` check the form uses.
- **D99.4 Moderation first, then the thresholds.** Every review is `pending` until approved in the dashboard (BACKEND.md,
  Moderating reviews). The 5-a-course and 5-a-term rules (D86) are unchanged. The professor a student picked is stored
  and shown only once that professor has 5 approved reviews of the course, for the same reason as terms: one review
  of a professor in a small class could point to the student.
- **D99.5 The API writes through a function.** `private` isn't served by the REST API, so the API calls
  `public.post_review(jsonb)`, a security definer function only the service role may run. It answers `duplicate`,
  `too_many` or `invalid` instead of raising, so the API can tell the student what happened without logging the review.
- **D99.6 The site keeps a copy.** A posted review stays in the browser, marked posted, so the student sees what they
  wrote. One that couldn't be posted stays unposted and can be posted later. Removing it from the browser doesn't
  delete the posted copy; a student asks in an issue (the privacy page says so).
- **D99.7 The secret is made by the deploy.** `api.yml` sets `REVIEWER_HASH_KEY` to `openssl rand -hex 32` only when
  the project doesn't have it, so no one has to paste a key, and an existing key is never replaced.

## Reviews: verified by Google sign-in, shown at once (2026-12-01, #132)

- **D100.1 Sign in with Google, at @illinois.edu.** Replaces D99's random browser ID, at the maintainer's request:
  reviews should come from students and go up without waiting. Illinois accounts can sign in to Google, so Supabase
  Auth's Google provider proves the address without sending email (D99.1's blocker). The API accepts only a confirmed
  address ending in `@illinois.edu` and refuses `uillinois.edu` and look-alikes.
- **D100.2 The address is hashed, the sign-in deleted.** `reviewer` is HMAC-SHA256 of the lower-case address (D86.2),
  so one student gets one review per course and term. After a post, or a refused address, the API deletes the Supabase
  Auth user, so the address isn't kept there; Supabase's sign-in logs may hold it for up to a day. Each sign-in posts
  one review.
- **D100.3 Shown at once, hidden by reports.** `post_review` saves a review as approved. Moderating every review would
  be picking which ones go up; reports catch the ones that break the rules instead. Reporting needs the same Illinois
  sign-in, and `report_review` counts each student once (a keyed hash in `review_reports.reporter`), so reports from
  three different students hide a review until a maintainer puts it back or deletes it; one person can't hide a
  review alone. Reports go through the API, 10 an hour per address, with one of four reasons (`REPORT_REASONS`). The 5-a-course, 5-a-term and 5-a-professor rules (D86, D99.4) stay.
- **D100.4 The token never leaves the page.** Supabase sends the student back with the token after the #, which never
  reaches a server; the page reads it, removes it from the address, posts the review named in `?post=`, and drops it.
  Until Google sign-in is turned on (BACKEND.md), Post review keeps the review and says posting opens soon.
- **D100.5 A report is confirmed after signing in.** The review and reason to report ride in the return address, so a
  crafted link could otherwise make someone who signs in report a review they never chose. The page asks "Report this
  review as ...?" and sends nothing until the reader confirms. Posting needs no such step: `?post=` only names one of
  the reader's own unposted reviews in their browser.

## Reviews: no 5-review threshold, and on course pages (2026-12-01, #132)

- **D101.1 Every review shows at once.** At the maintainer's request, `course_reviews` no longer waits for 5 approved
  reviews of a course, a term or a professor (D86.5, D99.4): every approved review shows with its term and professor,
  and `course_review_summaries` covers every course with one. The trade-off, written in LIMITATIONS.md: in a small
  class, one review with its term and professor may point to the student who wrote it. The view still never shows
  the reviewer, the status or when it was posted.
- **D101.2 On the course page.** Each course page has a Student reviews section under Professors
  (`components/course/StudentReviews.tsx`), reading the same view: up to 4 reviews, then Show all, with links to write
  one and to the Reviews page, where readers report a review (the report sign-in returns there).

## Find reviews notes professors who teach only restricted sections (2026-12-01, #371)

- **D102.1 Only restricted sections, while others are open.** A professor is marked for a term when every primary
  section they teach (`component` "primary") has a "Restricted to" or "Not intended for" sentence
  (`parseRestrictions`, D38) and another primary section of the class has none (`restrictedTerms` in
  `web/lib/reviews.ts`). In this term's data that is 240 classes, from MATH 231 EL1 and EL2 (new engineering
  freshmen) to STAT 578's online MCS-DS section. When every primary section is restricted, the restriction applies to
  everyone who takes the class, so nothing is said.
- **D102.2 Quoted, not summarized.** The list adds the section codes ("restricted sections EL1 and EL2"), and the
  professor's reviews start with Course Explorer's sentences word for word, with the term, and a line saying their
  reviews may come mostly from those students. A sentence Course Explorer cuts short stays cut short.
- **D102.3 Current terms only.** The course file holds this term's and the coming term's sections, so a professor
  who isn't teaching the class now gets no note.

## The rules for posting a review (2026-12-01, #131)

- **D103.1 One list, on the terms page.** The rules are under Course reviews on `/terms/#reviews`, and the review
  form links to them next to Post review. Who can post and what's shown repeat D100 and D101, so a student reads them
  before signing in, not only in this file.
- **D103.2 What isn't allowed follows the report reasons.** Personal attacks, slurs and threats; naming or describing
  another student or a TA; contact details; spam or a course you didn't take; anything not about the course. Each one
  maps to a reason in `REPORT_REASONS`, so a reader can report what the rules forbid.
- **D103.3 Taking a review down.** A professor, or anyone a review names, reports it or emails the project address
  from the review's "Ask for removal" link (#394, D113). Before #394 the only way without a sign-in was a GitHub
  issue, the path a student used to delete their own review (D99.6) before Your data (#379) let them do it themselves.
  Maintainers may hide or delete a review that breaks the rules without a report (BACKEND.md, Moderating reviews).
- **D103.4 The small-class warning.** D101.1 shows the term and professor on every review, so the rules tell the
  student to leave out anything only they would know.

## Reviews refuse contact details, and leave slurs to reports (2026-12-01, #134)

- **D104.1 Contact details are refused, not held.** #134 planned automatic holds for slurs, phone numbers and email
  addresses. Reviews show at once (D100.3), so a hold would mean a maintainer picks which go up. Refusing is clearer:
  `contactProblem` in `web/lib/reviews.ts` finds an email address or a US phone number written with separators
  (217-555-0123, (217) 555-0123, 217.555.0123, +1 217 555 0123), the form says "Take the email address out of your
  comment" before signing in, and the API answers 400 with the same words, so neither reaches the database.
- **D104.2 Ten digits in a row aren't a phone number.** A bare `0134685997` is as likely an ISBN-10 as a phone number,
  so only numbers with separators count. Course codes, CRNs, scores, years, times and hyphenated ISBN-13s pass
  (`web/tests/unit/reviews.test.ts`). An address spelled out ("at illinois dot edu") isn't caught (LIMITATIONS.md).
- **D104.3 No slur list.** A word list blocks quotes and reclaimed or academic uses, misses misspellings, and would put
  the list itself in the repository. Slurs are a "Personal attack" report (`REPORT_REASONS`): three reports hide the
  review, and a maintainer deletes it (BACKEND.md, Moderating reviews).
- **D104.4 Moderation stays in SQL.** #134's moderation page would need a maintainer sign-in on the site; the
  dashboard's SQL editor already shows hidden reviews with their reasons and puts them back or deletes them, as the
  project's owner. Report, hide and put back are tested in `supabase/tests/database/reviews.test.sql` and
  `api/test/reviews.test.ts`.

## Your data: a sign-in kept until sign-out, and your rows as stored (2026-12-01, #378)

- **D105.1 One sign-in, several requests.** D100.2 deletes the sign-in after each post or report. To show a student
  that they're signed in, list their rows and let them delete some, `GET /v1/me` and the `DELETE /v1/me` endpoints
  keep it. `POST /v1/me/signout` deletes it at once, and `private.forget_old_sign_ins()` runs every hour (pg_cron, at
  17 past) and deletes every Supabase Auth user whose last sign-in is more than two hours old. So an address is kept in
  Supabase Auth for two hours at most, where before it was gone after one request. Posting and reporting keep it too
  (#379), so a student signs in once per visit; an address that isn't @illinois.edu is still deleted at once.
- **D105.2 Rows as stored, not a summary.** `public.my_rows` returns every column of the student's rows with
  `to_jsonb`, including `reviewer`, `status` and `created_at`, and both tables' column names from
  `information_schema`. A student can check for themselves that the hash is all that links a row to them and that
  there's no column for a name or an address, rather than take the privacy page's word for it.
- **D105.3 Found by the hash, never by the address.** The API computes the keyed hash from the sign-in and passes only
  that to `my_rows` and `delete_my_rows` (service role only), so they can't be pointed at another student's rows
  without that student's sign-in. `delete_my_rows` with no id also deletes the student's reports; other students'
  reports of a deleted review go with it (on delete cascade).
- **D105.4 Deleting leaves a note.** Without one, deleting would reset the 10-a-day limit (post, delete, post again)
  and let a review that reports hid come straight back. `delete_my_rows` writes a row to `private.review_deletions` per
  deleted review: the hash, course, term, whether it was hidden and when, and nothing it said. `post_review` counts
  the last day's notes toward the limit and answers `duplicate` for a course and term whose review was hidden. Notes of
  reviews that weren't hidden go after a day (the hourly job); notes of hidden ones stay until a maintainer clears
  them (#380). The student sees their notes in `GET /v1/me`, so "delete everything" is honest about what's left.
- **D105.5 Only a sign-in this tab started.** Once a sign-in is kept for the tab (#379), a link ending in
  `#access_token=` with someone else's token would sign the reader in as them, and their next review would be posted,
  and readable, under that account. `signInUrl` adds a random check to the address Supabase returns to (`?signin=`)
  and keeps it in sessionStorage (`illini-scheduler:sign-in-check:v1`); `takeSignIn` takes a token only with the same
  check, once, and otherwise says to sign in again.
- **D105.5 Every user is a review sign-in.** The hourly job deletes all users past two hours because the project has
  no other kind (D100.2). Accounts (#151) would need it to skip them.

## Reviews: bare phone numbers, spelled-out addresses, and curse words starred out (2026-12-01, #376)

- **D106.1 Ten digits count when they can't be an ISBN-10.** D104.2 let `2175550123` through because ten digits in a
  row may be an ISBN-10. `contactProblem` now refuses ten digits (or `+1` and ten) when they are shaped like a US
  number (area code and exchange start 2 to 9) and fail the ISBN-10 checksum (`isIsbn10`). About 1 in 11 phone numbers
  is also a valid ISBN-10 and still gets through; a book number that starts with 0 or 1 never looks like a phone.
- **D106.2 Spelled-out addresses.** `[at]`, `(at)` or `{at}` before a domain is refused. A plain "at" is refused only
  with a spelled "dot" ending in edu, com, org, net, gov, io or us ("netid at illinois dot edu"), or before a mail
  domain on its own ("netid at illinois.edu", gmail.com and four others), so "look at courses.illinois.edu" passes.
  Both run in the form and the API, as D104.1.
- **D106.3 Curse words and slurs are starred out, not refused.** Every review still posts at once (D100.3). Replaces
  D104.3: `filterComment` in `web/lib/wordfilter.ts` stars out curse words keeping the first two letters and the last
  ("sh*t", "fu****g") and slurs keeping only the first letter, in the form (which says so under the comment) and again
  in the API before saving, so the database never holds the word. The curse words are Google's list as
  coffee-and-fun/google-profanity-words keeps it (962 entries, MIT, `web/lib/google-profanity-words.ts`, pinned to one
  commit), plus ours, minus `ALLOWED`: about 120 words and 35 phrases that are ordinary in a course review (anatomy,
  "sex", "rape", "Nazi", "Wang", "sucks", "hell", "tied up", "make me come"). That list doesn't say which words are
  slurs, so the slurs are our own list (about 120). The lists are in the repository, so the form can show what will
  post before sign-in; both are ROT13-encoded so the files don't read as a list of slurs.
  Matching is by whole word after lower case, accents and look-alike digits ("sh1t"), letters stretched three or more
  times ("shiiit"), a few roots that can start a longer word ("fucking", "shitty") and three that are caught anywhere
  in one ("clusterfuck"). Words with an everyday meaning ("Moby Dick", "poof", "cracker") and words that only start
  like one ("assignment", "Dickinson", "Scunthorpe") are left alone. A misspelling the list doesn't have gets
  through and is left to reports. A secret list the API checks alone was turned down: the student would find out
  only after signing in, and a refused review is lost work for a word that starring handles.

## Reviews: posted at once, and a person checks every report (2026-12-01, #383)

- **D107.1 One report is enough to queue.** Reviews still post approved at once (D100.3), and three reports from
  different students still hide one, so one person can't hide a review alone. But every reported review now waits in
  a queue until a maintainer decides: approve, hide or delete (`public.decide_review`). A report is checked when that
  decision is made (`review_reports.checked_at`). Only unchecked reports count toward the three, so a review a
  maintainer put back needs three new reports to hide again, and the students who reported it can't report it twice.
- **D107.2 Every decision is kept.** `private.review_decisions` records the review, its course and term, the decision,
  the reason, the maintainer's name and how many reports it checked, and stays after the review is deleted. It holds no
  comment and no hash. Deleting also leaves a hidden-review note in `private.review_deletions` (D105.4), so the
  student can't post that course and term again.
- **D107.3 Told by a count in a public issue.** `review-checks.yml` asks the database twice a day for
  `public.unchecked_report_count()` through the Supabase Management API, with the access token the deploy job already
  has, and keeps one issue ("Reviews waiting for a check: 3") open while any wait, closing it at zero. The repository
  is public, so the issue holds only the number. The target is every report checked within 2 days, by every
  contributor with access to the Supabase project (docs/BACKEND.md, Moderating reviews).
- **D107.4 A slur queues a review by itself.** When the filter stars out a slur (D106.3), the API marks the review
  `flagged` and `post_review` adds a report from the site itself (no reporter, reason "Slur starred out
  automatically"). The review still shows, starred, but a maintainer sees it without waiting for a student to report
  it. Curse words alone don't queue a review. The client can't set `flagged`: `checkReview` keeps only known fields.
- **D107.5 Decisions in SQL, not through an AI tool.** A moderators-only MCP endpoint, so a maintainer could check the
  queue from Claude, was built and taken out: it would have sent reported reviews to Anthropic, needed a token per
  maintainer, and let review text try to instruct the AI. A maintainer runs `public.reported_reviews()` and
  `public.decide_review` in the SQL editor instead.

## A sign-in page, and more than one provider (2026-12-01, #390)

- **D108.1 One page for signing in.** The header's Sign in opens `/sign-in/?back=<path>`, which explains what signing
  in is for and has a "Sign in with ..." button per provider (`PROVIDERS`); one Supabase doesn't report as on
  (`signInProviders`, from `GET /auth/v1/settings`) shows greyed out as "Coming soon", so students know it's planned. The provider returns to the sign-in page, which keeps the sign-in for the tab and goes
  back to the path. Before, it opened the Your data page, which isn't what a student signing in to post expects.
- **D108.2 Straight to the provider when there's only one.** Post review, Report and Your data call `beginSignIn`:
  with one provider on, it goes straight there and back to the same page, as before, so posting doesn't gain a
  click; with two, it opens the sign-in page with `?next=<that page>`, and the provider returns straight to it.
  `safeReturn` only accepts a path or an address on the site, so the page can't send anyone elsewhere.
- **D108.3 Microsoft as well as Google.** Illinois accounts are Microsoft 365 accounts too, and some students only
  use those. Supabase's `azure` provider asks for the `email` scope (`signInUrl`). Either way the API sees the same
  @illinois.edu address, so a student gets the same keyed hash, one review per course and term, whichever they use.
  Setting it up is in docs/BACKEND.md; the button shows once it's on, with no code change.
- **D108.4 Only the university's Microsoft directory.** Anyone can make a Microsoft (Entra) directory and give an
  account any address, including someone's @illinois.edu one, so a Microsoft sign-in from "any organization" doesn't
  prove a student. Supabase's Azure tenant URL is the university's directory (`44467e6f-462c-4ea2-823f-7800de5434e3`,
  from `login.microsoftonline.com/illinois.edu`), and the API checks again: `fromIllinoisTenant` refuses a user whose
  Microsoft identity has another tenant in its `tid` or issuer, or none. Google sign-ins aren't affected: Google only
  gives an @illinois.edu address to accounts the university manages.
- **D108.5 Returning only to this site.** `safeReturn` resolves `back` and `next` against the site's origin, refuses
  backslashes and control characters (a browser reads `/\evil.test` as another site), and hands back only the
  resolved path or an address on the site.

## A second major in the degree checklist (2026-12-04, #400)

- **D109.1 A second major is a second program, checked the same way.** `MyState.major2` (link parameter `p2`) holds it;
  its ticked groups use the same `<program>--<group>` form as a minor's, and its file loads and evaluates through the
  minors' code. It can't be the first major, and picking it as the first major empties the second slot.
- **D109.2 Shared courses are counted twice and listed.** A course that fills a requirement in both majors counts in
  both, and a note names it and sends the student to an advisor: the catalog has no rule we can read for sharing
  between two majors (#18, the same call as two minors).
- **D109.3 A minor's distinct-from-major rule uses both majors.** A course either major uses counts as used by "the
  major" in `overlapChecks`: the stricter reading, since the catalog's wording names one major.
- **D109.4 Not yet in the schedule builder.** Its "Restricted to students in ..." checks and the four-year plan read the
  first major only; LIMITATIONS says so.

## Getting there: bike times, and no driving (2026-12-02, #392)

- **D110.1 Bike times from the walking estimate.** #392 asked for commute times by walking, biking, driving and bus.
  Walking and one-bus trips with the stop and route were already in Getting there (D50). A trip now also gives its
  time by bike: the same straight-line distance times 1.3 (D50.4), at 250 meters a minute (15 km/h, an easy pace on
  campus streets), plus 2 minutes to lock and unlock at a rack (`bikeMinutes`, `BIKE_M_PER_MIN`, `BIKE_PARK`).
- **D110.2 Only for longer trips.** The bike line shows on trips of 8 minutes' walk or more (`BIKE_FROM`), where it
  saves real time; shorter ones would only add noise. Between classes that walking won't make, it says whether the
  bike does.
- **D110.3 No driving.** Driving times would mostly be finding parking, which on campus needs a permit or a paid
  spot, and the site has no parking data. LIMITATIONS.md says so. The map's lines stay straight (D50); routing along
  streets and paths would need a routing service.

## Rating professors: from the reviews, not a second form (2026-12-02, #155)

- **D111.1 No separate professor questions.** #155 planned its own questions about the professor (clear
  explanations, help outside class, fair grading). Since #131 and #357 the review form already asks for the
  professor, would you take it again, difficulty, hours a week and up to 5 green or red tags about the professor's
  teaching (clear lectures, fair grading, helpful office hours...). A second set of questions would ask the same
  things twice, so a professor's rating is the reviews that name them. No migration: `course_reviews` already
  has `professor`.
- **D111.2 On the professor's panel, per course.** A course page's professor details start with "Students on this
  site" (`HereSummary`, `profSummary`): % would take again, average difficulty and hours, and the 3 tags picked most,
  from the course's reviews that name that professor. It stays apart from Rate My Professors, under its own heading.
  No threshold, as D101 decided for reviews. Not in the collapsed row: the row's columns are RMP's, and a few
  reviews would sit beside hundreds of ratings as if they weighed the same.

## Catalog restrictions as prerequisites (2026-12-04, #401)

- **D112.1 Standing is a prerequisite.** "Junior standing", "Senior standing or higher", "Restricted to students with
  Sophomore, Junior, or Senior class standing" and the like become a `restrict` node in the prerequisite tree
  (`lib/prereq.ts`), read with `readStandings` ("or above" runs to graduate). Words after a standing ("senior standing
  in an engineering major") stay "can't tell" beside it, so a junior is told no and a senior can't tell.
- **D112.2 From step 1's class standing, not hours.** #401 suggested working standing out from the hours in My
  courses. The thresholds would have to be written from memory, which the data rules forbid, and the student already
  picks a standing in step 1 (About you, shared with the schedule builder). Without one, the line says "can't tell:
  needs ... (set your class standing in step 1)".
- **D112.3 Other "Restricted to" sentences only when fully read.** The section reader (`lib/restrictions.ts`, D38)
  reads departments, `major(s)`, colleges and levels the way Course Explorer writes them, checked with its `judge`
  against the major picked. The catalog's own phrasing ("Art and Design majors", "BFA Theatre concentration in
  Acting", a mix with approval) is still left out, as before: wrong is worse than missing (D49). Of 1,988 courses
  with a prerequisite sentence, 189 now carry a standing or restriction rule (183 standing, 6 major, 1 department).
- **D112.4 Not met names only what fails.** "Prerequisites not met: needs Senior class standing", not the parts the
  site can't tell as well.
- **D112.5 The hand-labelled samples.** 12 of the 150 labels (D49.5) said "?" or nothing for a standing the reader
  now reads; they were relabelled to the new reading, and the scores are unchanged (100: none wrong; 50: one stricter).
- **D112.6 The section reader too.** It now also reads "Junior, Senior, or Graduate class standing" without "students
  with", and "Sophomore or above", so the schedule builder's About you checks those sections as well.

## Asking for a review to come down by email (2026-12-04, #394)

- **D113.1 One project address.** `illinischeduler@gmail.com`, kept in `CONTACT_EMAIL` (`web/lib/contact.ts`) so
  every page that shows it agrees. Not a maintainer's own address and not a second mailbox. #283 puts it on the
  privacy and data sources pages too (D113.4).
- **D113.2 On every review, next to Report.** "Ask for removal" opens an email with `Removal request: review <id>` as
  the subject, so the sender needn't describe the review; the address shows beside it for browsers without an email
  app. No sign-in and no GitHub account: most professors won't open an issue, and a complaint that goes to their
  department first is a risk to the project.
- **D113.3 Same target as reports.** Emails are answered within 2 days, by the contributors who check reports, and
  judged by the same posting rules (BACKEND.md, Moderating reviews). The terms page says so.
- **D113.4 Corrections too (#283).** The privacy, terms and data sources pages give the same address, alongside the
  GitHub issue for anyone happy to ask in public. The terms page's Corrections and removals section commits to what
  #283 set: a wrong Rate My Professors match fixed within a week with a dated `name_overrides.csv` row, and anything
  not from a public source removed or hidden.

## Seats: what Technology Services said, and what came down (2026-12-04, #408, #409)

- **D114.1 Their answer.** Technology Services, who run Course Explorer, answered the #256 email on 2026-12-04. The
  Course Explorer XML API is still supported, now documented at https://courses.illinois.edu/cisapp/. Enrollment
  status was taken out of the API on purpose, because it was being abused, and won't come back. An app that checks
  one course's open sections when a student asks may read the public Course Explorer page for it. An app that tries to
  stay in sync with the status of thousands of sections is not OK. `/schedule/*` is rate limited; the most efficient
  read is `/schedule/{year}/{term}/{subjectCode}/{courseNumber}.xml?mode=detail`, best between 3am and 7am Central,
  after the midnight to 2am update. Students can already ask Course Explorer to email them when a section goes from
  closed to open. #256 is answered and closed.
- **D114.2 What stopped.** `live-seats.yml` (about 240 busy courses every 10 minutes, D14.2, D14.3) and
  `availability.yml` (every course page once a day) in illini-scheduler/data both did what they said is not OK, and
  both stop (illini-scheduler/data#9). Until that data change, the site already ignores `live.json`, `seat-events.json`
  and the course feeds.
- **D114.3 What came down on the site (#409).** Just opened and its home page panel, watching sections, seat alerts
  (`web/lib/push.ts`, `public/sw.js`, `public/push.json`, `api/src/subscriptions.ts`, docs/PUSH.md), the course
  pages' RSS seat feed, the schedule builder's live backups, "Open sections only" and "Sections open right now", the
  "Can register now" preset, and the open-seats part of the best pick score (D13.18). Issues that needed live polling
  (#16, #91, #92, #160, #168) close as not planned.
- **D114.4 The address stays.** `/opened/` is a short page saying why, linking Course Explorer, so old links,
  bookmarks and search results land somewhere. Nothing links to it.
- **D114.5 Wording when status isn't tracked.** Every term now has `status_known` false. A section shows no seat badge,
  only "Seats in Course Explorer", which opens its page there; the course page's lecture count says "Seat status isn't
  tracked" instead of "not published yet", and the MCP server says `"not tracked"`. Code that shows a status when one
  is known stays, so a term's data that still carries one is shown as it is.
- **D114.6 Saved data that's gone.** The watch list (`illini-scheduler:watch:v1`) and seat-alert list
  (`illini-scheduler:alerts:v1`) are `RETIRED` in `web/lib/privacy.ts`: every page deletes them on load, and the
  privacy and Your data pages list them as no longer saved. The old address's import drops the watch list it still
  sends. Old share links with "Open sections only" (`oo=1`) or an "open" weight still open; those parts do nothing.
- **D114.7 Backups stay.** The schedule builder's backups are kept as the next-best sections that fit, without seat
  status: they're still the quickest swap when a section turns out to be full in Self-Service.

## Check seats now (2026-12-04, #410)

- **D115.1 One course, when a student asks.** Technology Services said an app may read one course's public Course
  Explorer page when a student asks about it (D114.1). "Check seats now" on a course page's sections, the API's
  `GET /v1/seats/{term}/{subject}/{number}` and the MCP tool `check_seats` do exactly that and nothing more: no
  schedule, no polling, no watch list, no list of courses in one call. A browser can't read Course Explorer itself (no
  cross-origin headers, D14.2), so the site asks the API, which reads the page.
- **D115.2 A 2-minute cache.** The API keeps each course's answer for 2 minutes (`SEAT_CACHE_MS` in
  `web/lib/seats.ts`), and asks for the same course at once share one read. So a busy course costs Course Explorer at
  most one read per 2 minutes per running instance, however many students press the button. The site's button rests
  for 2 minutes after a check. The answer is never saved anywhere.
- **D115.3 A busy answer, never a retry.** Course Explorer rate limits `/schedule/*` and says so with HTTP 202. A 202,
  a 429, any other status but 200 and 404, or no answer within 8 seconds is "Course Explorer is busy, try again in a
  minute" (503 with `Retry-After: 60` from the API), kept for 1 minute so the same course isn't asked again at once.
  Nothing is retried on its own.
- **D115.4 Only what the data lists.** The API reads Course Explorer only for a course and term the site's data has
  sections for, so a made-up code or term never reaches it. The API's limit of 60 requests a minute per address applies.
- **D115.5 The parser is the pipeline's.** `parseAvailability` is a port of illini-scheduler/data's
  `parse_availability` (`pipeline/availability.py`, removed with the seat crawl in data#9): each table row's first five-digit div is its CRN and its
  "Availability:" term is the status, as printed. Its test reads the same saved CS 124 page as the Python test
  (`web/tests/unit/fixtures/course-explorer-2026-fa_CS124.html`) and expects the same 17 sections.
- **D115.6 What it shows.** Course Explorer's own words (Open, Closed, Open (Restricted), CrossListOpen...) as the
  same Open, Restricted and Closed badges sections used before, with the time it was read in Central time. No
  seat counts: those are only in Self-Service, which is never read.

## Reading Course Explorer at night (2026-12-04, #408, data#9, data#10, data#11)

- **D116.1 The live API, inside 3am to 7am Central.** Technology Services said Course Explorer's schedule data is
  updated between midnight and 2am, `/schedule/*` is rate limited, and reads are best between 3am and 7am Central. The
  nightly build (09:00 UTC: 3am Central in winter, 4am in summer) now reads the current and next term from the API
  again (`SOURCE=auto`) instead of Wade Fagen-Ulmschneider's mirror (D11.3), and no Course Explorer request is made
  after 7am Central (`window_seconds_left` in the data repository's `pipeline/course_explorer.py`). A term it can't
  read in the window comes from the mirror, as before. The weekly new-term check moved to 10:23 UTC for the same
  reason.
- **D116.2 One `mode=detail` request per course.** Each course is `/schedule/{year}/{term}/{SUBJ}/{NUM}.xml?mode=detail`,
  the query Technology Services named; it returns the same sections as `mode=cascade`, so the count doesn't change.
  A night reads one term index, one list per subject and one page per course: about 9,330 requests for 2026-fa and
  2027-sp (1 + 183 + 4,461 and 1 + 188 + 4,493). Before, the daily `availability.yml` read the same ~8,950 course pages
  from the website at 04:17 UTC (10:17pm Central) and `live-seats.yml` re-read the busiest courses every 10 minutes,
  both outside the window and both now removed (D114, data#9).
- **D116.3 Pace and backoff.** At most 4 requests at a time and at most 4 started a second, so a night's reads take
  about 40 minutes. HTTP 202 (rate limited, or the page is still being generated) backs off from 2 seconds, doubling
  to 15, up to 8 tries. A 429 or 503 pauses every request for its `Retry-After` (at most 120 seconds; 30 without one).
- **D116.4 Final exams from `finalexam.xml`, weekly.** Final exams come from the API's
  `/schedule/{year}/{term}/{SUBJ}/{NUM}/finalexam.xml` instead of the website's `/ajax/finalexam` fragment. Exam times
  rarely change, so each course is read at most once every 7 days and at most 1,000 a night, oldest first (about 5
  nights to cover a term), and what was read is kept in the Actions cache between runs. The API answers 404 for a term
  whose exams aren't public, so after 3 such answers the night's finals reads stop. The saved MATH 221 Fall 2026 answer
  gives the same 8 rows as the saved web fragment did.

## Top gen-eds on the home page (2026-12-04)

- **D117.1 Where Just opened was.** The home page's right-hand box came down with seat tracking (D114.3). It now
  holds Top gen-eds for the coming term: one course for each of the six categories in `GENED_GROUPS`, with its
  average GPA, a link to its course page and All gen-eds to the finder (`components/home/TopGeneds.tsx`). The
  Gen-ed finder tab stays (D73.1); the box is a start, not a second finder, so it has no filters.
- **D117.2 The finder's default list, first per category.** `topGeneds` in `web/lib/geneds.ts` takes the gen-ed
  finder's default list (`DEFAULT_FILTERS`: a section next term and at least 200 students in the GPA data, sorted by
  the best pick score with `DEFAULT_WEIGHTS`) and keeps the first course whose gen-ed codes are in each category. A
  course that counts for two categories shows once, under the first in `GENED_GROUPS`, and the next course takes the
  other. So the box and the finder never disagree about which course is best.
- **D117.3 "With sections", not "open".** Seats aren't tracked (D114), so the box says the courses have sections
  next term, not that they have open seats, and points to Check seats now on the course page (D115).
- **D117.4 Built with the page.** The box is rendered from `geneds.json` at build time, so the home page makes no
  request for it and it changes with the nightly data.

## A major's sample sequence (2026-12-04, #393, data#8)

- **D118.1 Read when it can be, built until then.** The degree checklist's header links a program's plan of courses
  next to its Catalog page. illini-scheduler/data's catalog import now reads two links off each catalog page,
  `course_map` and `sample_sequence` (data#15), but catalog.illinois.edu answers it with an AWS WAF challenge, so no
  degree file has them yet. Until one does, `planLinks` in `web/lib/degree.ts` builds a major's link as its catalog
  page plus `#samplesequencetext`, the hash the catalog's own pages list for that tab, so the link opens it.
- **D118.2 Majors only.** Most major pages have a Sample Sequence tab; a page without one opens on its overview, so
  the link still lands on the right program. Minors and certificates rarely have one, and a certificate's page may not
  be in the catalog, so they get no link until the data says they have one.
- **D118.3 Course maps wait for the data.** A course map's address can't be worked out from the program's name (CS's
  is Grainger's `cs-map`, Mechanical Engineering's `mechanical-map`), so the Course map link shows only when the
  import has read it off the page. data#8 tracks the import, due 2027-02-04.

## Best pick score without Rate My Professors (2026-12-04)

- **D119.1 Four parts and a penalty, no RMP or Reddit.** The best pick score (`scoreOf` in `web/lib/score.ts`, still
  one function for the site, the MCP server and the API) is 0 to 100 from easiness, likeability, experience and
  workload, and consistency, less points for a significant decline (D119.9). It reads the GPA
  dataset, the Teachers Ranked as Excellent and ISG FLEX Award list, Course Explorer and this site's reviews, and no
  Rate My Professors or Reddit data. RMP is still shown on course pages and in the schedule builder's own RMP
  weight; those are separate. Every setting is in `SCORE_CONFIG`, in the same file.
- **D119.2 Easiness needs no reviews.** Six parts, each on 0 to 1, weighted 0.30, 0.15, 0.10, 0.20, 0.15, 0.10:
  the course GPA (shrunk toward the subject's GPA with k = 200 students, as D13.18; 2.0 is 0 and 4.0 is 1), its
  share of A grades, its withdrawal rate (0% is 1, 10% or more is 0), and the professor against the course on each:
  GPA difference (±0.5 reaches 0 or 1), A grades (±25 points) and withdrawals (±5 points, more is lower). The
  professor's differences are shrunk toward 0 with k = 150 students; with no grade history they count as the course
  average. On a course page the course's GPA, % A and % W weight each older term by `TERM_DECAY` = 0.85 (a term 4
  years back counts about 7%) and by its students.
- **D119.3 Awards, weighted by what they say.** Each term with an award scores tier × kind × vote × rarity. Tier:
  Outstanding and the ISG FLEX Award 1.0, Excellent 0.7. Kind: teaching or likeability 1.0, other 0.6, research 0.3,
  service or long service 0.2. Student-voted (both lists are) × 1.25. Rarity is 1 − the share of the subject's
  instructors on the list in a term, so an award most of a department gets counts for little (20% when the data
  doesn't say). Only one award a term counts. The points are divided by terms taught + 2, so one award in one term
  isn't a perfect record, and give 50 + 50 × points per term: 50 with no award, since no award isn't evidence of
  poor teaching.
- **D119.4 Reviews take over from awards as they come in.** A professor's reviews of the course score
  0.7 × % would take again + 0.3 × % of picked tags that are good. Their share of likeability against the awards:
  n / (n + 20) below 5 reviews (1 review 5%, 2 reviews 9%, 4 reviews 17%), 55% from 5, 75% from 10 and 90% from 20,
  and no more after 20. Likeability's weight in the total rises the same way: 20%, 30% from 5, 40% from 10 and 45%
  from 20 reviews. Steps rather than a curve, so a student can say why a score moved.
- **D119.5 Experience and workload are the third part.** Weight 10%: 60% experience, 40% workload. Experience is
  1 − e^(−terms / 4) for the terms the professor taught the course in the GPA data (1 term 0.22, 4 terms 0.63, 8
  terms 0.86); 0.2 with none yet. It doesn't need reviews and fades fast, so it only breaks near-ties. Workload is the
  hours a week reviews report divided by the course's credit hours, the professor's pulled toward the course's
  reviews with k = 3 reviews; 1.5 hours per credit hour more than the course scores 0, as much less scores 1, and no
  reviews with hours counts as the course (0.5).
- **D119.6 Total and sliders.** Total = 100 × (easiness × w_easy + likeability × w_like + experience and workload ×
  0.10 + consistency × 0.035) − trend points, with w_easy = 1 − w_like − 0.135: 66.5% easiness with fewer than 5
  reviews, 41.5% from 20. Students' three sliders (off, low, medium, high) multiply easiness, likeability and
  experience by 0, 0.5, 1 and 1.5, consistency stays as configured, and the weights are scaled back to 1. Weights saved under the old
  keys are ignored. A course with no grade data has no score, rather than one from awards alone.
- **D119.7 Written summaries need `MIN_REVIEWS` = 4.** `showSummary` is for a written summary of a course's
  reviews; the reviews themselves still show from the first (D101). No page ever showed one, and both were removed
  (D139.2).
- **D119.8 Consistency: 3.5%, from the professor's grades term by term.** Each term is the professor's GPA in the
  course minus the course's GPA that term, so a change across the course or campus (2020) isn't counted against
  them. Fall against spring, 0.5% of the total: the gap between their students-weighted fall and spring means, with
  at least 2 of each; 0.3 GPA or more scores 0. Year to year, 3%: the students-weighted spread of their terms, less
  the spread class size alone explains (0.9² / students per term, 0.9 being one student's grade spread), over at
  least 3 terms; 0.3 GPA beyond chance scores 0. So a 0.1 swing in 25-student classes counts as chance and the same
  swing in 400-student classes doesn't. Too few terms counts as 0.5.
- **D119.9 Trend: 0% unless the decline is significant.** Over the professor's newest 8 terms in the course (at
  least 4, so the fall runs over more than 3 terms), a students-weighted least-squares line through term number and
  GPA against the course, with a one-sided t test at 5% (t critical values by degrees of freedom, 2.920 for 2). Only
  a significant fall takes points off: 10 × (the fall over those terms / 0.5 GPA), at most 10. Flat, rising, noisy
  or shorter records take nothing off, and a rise adds nothing, so the trend can only lower a score. It's shown as
  its own line under the parts.
- **D119.10 Term-by-term grades need the data repository.** Consistency and trend read
  `instructors.<key>.gpa.by_term`, documented in docs/API.md before the data repository exports it. Until then every
  professor's consistency is 0.5 and no trend is computed.

## Rate My Professors once a semester (2026-12-04)

- **D120.1 Asked again once a semester.** Ratings change slowly, and the best pick score no longer reads them (D119),
  so re-asking every answer after 7 days (D18.2) cost RMP requests for little. A cached answer is now fresh while it
  was fetched in the current half of the year: January to July (spring) or August to December (fall)
  (`semester_start` in illini-scheduler/data's `pipeline/rmp.py`, data#16). After January 1 and August 1 the nightly
  refreshes answers within its 20-minute budget, oldest first. An instructor with no answer yet is looked up on any
  night, so new instructors still appear.
- **D120.2 Kept 240 days.** An older answer is shown while its refresh waits, for up to 240 days (was 90): a semester
  and a half, so a refresh that takes many nights, or RMP being down for a while, never drops anyone's ratings.

## Course page professor table (2026-12-04)

- **D121.1 A table, right-aligned.** The professors on a course page are a `<table>` (`ProfessorTable` and
  `ProfessorRow` in `web/components/course/ProfessorLedger.tsx`): one `tbody` per professor holding its row and its
  details row, a header per column, and every header and cell right-aligned so the numbers line up under their
  headers. The best pick score moved from a badge under the name to its own Score column. At 375px the table keeps
  its 50rem width and scrolls sideways inside its own box (`w-0 min-w-full overflow-x-auto`, `relative` so nothing
  positioned inside escapes); an open professor's details stay in view, as wide as the screen. This replaces the CSS
  grid the rows used and the stacked rows it showed on a phone.
- **D121.2 No would-take-again, no fetch date.** The table, the compare view and the Rate My Professors meters show
  quality and difficulty with the number of ratings. Would-take-again (RMP's) and "fetched" with the date it was read
  are gone: students read them as more than they are, and since D120 the date is up to a semester old. Reviews posted
  on this site still ask whether you'd take the course again.
- **D121.3 No weights on the course page.** The "How the best pick is scored" sliders left the course page; each
  score's (i) explains it (D119). The sliders stay in the gen-ed finder and the degree checklist.
- **D121.4 Ask your AI beside Add to schedule.** The course header puts **Ask your AI** to the left of **Add to
  schedule**; its summary opens as a panel under the button (`AskAi` with `drop`).
- **D121.5 Writing a review in steps.** The form is three numbered steps (the class, how it went, the professor and
  your words), each ticked once its answers are in, with a bar and "N of 7 answered" by the heading and the answers
  still missing next to Post review (from `missing` in `web/lib/reviews.ts`). It still fits one screen at 1280 by
  800.

## Course page as in the mockup (2026-12-05)

- **D122.1 Course Explorer beside Add to schedule; no Ask your AI.** The course header has two buttons: Course
  Explorer (outlined, opening the course in Course Explorer) then Add to schedule. Ask your AI left course pages
  (replaces D121.4); the schedule builder keeps it.
- **D122.2 Professors and Sections are tabs.** The sticky bar's Professors and Sections switch the view in place
  (`panel` in `web/components/course/CourseView.tsx`) instead of scrolling to a section; `#sections`, `#professors`
  and `#crn-12345` links open the right tab. The description is a row of "Before you register", not a dropdown, and
  the note on when a term's sections come out and the "Took this course?" line are gone.
- **D122.3 Sections are one table, without Check seats now.** `SectionsList` is a `<table>`: CRN, section (with its
  badges and its notes in an (i)), time and final, room, professor, Seats only when the data has seat status, and Add.
  Courses that pair lectures with their own discussions get a heading row per group. Check seats now and its
  `CheckSeats` component are removed from the site; `GET /v1/seats` and the MCP tool `check_seats` stay (D115).
- **D122.4 The top professor starts open.** Each term opens with its first professor's row open, unless a
  `#prof-...` link names another. An open row lists 4 sections, lectures first, then "Show N more".

## Top gen-eds rotate, and the deploy's tests run in 4 jobs (2026-12-05)

- **D123.1 Top 4 per category, one at a time.** `topGeneds` in `web/lib/geneds.ts` takes the first 4 courses of each
  category (`perCat`, D117's rules otherwise, a course still shown once). `TopGenedsRotator` shows one per category
  and moves every row to the next rank every 5 seconds (`ROTATE_MS`), #1 to #4 and round. It stops while the pointer
  or focus is in the box, after Pause, and from the start under reduced motion (WCAG 2.2.2); 1 to 4 jump to a rank.
  The list is `aria-live="off"` while it moves and `polite` when it's stopped.
- **D123.2 Browser tests in 4 jobs.** `pages.yml` builds once, packs `web/out` into one file and runs
  `playwright test --shard=N/4` in 4 jobs at once; deploy needs all 4 (or none, on a `skip_checks` run). The tests
  took about 4 minutes in one job. Lighthouse runs in the first job on nightly and manual runs.

## Status page, banner, and deploys that a late data read can't stop (2026-12-05)

On 2026-12-05 the data repository's nightly read started at 11:49am Central, after Course Explorer's 3am to 7am
window, so both terms came from Wade's mirror (no section notes, some courses without professors). 8 browser tests
need those, so every deploy stopped from 12:33pm to 3:45pm Central and students had no way to know.

- **D124.1 One status file, read live.** `status/status.json` holds the parts of the site, incidents (a timeline of
  investigating, identified, monitoring, resolved, then a report), maintenance windows and an optional banner. The
  status page (`/status/`) and the banner on every page (`StatusBanner`) read the build's copy, then the live file
  from `raw.githubusercontent.com`, so an update shows within 5 minutes without a deploy, even when deploys are the
  thing that's broken. The model is Atlassian Statuspage's and run-lamp's (just-every/run-lamp), without their
  server: run-lamp needs Cloudflare Workers, D1 and R2, and this site has no server of its own. Automated browsers
  keep the build's copy and see no banner, so a real incident can't change what a test sees.
- **D124.2 The build warns about its own data.** When `meta.json` says the current or next term's `source` isn't
  `cis-api`, the banner and status page say those sections came from the backup copy, without restrictions and some
  professors (`dataNotice` in `web/lib/status.ts`).
- **D124.3 Tests that need the API's data skip instead of blocking.** The 8 tests call `needsFullData()`
  (`web/tests/e2e/full-data.ts`) and skip, with the notice as the reason, when D124.2's notice applies. The deploy
  still stops for everything else. Backup data can now reach the site only when there was no API data to keep: the
  data repository tries the read once an hour across the window and never publishes the mirror over a term it read
  from the API (data #17).
- **D124.4 A check every 30 minutes opens and resolves incidents.** `tools/status.py check` (in `status.yml`) checks
  the home page, `meta.json` (backup terms, data older than 48 hours), the API's `/health` and the last `pages.yml`
  run, asking 3 times before a failure counts. It owns the incidents it opens (`auto`) and resolves them when they
  pass; a failed deploy is `quiet`, on the status page but not in the banner, since the site still works. A new
  incident fails the run once so GitHub emails the maintainers. It commits to `main` as GitHub Actions.
- **D124.5 People and AI agents write the words.** (Signing replaced by D126.1.) `tools/status.py` (`open`, `update`, `resolve`, `report`,
  `banner`, `maintenance`) and a manual `status.yml` run post updates, each signed with `--by`. AI agents follow
  docs/STATUS.md: post within 30 minutes, only what they've checked, and ask a person before deploying without the
  checks.

## Top gen-eds as pages, and a centred sign-in page (2026-12-05)

- **D125.1 4 courses a page, 4 pages.** `topGenedPages` in `web/lib/geneds.ts` takes each category's top 4
  (`topGeneds`, D117), every category's #1 first, then the #2s, and splits them into pages of 4, at most 4 pages.
  A row is the course alone (code, title, GPA): no category name or rank. The title is cut to one line so the box
  keeps its height as pages change. Replaces D123.1's one row per category.
- **D125.2 No page buttons; a pause icon.** `TopGenedsRotator` moves to the next page every 5 seconds and round
  again. The "Showing 1 2 3 4" buttons are gone; a pause icon (Play once paused, with the name as its label) sits at
  the box's top right. Hover, focus and reduced motion still stop it (WCAG 2.2.2). All gen-eds is a button under the
  list that doesn't move.
- **D125.3 Sign in is centred.** The sign-in page's heading, text and sign-in box sit in the middle of the page; the
  text inside the box stays left-aligned.

## Status page: unsigned updates and 90-day bars (2026-12-05)

- **D126.1 Updates aren't signed** (replaces D124.5's `--by`). An update says what students see, what to do and when
  it should be fixed, never who wrote it, whether a person, the check or an AI tool. `tools/status.py` and
  `status.yml` take no `--by`, and the file's updates have no `by`; git history keeps who changed it.
- **D126.2 A bar a day for 90 days.** Each part of the site on the status page has 90 bars, today on the right
  (`dailyBars` in `web/lib/status.ts`): the worst state an incident or maintenance window gave it that day, in
  Central time, green when nothing did. Quiet incidents don't colour a bar. Hovering a bar names the day and the
  incidents; screen readers get one label with the number of days with problems. There's no uptime percentage: the
  file knows incidents, not minutes of downtime.

## A contributors' page, and a Plan menu in the header (2026-12-06)

- **D127 Contributors see the backend on one page.** `/contributors/` puts the status, the course data's sources (the
  build's and site-data's), the review queue, each workflow's last run and the Supabase links in one place, after an
  Illinois sign-in. The API decides who sees the database's part: `GET /v1/team` answers only a sign-in whose address
  hashes to one in `CONTRIBUTOR_HASHES` (`web/lib/team.ts`); the browser's own check only decides whether the header
  shows the link. The list holds SHA-256 hashes, not addresses, so the repository doesn't publish contributors'
  addresses; a hash of a known NetID can still be checked, so the list isn't a secret, only not plain text. The page
  reads; decisions on reviews stay in the SQL editor with `decide_review`. It isn't in search engines (`noindex`).
- **D127.1 A Plan menu, and Reviews a tab again.** The header is Course search, Gen-ed finder, Plan (a menu with the
  Degree checklist and the Schedule builder, the cart count on the tab), Reviews, then the account. Replaces D84's
  Reviews in the Sign in menu: signed out, Sign in is a plain link to the sign-in page; signed in, the NetID menu has
  Your data, Contributors (contributors only) and Sign out. On phones the menu still lists every page as a row.

## The database starts the nightly runs (2026-12-06)

- **D128 pg_cron, not GitHub's schedule, starts the data read and the deploy.** GitHub ran none of the data read's
  hourly tries in Course Explorer's 3am to 7am Central window on 2026-12-06 (one ran at 11:17am and stopped, as it
  should), so the site kept the backup copy, without restrictions, another day. The Supabase database, already awake
  for sign-ins, starts `nightly.yml` at 3:05am and `pages.yml` at 5:00am Central through GitHub's workflow_dispatch,
  with a fine-grained token limited to Actions on the two repositories, kept in Supabase Vault, never in the
  repository. Each job is scheduled at both UTC hours and runs only in the one that is the right Central hour, so it
  follows daylight saving time. GitHub's schedules stay as backups. A paused project starts nothing (keepalive.yml
  keeps it awake).

## The banner: Hide that lasts, and green, yellow and red (2026-12-06)

- **D129 Hide lasts until another incident.** Replaces D124.1's Hide, which lasted until a reload or the next update,
  so a student who hid the backup-data banner saw it on every visit for days. A banner's key is now the incident and
  its impact (`incident:<id>:<impact>`), the maintenance window, the set banner's text, the data notice or the fixed
  incident, not its updates; `StatusBanner` keeps the last 20 hidden keys in localStorage
  (`illini-scheduler:banner-hidden:v1`, listed on Your data). A new update doesn't bring it back; another incident, or
  the same one becoming an outage, does.
- **D129.1 Green, yellow, red.** Red (`outage`) for a major incident, yellow (`warning`) for a minor one or the data
  notice, and green (`operational`, new) for a day after an incident is resolved, with its resolving update as the text
  ("Fixed: Both terms come from Course Explorer again..."). Info and maintenance stay blue. A set banner may use
  `operational` too. Quiet incidents get no banner, green or otherwise.

## The status page: a day's incidents on its bar (2026-12-06)

- **D130 Hover or tap a bar instead of the Now list.** Each day's bar opens a card under the bars with the incidents
  and maintenance that touched it (`DayBar.ids` from `dailyBars`): each incident's parts of the site, when, every
  update newest first and the report. Hover shows it; a day with problems is a button, so a tap or Enter keeps it
  open and Escape or a tap elsewhere closes it; days without problems aren't tab stops (360 bars would be). The Now
  list (open incidents and maintenance) is gone, since today's bar holds the same; maintenance not yet started has no
  bar, so it stays listed as Maintenance coming up. Replaces the bars' `title` tooltips (D126.2).

## Rollovers that need no one (2026-12-06, #33, #108, #109, #110)

- **D131.1 The nightly works out the terms.** illini-scheduler/data's `pipeline/terms.py` runs before each nightly
  read: the newest fall or spring term Course Explorer has published (its page lists subjects) is the next term, the
  term before it the current one, the newest published winter the coming winter, and the offering history the 10 fall
  and spring terms up to the next one with the summers and winters after the first of those springs (the same 18 terms
  as the hand-kept list today). The site moves to Spring and Fall 2027 the night after Course Explorer publishes Fall
  2027. It never goes back past the pair the site serves, so a night Course Explorer can't be read changes nothing, and
  a new term Wade's mirror doesn't have yet waits for a night inside the 3am to 7am Central window. No release is
  needed: the site reads the terms from `meta.json`. `term-watch.yml` now opens an issue only if a newer term is
  published and the site still hasn't moved to it.
- **D131.2 Term dates from the Registrar each night.** `pipeline/registrar.py` finds each term's calendar on the
  Registrar's calendars index by its name and reads the first and last day of instruction, the 8-week parts of term
  and the holidays and breaks in between, into `meta.json` `term_dates`; its tests check it reads exactly what
  `web/lib/terms.ts` copied by hand from the same pages. `termDates()` takes the export first, then the hand copies,
  then `estimateTermDates()`, the pattern every calendar from Fall 2024 to Spring 2027 follows (it gives Fall 2026's and
  Spring 2027's real dates), marked as an estimate.
- **D131.3 The catalog's new year by pull request, one year kept.** On the 1st of each month `catalog.yml` asks whether
  the catalog's title names a newer year; once it does, it re-reads every program, deletes generated files for programs
  the new catalog no longer lists (never a hand-checked one), and opens a pull request listing programs added, renamed
  and dropped and the hand-checked files to compare with their new pages, which it merges when CI passes. The site
  keeps one catalog year, the newest: keeping each year's 466 files would double the data for students who mostly
  entered under the newest catalog, and a student under an older one has the catalog's archive and DARS. Each program
  already shows its year. Hand-checked files keep their own year until someone checks them. If Actions can't open pull
  requests in the data repository (a repository setting), it opens an issue with a link to the branch instead.
- **D131.4 Dependabot monthly.** Weekly updates opened 24 pull requests on 2026-11-29 (#289 to #327), one per major
  bump per folder, and 18 of them were closed unmerged. Now: monthly, npm in two pull requests across `web/`, `mcp/` and
  `api/` (minor and patch; majors), and one each for pip and GitHub Actions in both repositories. Security updates still
  come when GitHub finds a vulnerability.
- **D131.5 AP, IB and test credit stay by hand.** CITL's tool writes its rows as free text ("MATH 220, MATH231",
  "3 with a subscore of 0/no subscore or 1, 2, or 3", "CHEM 102 & 104 LECTURE ONLY"), and the hand copies carry `fix`
  notes where its pages disagree, so code can't turn a new year into credit students act on without a person reading
  it. `citl-watch.yml` already notices the new year and opens the issue (#109), and the newest year's tables stay in
  use until then.

## Live bus departures (2026-12-07, issue #97)

Removed on 2026-12-29 (D180). Kept here as the record of what was built.

D133 replaced this design on 2026-12-06 (the keyed API, below, is what was built first): live buses now read MTD's public realtime feed, with no key and no hourly limit. D132.4 and D132.5's notes on credit still hold.

- **D132.1 The key stays in the API; the site asks the API.** MTD's live API needs a key (D50.1), so `GET /v1/departures`
  (`web/lib/departures.ts`, bundled with the API like the seat checker, D115) asks MTD with the function secret
  `MTD_API_KEY` and the site never sees it. Without the secret the endpoint answers 503 and the tab says live times
  aren't available, so the timetable stays the fallback and is labelled scheduled, not live.
- **D132.2 One stop, every 2 minutes at most, only when asked.** MTD says not to poll a stop more than once a minute or
  fetch every stop, and the project's key has 100 requests an hour (its developer account page, read 2026-12-06; the
  docs page says 1,000, which is the default for other keys). A stop's departures are kept for 2 minutes per server
  instance, so a stop costs at most 30 calls an hour (a failed read is kept a minute, so a struggling MTD isn't asked
  again at once), and MTD's list of stops is read once a day (`GET /stops`), the stop at a place being found from it here. Nothing runs on a schedule and the page
  never polls: a student presses a button for one stop, and a Refresh button asks again. The API's usual 60 requests a
  minute per address applies on top. If MTD raises the key's limit (contact@mtd.dev), the function secret
  `MTD_CALLS_PER_HOUR` follows it.
- **D132.3 Which stop.** The class you're in or going to today (the one in progress, else the next), during a day of
  instruction (`inSession`: inside the term, outside its breaks), and the timetable's stop nearest its building within
  the 8-minute walk the trips use (`nearestStop`). The timetable doesn't keep MTD's stop ids, so the site sends that
  stop's coordinates and the API takes the MTD stop point within 150 m of them. The API only accepts coordinates that
  are a stop in `transit.json` (to 4 decimals), so the places that can reach MTD are a few hundred, not every point in
  town. Beyond that, a security review (2026-12-07) asked that no crowd of askers could spend the key's allowance: a
  server instance makes at most 90 calls an hour to MTD (the key's limit is 100, and MTD emails when a key hits it) and
  10 in any minute, so a burst can't spend the hour at once, and one address at most 4 a minute and 15 an hour (a second review point: a
  single client must not be able to use up everyone's share), answering "busy" past either; being over our own limit is
  never kept as a failed read, so the next ask tries again; coordinates are rounded before they key a cache; and each
  cache drops its oldest entries past 500 rather than all of them. The address is only held for the minute, never logged.
  Many addresses together can still use the 90, which is a Supabase-level problem, not this endpoint's; the cost is that live times then say they're unavailable for the rest of the hour and the timetable stays.
- **D132.4 What leaves the browser, and why that's allowed.** Only a stop's coordinates, from the public timetable, and
  only after the button is pressed. Not the schedule, the courses, where the student lives or their position. The
  stop does say which stop is nearest a class they have, so the privacy page lists it, with Supabase seeing the IP
  address as for any request, and the API logs only which MTD call failed (a status number), never a location or the
  key. This is a narrow exception to "everything a student enters stays in their browser". The owner approved it on
  2026-12-06, and the rule in CLAUDE.md, AGENTS.md and the README now names it.
- **D132.5 Tracked or scheduled.** MTD's `isRealTime` is whether the bus is communicating. A departure without it
  shows MTD's timetable time and the word "scheduled". iStop flags (`isIStop`) aren't shown: nothing here needs
  them. MTD's credit line is shown with the times.
- **D132.6 MTD's API version 3, and its license (2026-12-06).** The version 2.2 API at developer.mtd.org was built
  against first, and every call to it answered 401: MTD has opened version 3 in preview at mtd.dev (announced 2026-04-09,
  open through July 2026 and meant to launch for the new service year), and its keys, in a header (`X-ApiKey`) rather
  than the address, "will not carry over". The code reads `GET https://api.mtd.dev/stops` (once a day; it has no lookup
  by place) and `GET /stops/{stopId}/departures?time=60`, with the key from mtd.dev/account/keys. Version 3 is "subject
  to change", so a failure shows as `stops 401` or `departures 4xx` in the function's log and the tab says live times
  aren't available. Its license (mtd.dev/license, last updated 2026-02-24) lets anyone use the data for personal,
  educational, research or development use, but a public website needs MTD's written confirmation, in advance, that
  its distribution standards (mtd.dev/license/distribution: a privacy policy, a support contact, WCAG 2.2 AA, the credit
  line "Data provided by MTD. Illini Scheduler not affiliated with MTD" near the data, active maintenance) are met.
  Until it is confirmed, live times are running on a development key and MTD may revoke it; the owner is to ask
  contact@mtd.dev, and the answer goes in this entry.

## Live buses read MTD's realtime feed (2026-12-06, issue #97)

Removed on 2026-12-29 (D180). Kept here as the record of what was built.

- **D133.1 Why the keyed API was dropped.** Version 2.2 of MTD's API (developer.mtd.org, D132.1) answered 401 to every key:
  MTD opened version 3 at mtd.dev ("subject to change", announced 2026-04-09) and old keys "will not carry over".
  Version 3 worked (D132.6) but the key has 100 requests an hour (the account page; the old docs said 1,000). That meant
  caps of 90 an hour and 10 a minute per server instance and 15 an hour per address (D132.2, D132.3), so a few dozen
  students at changeover could run it dry, and a campus network sharing one address could be shut out at 15.
- **D133.2 Live buses come from MTD's public GTFS-realtime feed.** `GET /v1/departures` (`web/lib/departures.ts`,
  `gtfsrt.ts`, `gtfs.ts`) reads `https://gtfs-rt.mtd.org/trip-updates`, which needs no key. It is about 40 KB for the
  whole system and MTD caches it for 10 seconds (`Cache-Control: max-age=10`), so each server instance keeps it 15
  seconds: MTD is read at most 4 times a minute however many students ask. A feed MTD made more than 2 minutes ago is
  treated as failed rather than shown. The feed has only stop ids, trip ids and times, so routes, colours, headsigns and
  boarding points come from MTD's static GTFS zip (`https://mtd.dev/gtfs.zip`, 2.7 MB, of which `routes.txt`,
  `trips.txt` and `stops.txt` are read) once a day per instance. Once an instance has the tables they are served at once
  and a refresh runs behind the ask, so a slow or failed download never makes a student wait or see "busy"; only the
  first ask on a cold instance (about a second) waits. Nothing runs on a schedule and the page never polls: a student
  presses a button for one stop, and a Refresh button asks again. The API's usual 60 requests a minute per address
  applies; there are no per-address caps for MTD's sake, because there is no budget to spend. The secret `MTD_API_KEY`
  is no longer read.
- **D133.3 Only tracked buses, and not at their last stop.** The feed has an update for a trip only while MTD is tracking
  its bus, so a bus MTD isn't tracking, a detour or a cancelled trip isn't there, and the card says so when none is due
  ("MTD isn't tracking any bus due at ... in the next hour. The timetable above still applies."). `live` and `scheduled`
  are gone from the answer. A departure is the stop's departure time, else its arrival; a stop the feed marks skipped or
  without data, and a trip it marks cancelled, are left out. The feed gives a trip's final stop a departure time too (its
  last stop was the trip's real last stop in 42 of 42 trips, checked against `stop_times.txt`), so each trip's last stop
  is left out: nobody boards a bus that is ending its trip there. A bus that left up to 30 seconds ago still shows as
  due. Minutes are whole minutes rounded down, so a bus 2 minutes 50 seconds away says 2 and a student hurries rather
  than misses it. Checked against MTD's API version 3 at the same moment (Illini Union): the same buses, within a minute.
  Stop groups are left out of the places a coordinate can match (`location_type` 1, or named as another stop's parent).
- **D133.4 MTD's license (mtd.dev/license, last updated 2026-02-24).** Anyone may use MTD's data for personal,
  educational, research or development use, but a public website needs MTD's written confirmation, in advance, that its
  distribution standards (mtd.dev/license/distribution) are met: a privacy policy (the privacy page), a support
  contact, WCAG 2.2 AA, the credit line "Data provided by MTD. Illini Scheduler not affiliated with MTD" near the data
  (shown with the times), and active maintenance. The realtime feed is among the services the license covers. We haven't
  asked yet: the owner decided to email contact@mtd.dev after 1.0.0 (#430), while the site is a prerelease. Until MTD
  confirms, live buses run without it and MTD may revoke access at any time; the answer goes in this entry.

## Reviews: quality, grade, course tags, sort and filter (2026-12-07, #426)

- **D134.1 Quality, required.** The form asks how good the class was overall, 1 (poor) to 5 (excellent), next to
  difficulty: a hard class can still be excellent, which "would you take it again" doesn't say. It's required on new
  reviews (`missing`, `postProblems`, and `post_review` refuses a review without it). Reviews posted before have none
  and show no stars; sorting by quality puts them last. A draft saved before it was asked is kept, and Post it opens it
  in the form to add quality first.
- **D134.2 Grade, optional, only in totals.** A+ to F, P (pass or credit) or W (withdrew); the list starts on "Rather
  not say". A grade is more personal than the other answers (#190), and reviews show at once with their term and
  professor (D101), so it is never shown with its review: `course_reviews` has no `grade`, and
  `course_review_grades` counts grades by letter (A+ to A- as A, and so on) for a course, and for each professor in it,
  only once 5 approved reviews in it give one (`MIN_GRADES`). The student sees their own grade on their copy and on
  Your data. Someone who watches a course page as reviews arrive can still tell a new review's letter from the change
  in the counts (LIMITATIONS.md).
- **D134.3 Six course tags, apart from the professor's.** `COURSE_TAGS` in `web/lib/reviews.ts`, chosen by the
  maintainer on 2026-12-07: Curved exams, Lots of reading, Participation and Projects in green; Lots of quizzes and
  Weekly homework in red (Lots of reading red since D143). Up to 5, checked by `private.review_course_tags_ok`. They show before the professor's tags on
  a review, and a course page shows the 3 picked most.
- **D134.4 Sort and filter.** The course page's Student reviews and the Reviews page's professor view sort by newest
  or oldest term, highest or lowest quality, hardest or easiest, and filter by term, fewest stars, a tag and (on the
  course page) the professor. Newest goes by the term the student took it: the views have no posting time (D86.4).
  Only what the reviews have is offered. The choices are in the link (`sort`, `term`, `stars`, `tag`, `by`; `by`
  because the Reviews page's `prof` already names the professor picked), so a filtered list can be shared.
- **D134.5 No edits, and the form says so.** A posted review can't be changed. Next to Post review, in bold: "You
  can't change a review once it's posted. To fix one, delete it on Your data and post it again." The terms page says
  the same under "No edits". Whoever adds a way to edit a posted review removes both, and updates this entry and
  LIMITATIONS.md; a comment beside the form's note says so.
- **D134.6 Still one screen at 1280px (D84.7).** The grade sits next to the term and professor, quality next to
  difficulty, the comment box is 3 rows and tag chips are 28px tall, so Post review stays above 800px with tags picked.
- **D134.7 The professor is required where the course lists any (maintainer, 2026-12-07).** A review without a
  professor can't feed their reviews or best pick score, and D84.11's "Not saying" made most reviews anonymous to the
  professor. `missing(d, profsListed)` adds "the professor you had" when the form lists any professor for the course
  (`courseProfs`), and the API refuses a review with none when `courseProfs` for the current term lists any. On
  2026-12-07, 593 of 7,015 courses list none (476 have no instructors at all); those show "None listed" and can still
  be reviewed. A draft with no professor opens in the form when posted. Reviews already posted without one keep
  none. A professor who isn't in the data yet (the GPA data lags a term) can't be picked (LIMITATIONS.md).

## Best pick score: a curve, and quality in reviews (2026-12-07)

- **D135.1 The weighted average is curved.** Before the curve, today's highest best pick average is 75 and the median
  62, so the best picks read as average. `curved` in `web/lib/score.ts` shows 50 + (average − 50) × stretch, kept to 0
  to 100, before the trend penalty (D119.6). It keeps the order of professors, and anything under 50 goes lower. With
  no reviews the stretch is `CURVE_STRETCH` = 1.52: 75 shows as 88 and 62 as 68. Across the data on 2026-12-07 the
  best professor of a course has a median of 74 and a top of 89.
- **D135.2 It eases to a floor, not to 1.** The stretch falls in a straight line to `CURVE_FLOOR` = 1.4 at
  `CURVE_REVIEWS` = 20 reviews, where the review weights stop changing (D119.4), and stays there. Easiness is 55% of
  the score at 20 reviews and rarely passes 0.8, so with no curve a professor whose reviews are all 5 stars would top
  out near 80. With the floor, a strong course's professor rated 4 stars across 20 or more reviews scores 84, 4.3
  stars 86 and 5 stars 88; 3 stars 69 and 2 stars 58. While stars come in the stretch falls as the average rises, so
  a score can move by a point either way.
- **D135.3 Quality counts in a professor's reviews.** Reviews with quality (D134.1) score 0.45 × quality + 0.35 × %
  would take again + 0.2 × % of picked tags that are good, where 1 star is 0 and 4.5 stars or more is 100
  (`qualityScore`). The mean is over the reviews that have stars. Reviews without any keep D119.4's 0.7 and 0.3. The
  likeability line in How the score is worked out shows the average stars.

## A deleted review is gone everywhere (2026-12-06)

- **D136.1 The page forgets its reads when a review changes.** `loadPublicReviews`, `loadReviewSummaries` and
  `loadReviewGrades` (`web/lib/reviews.ts`) kept each read for as long as the page stayed open, so a student who deleted
  a review on Your data and clicked through to the course page was shown the review again, from the list read before.
  The database deleted it at once (`delete_my_rows`) and anyone else, or the same student after a reload, saw it gone.
  The reads are now kept `REVIEWS_CACHE_MS` (60 seconds), never when they failed, and read with `cache: "no-store"` so
  the browser's HTTP cache can't answer. `forgetPublicReviews()` empties them, and Your data calls it after any delete
  and the review form after a post, so the next page shows what the database holds. A review deleted from another tab
  or device shows on an open page for up to a minute: one request per course page a minute is far below what the
  database serves, and anything shorter would only save a request nobody notices. Reloading always shows the current list.

## Reviews: a class taught by a teaching assistant (2026-12-08)

- **D137.1 "A teaching assistant (TA)" in the Professor list.** Some sections are taught by a TA, who isn't in the
  course file, so the required professor (D134.7) left those students nothing true to pick. The form lists "A teaching
  assistant (TA)" after the professors, for every course, including those that list no professor. The review is
  posted with `professor` null and `ta` true (`private.reviews.ta`, which can't be true with a professor), so it counts
  for the course but for no professor: not their reviews, grade totals or best pick score (`reviewStats` skips reviews
  with no professor). The TA's name isn't asked: it isn't in any data we read, and naming a student could point to
  them.
- **D137.2 Shown and filtered.** A TA review shows "A teaching assistant" where a professor's name would be, and the
  filter's Professor list offers it as `by=ta` once a review has it.

## Reviews page: every review of a class first (2026-12-08, #437)

- **D138.1 All professors comes first.** Searching a class used to stop at "Pick a professor to see their reviews.",
  so a student had to open each professor in turn to read what a class is like. Now "All professors" sits above the
  professors and is picked to start (no `prof` in the link), showing the course page's Student reviews: the mean
  quality, the course tags picked most, the grade totals and the sort and filter bar with its professor filter. Its
  Write a review opens the form in place. Picking a professor shows their reviews by source as before (D84), and All
  professors goes back.

## A lighter site (2026-12-07)

- **D139.1 No "Use where I am now".** Getting there's button asked the browser for its position once. The owner
  found the position it gave too far off to plan from, so the walking and bus times started from the wrong place
  while looking right. A hall, a building or a dropped pin (D51.5) is where the student says, so those stay. The site no longer calls `navigator.geolocation` anywhere, and the privacy page says so.
- **D139.2 Code nothing uses is deleted, not kept for later.** Removed because no page, the MCP server or the API
  called them: `courseSummary` (Ask your AI already left course pages), `sectionsToWatch`, `showSummary` and
  `MIN_REVIEWS` (D119.7), `shortCollege`, `fmtDelta`, `GENED_CATEGORY_NAMES`, `HOUR_RULES_READ`, and the bell, bolt,
  rss and sun icons. Each had only its own unit test. git history keeps them if a page needs one again.

## Status changes go through pull requests (2026-12-07)

- **D140.1 The status workflow doesn't push to `main` for now.** `status.yml` committed `status/status.json` to
  `main` as GitHub Actions, but since the move to the organization the `main` ruleset can't let GitHub Actions through
  (D89), so every change it made was refused: on 2026-12-07 an update to the data incident failed and was posted in
  #440 instead. A token from a person's account was turned down because it stops working when it expires or the
  person leaves. So a change the check finds fails the run, which emails the people watching Actions, and its summary
  shows the change for a person to post in a pull request. Incidents are resolved by hand meanwhile.
- **D140.2 A deploy key later, kept away from everything else.** The `main` ruleset lets deploy keys through, so the
  key could push anything to `main`, force-pushes included. So it's a secret of the `status` environment (deployments
  from `main` only), and only `status.yml`'s `publish` job reads it: that job runs from `main`, never runs
  `tools/status.py` (the `status` job does, without the key or saved credentials), and stages only
  `status/status.json`. Deploy keys are off for the organization; once an owner turns them on, a write key titled
  `status.yml` saved there makes the workflow push again, with no other change. It must stay the only write deploy key.
- **D140.3 The deploy key is in place (2026-12-07).** Once deploy keys were turned on for the organization, the write
  key `status.yml` was added and saved as `STATUS_DEPLOY_KEY` in the `status` environment (deployments from `main`
  only). Its first push, an update to the data incident, reached `main` through the ruleset with no deploy, so the
  check opens and resolves incidents by itself again.

## Reviews page: one list, and My reviews (2026-12-07)

- **D141.1 A professor's reviews are one list.** On the Reviews page the students' reviews posted here and Rate My
  Professors' written reviews were two blocks with a gap between them, and Rate My Professors' quality and difficulty
  bars (D73.3) sat above its reviews. The owner asked for one list without the bars, scores or their labels: ours
  first, then Rate My Professors', each card saying where it's from, and a link to their page. The course page's
  professor rows keep their bars, and the professor list keeps its "RMP 4.4 from 31". This replaces "kept apart" in
  D84.10.
- **D141.2 My reviews.** The account menu links `/reviews/mine/`, the form's list of the reviews saved in this
  browser, without the form until you edit one. What the database holds stays on Your data.
- **D141.3 The reviewer ID comes with a warning.** Your data says not to show the keyed hash to anyone: anyone with it
  can ask a maintainer to delete every review and report stored under it.

## Fewer workflows, and the footer's contributors refresh weekly (2026-12-07)

- **D142.1 Two workflows go.** `branch-cleanup.yml` deleted a merged pull request's branch, which the repository's
  "Automatically delete head branches" setting already does; its manual sweep of older branches was rarely needed.
  `keepalive.yml` pinged the database twice a day; that ping is now a job in `review-checks.yml`, which already ran
  twice a day, so the database is still called twice a day. The owner asked for fewer workflows.
- **D142.2 The footer's contributors refresh every Monday.** `contributors.yml` runs `tools/contributors.py`, which
  sums commits across both repositories, leaves out bots, keeps the names already written, gives a new contributor
  their GitHub profile name (or login) and saves their avatar at 96 px. Nobody is taken off. Workflows here may not
  open pull requests (the repository's Actions setting is off), and checks don't start on a pull request a workflow
  opens anyway, so it pushes `chore/contributors-refresh` and keeps one issue with the link for a person to open it.
  The issue closes on the first run after the change is on `main`.

## Reviews: Lots of reading is red (2026-12-08)

- **D143.1 Lots of reading moves to red.** The maintainer asked on 2026-12-08: most students take a lot of reading as
  more work, like lots of quizzes and weekly homework, not as good news (D134.3). `COURSE_TAGS.bad` now starts with it,
  so the form lists Curved exams, Participation and Projects in green, then Lots of reading, Lots of quizzes and Weekly
  homework in red. Only the colour and the order change: the database's list (`private.review_course_tags_ok`) is the
  same, and reviews that picked it keep it.

## Reviews page: no Rate My Professors score, and the rest of a cut review (2026-12-08)

- **D144.1 No Rate My Professors score in the professor list.** The Reviews page's professor list showed "RMP 4.4 from
  31" under each name. The owner asked for it to go, like the bars (D141.1). The course page keeps its scores.
- **D144.2 A cut-short review links to the rest.** The data keeps the first 200 characters of each Rate My Professors
  review, ending in "…" when it's longer (D3.5, `SNIPPET_LEN` in the data repository's `pipeline/rmp.py`): the reviews
  belong to Rate My Professors and its reviewers, so the site quotes them and links to the source rather than copying
  them whole. The owner asked for a cut review to open in full; since the full text isn't in the data, a cut review on
  the Reviews page gets "Read all of it on Rate My Professors", a link to the professor's page there.

## The v* tag ruleset, with a deploy key for releases (2026-12-08)

- **D145.1 Tags are protected too.** `version-tags.json` (no `v*` tag made, moved or deleted by hand) waited since
  2026-11-30 (#146) because its bypass actor, GitHub Actions, can't be one in an organization (D89), and without it
  `release.yml` couldn't push its tag. It now lets deploy keys and admins through, like `main` (D140).
- **D145.2 release.yml tags with its own key.** A second write deploy key, titled `release.yml`, is
  `RELEASE_DEPLOY_KEY` in a `release` environment whose deployments are limited to `main`. Only the new `tag` job reads
  it: it checks the version files, then runs `tools.release publish`, which pushes the tag over SSH and creates the
  GitHub release with the job's token. The `release` job, which builds and publishes the MCP package and runs
  `npm ci`, starts after it without the key, so an npm package's install script can't read it. With the status key
  (D140) there are now two write deploy keys, each in its own environment; there should be no others.
- **D145.3 The ruleset files match what's on.** `main.json` listed GitHub Actions as its bypass actor, which was never
  applied; it now lists what the live ruleset has (organization admins, deploy keys, the Admin role and four apps the
  owner added), and `tools/test_rulesets.py` checks both files let deploy keys through and don't name GitHub Actions.

## Secrets come from the project account, and none are shared (2026-12-07, #333)

- **D146.1 The project account's, not a person's.** The Actions secrets that come from an account
  (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `NPM_TOKEN`) are made on the shared project account (#346), so
  they don't stop working when a maintainer's own login is revoked, as the first `SUPABASE_ACCESS_TOKEN` would have.
  The Cloudflare secrets are gone, and the token they held was revoked in the dashboard on 2026-12-07 (#342).
  docs/BACKEND.md (Secrets) lists every secret and where it lives.
- **D146.2 No organization secrets yet.** A secret more than one repository needs becomes an organization secret
  limited to those repositories. None does today: illini-scheduler/data checks out this repository without a token,
  since it's public, and has no secrets set (2026-12-07), so every secret stays on this repository or one of its
  environments.

## The nightly data reaches the site again (2026-12-08)

- **D147.1 The data repository's ruleset blocked the nightly export.** Its one ruleset covers every branch, so on
  2026-12-08 `nightly.yml` built and checked the export and then couldn't force-push `site-data` with the job's token
  (GH013), and the site kept December 5's data. The ruleset now lets deploy keys through, like this repository's (D140).
- **D147.2 A third write deploy key, in the data repository.** `SITE_DATA_DEPLOY_KEY`, the key titled `nightly.yml`, is a
  secret of illini-scheduler/data's `site-data` environment, deployments from `main` only. A new `publish` job takes
  the checked export as an artifact and pushes it; the `build` job, which installs from pip and runs the pipeline,
  never gets the key, and the workflow's token is now `contents: read`. This amends D145.2's "no others" and D146.2.
- **D147.3 The deploy starts at 6:30am Central, not 5:00am.** With Course Explorer's 120-minute budget
  (illini-scheduler/data#20) the data read takes about 2h20m: on 2026-12-08 it published at 5:26am, after the 5:00am
  deploy had shipped the old data. `start-site-deploy` now runs at 6:30am, after the read's 200-minute timeout
  (`supabase/migrations/20261208000001_deploy_after_data.sql`).
- **D147.4 The header test scrolls back up 40px, not 300px.** The course page scrolls only about 1,220px, and 300px back
  up went past the "On this page" bar's place whenever less than 244px of page was below it (the fonts on CI's runner,
  the term's sections). The bar was then in the page's flow, 24px below the header, and the test failed as "56 vs 80"
  (the 2026-12-08 deploy). A stuck bar is at least 40px past its place, so it stays stuck.
- **D147.5 Safeguards for the nightly data.** The deploy starts again at 8:00am Central
  (`start-site-deploy-retry`), so a flaky test or a late read costs an hour and a half, not a day. In
  illini-scheduler/data, the crawl pauses on a run of 202s instead of asking again 4 times a second (illini-scheduler/data#23),
  `nightly.yml` keeps the checked export for 7 days so a failed publish can be re-run without a new read, and the
  manual `publish-check.yml` checks the deploy key can still push.
- **D147.6 Course Explorer is read by subject (`mode=cascade`), checked against `mode=detail`.** On 2026-12-08 it
  answered 202 after about 560 course pages a term at 4 requests a second. The API's spec
  (https://courses.illinois.edu/cisapp/cisapi.yaml) says `/schedule/{year}/{term}/{SUBJ}.xml?mode=cascade` gives every
  course with all its sections, the same `SectionType` as `mode=detail`: about 373 requests a night instead of about
  9,330. Wade's dataset reads course by course, one request every 1.5 seconds, which would take about 3.9 hours, more
  than the 3am to 7am window. Technology Services named `mode=detail` (#408), so they're asked whether reading by
  subject is fine; until they answer, every subject is checked against one course read with `mode=detail`, and one
  that differs is read course by course (illini-scheduler/data#24). `CIS_MODE=detail` in its `nightly.yml` goes back.

## How the course is run, on reviews (2026-12-08, #456)

- **D148.1 Three optional questions.** A review can say how the final was given (in-person exam, online exam, final
  project, capstone or presentation, no final, other), where assignments were turned in, and whether the textbook was
  required, optional or not used. None is required, so they don't change the "n of 8 answered" count or `missing`'s
  required answers. `private.reviews` keeps them as `final_format`, `platforms` and `textbook`, and `course_reviews`
  shows them (`supabase/migrations/20261209000000_review_course_run.sql`).
- **D148.2 The platform list is only what course pages name.** `PLATFORMS` in `web/lib/reviews.ts` is Canvas,
  PrairieLearn, Gradescope, WebAssign and Blackboard: on 2026-12-08 the course descriptions in `data/course/` named
  them in 161, 14, 2, 3 and 3 courses. Mastering and zyBooks, in #456's first list, are named in none, so they're left
  out until a syllabus shows them. Anything else goes in **Other**: typed text of 1 to 40 characters, up to 3 picks in
  all. Typed text is checked for contact details (`contactProblem`) and starred for curse words and slurs
  (`filterComment`), like the comment, in the form and in the API.
- **D148.3 The step starts folded.** The form already reached the bottom of a 1280 by 800 screen, so the three questions
  as buttons added about 310px. Step 3, "How the course is run (optional)", is one row whose title opens it; it opens
  by itself when editing a draft that answered any of them. The left column's steps are 12px apart instead of 16px.
- **D148.4 A course's summary needs 3 answers.** The course's Student reviews show the most common answer to a question
  ("Final: in-person exam, 6 of 8 who answered") once 3 reviews answer it (`MIN_RUN_ANSWERS`), so one or two students
  don't read as how the course is run. For the platforms it's the one picked most. Ties go to the answer listed first.
  The summary follows the term and professor filters.

## The December 2026 security review (2026-12-08, #462)

- **D149.1 One review, grouped fixes.** A review of the API, the database and the site (#462) found seven problems
  (#463 to #469). The API and database fixes ship together; the Supabase dashboard settings (#463) and the site's
  Content Security Policy (#466) are separate.
- **D149.2 Contributors are checked on the server, against a keyed hash.** The site used to ship SHA-256 hashes of
  contributors' addresses (`CONTRIBUTOR_HASHES` in `web/lib/team.ts`). An address at Illinois is a NetID, which is short
  and guessable, so anyone could test NetIDs against the list offline and learn who runs the site (#464). The list is
  now the function secret `CONTRIBUTORS`, hashed with HMAC-SHA-256 and the secret `CONTRIBUTOR_HASH_KEY`, and the site
  asks `GET /v1/team/access` whether to show the link. Each entry has a handle and a role, so the page can say who you
  are without the address.
- **D149.3 Live reads: 10 a minute from one address, 30 and 12 a minute in all.** `GET /v1/seats`, `check_seats` and
  `GET /v1/departures` each make a request to someone else's server, so the general 60 a minute let one caller make the
  API ask Course Explorer 60 times a minute from every instance (#467). 10 is more than a student checking a schedule
  needs. Course Explorer answered 202 at about 4 requests a second (D147.6), so 30 a minute in all stays far below; MTD's
  feed is cached for 30 seconds, so 12 a minute is plenty. The total is counted in the database (`public.take_outbound`)
  because each instance of the function has its own memory. If the database can't answer, the read goes ahead: a
  failed count shouldn't break a seat check.
- **D149.4 What three reports hide, and 10 reports a day.** Three sign-ins could hide any review at once by reporting
  it as spam (#468). Spam and off-topic are judgment calls a maintainer makes within 2 days; a personal attack or a named
  student or TA harms someone now, so only those hide a review at once. 10 reports a day is more than any student
  needs and stops one person working through the reviews of a course.
- **D149.5 Every route and grant on an allow-list.** Each API route says whether it's public, for a student or for a
  contributor, and a test fails when a route isn't listed (#469). The database test fails when the public key or a
  signed-in browser can reach anything but `keepalive()` and the three public review views. A bad `%`-escape in an
  address answers 400 and a route that throws answers 500 JSON, logging only the route, never the address (#465).
- **D149.6 Only the sign-in methods the site uses are on, and the status check keeps it so.** On 2026-12-08 the public
  `/auth/v1/settings` showed the Email provider on with sign-ups open: anyone could make the project email any
  `@illinois.edu` address, and unconfirmed accounts sat in `auth.users` (#463). The owner turns it off in the dashboard;
  `tools/status.py` reads the settings each run and opens a quiet incident while `email`, `phone` or `anonymous_users`
  is on. The "before user created" hook `public.hook_illinois_only` refuses any other domain before an account is
  made, once it's turned on.

## A Content-Security-Policy in every page (2026-12-08, #466)

- **D150.1 A meta tag with per-page hashes, made after the build.** GitHub Pages sends no headers, so the policy is a
  `<meta http-equiv="Content-Security-Policy">` that `web/scripts/csp.mjs` puts in every page in `out/` after
  `next build`, right after `<meta charSet>`. Next's static export writes a few inline scripts per page (the Turbopack
  runtime and `self.__next_f.push(...)`), different on every page, so each page gets the SHA-256 of its own; no
  `'unsafe-inline'` and no `'unsafe-eval'` for scripts. `npm run build` then runs `csp.mjs --check`, which fails the
  build when a page's inline script isn't in its policy. `connect-src` is the Supabase project, `api.github.com`,
  `raw.githubusercontent.com` and `tiles.openfreemap.org` (`CONNECT` in the script). Styles are `'self'` only: the
  built pages have no `style=` attributes and no `<style>` tags, and React and MapLibre set styles through the DOM,
  which a policy doesn't block. It's a second layer: the review found no way to inject a script.
- **D150.2 The sign-in, Your data and contributors pages refuse to show in a frame.** `frame-ancestors` only works as a
  header, so `FrameGuard` shows a link to open the page in its own tab instead of the page when `window.top` isn't
  the page itself.

## The second security pass (2026-12-08, #470, #472, #473, #475, #476)

- **D151.1 What a student enters stays after `#`.** The degree checklist and the schedule builder kept taken courses,
  AP, IB and test scores, CRNs and rules in the query string, so every load sent them to GitHub Pages, and same-origin
  requests carried them in the Referer header (#475). They now live after `#` (`web/lib/linkstate.ts`), written with
  `history.replaceState`; the MCP server's `open_on_site` links use `#` too. A `?` link from before is read once and
  moved behind `#`, and is read until 2027-12-01 (LIMITATIONS). Opening another share link in the same tab changes only
  the fragment, which doesn't load the page again, so a `hashchange` the page didn't make reloads it. An anchor
  (`#sections`) and the old-site handover (`#old-site=`) aren't state.
- **D151.2 6 schedule builds a minute, 1 second each, 10 minutes of memory.** One build could use about 1.5 s of CPU,
  so one address at 60 requests a minute could use 90 CPU-seconds a minute of a shared free function (#472). The
  hosted API and MCP server allow 6 builds a minute per address, search for at most 1 second (the site's builder, on
  the student's own computer, keeps 1.5 s), and answer the same courses and rules from memory for 10 minutes or until
  `built_at` changes. A search that stops early says what to tighten. `locked_crns`, `blocked_times` and `days_off`
  take at most 20, 30 and 7 items.
- **D151.3 Links from the data go only to https addresses on known hosts.** `rmp.url`, the degree's `source`, the
  sample sequence and course map, a rule's `source` and the credit tables' `source` come from scraped pages; a
  `javascript:` address there would run on the site when clicked (#473). `safeHref` in `web/lib/format.ts` allows only
  `https:` on `illinois.edu` and its subdomains, or `www.ratemyprofessors.com`, with no user name; `DataLink` shows the
  words as plain text otherwise. GitHub run links on the contributors' page must be on `github.com`.
- **D151.4 The site deploys only the files it reads.** GitHub Pages serves every file in `web/public/data/` on the
  site's origin, which holds the sign-in, so an `.html` file or an XHTML `.xml` file on the `site-data` branch could
  run script there (#470). `tools/site_data_check.py`, run by `tools/site-data.sh` before the data replaces the old
  copy, allows only top-level `.json`, `course/<SUBJECT>/<n>.json`, `degrees/<id>.json` and the seat feeds
  `feeds/<SUBJECT>/<n>.xml`; no symlinks, hidden files or executable bits; every JSON file parses; every feed is a
  plain `<rss>` document with no DOCTYPE, entity, stylesheet, script or XHTML, SVG, MathML or XSLT namespace; and the
  file count and size stay within 20% of 14,511 files and 58.9 MB (the 2026-12-08 export), raised on purpose when the
  export grows. A new kind of file in the data repository needs a line here first.
- **D151.5 No job with a deploy or publish secret installs packages.** `npm ci` runs every dependency's install
  scripts, and an install script can leave a file or a `PATH` entry a later step runs (#476). `api.yml`'s deploy job
  now takes the test job's bundle; `release.yml` builds both tarballs in a `pack` job with no secret and read-only
  permissions, and the jobs that publish install nothing; only the `npm` job has `id-token: write`, for trusted
  publishing with provenance, after which `NPM_TOKEN` is deleted. `review-checks.yml` reads the count from the new
  public `GET /v1/reviews/waiting`, which answers only the number its issue already shows, so it needs no account
  token. `tools/test_rulesets.py` checks every workflow.

## The contributors' page moderates and watches (2026-12-09, #457, #458, #459, #460, #461)

- **D152.1 Decisions come from the page, under the contributor's handle.** `POST /v1/team/reviews/{id}/decision` calls
  `public.decide_review` with the service key and the handle from `CONTRIBUTORS` as the moderator, so the history names
  a GitHub handle and never an address. 30 decisions an hour per address is far over a real queue and stops a stolen
  sign-in from clearing it in seconds. The SQL editor stays as the fallback.
- **D152.2 Two or more reports within an hour is a mass-reporting signal.** `reported_reviews` now also gives
  `last_reported`; the page warns when every waiting report came within an hour of the first. It only warns: the
  maintainer still decides.
- **D152.3 Three roles, enforced by the API.** `owner`, `maintainer` and `viewer`, amending D127, where every
  contributor saw everything. A viewer's answer never reads the queue, so the review text isn't sent; an unknown role
  is a viewer, the least, and `moderator` is read as `maintainer`. The Supabase links show for the owner only.
- **D152.4 Red means no 204 from GitHub in 26 hours.** The data read starts once a day; 26 hours leaves 2 hours for a
  late start before the card turns red. GitHub's answers are copied from `net._http_response` every 15 minutes because
  it keeps them 6 hours; notes older than 30 days are deleted. Any sign-in older than 2 hours is red, since the hourly
  cleanup deletes them at 2 hours. Email, phone or anonymous sign-in turned on is red (#463).
- **D152.5 The Work card reads GitHub in the browser, 10 minutes at a time.** No token and no server: each answer is
  kept in `sessionStorage` for 10 minutes, at most 10 pull requests' checks are read, and the card says when GitHub
  refuses (60 unsigned requests an hour per address).

## The status check started by the database (2026-12-09)

- **D153 The database starts the status check every 30 minutes.** The site showed data from 2026-12-05 until
  2026-12-09. The `data-stale` check (48 hours) caught it, but GitHub ran `status.yml`'s 30-minute schedule 9 times in
  the 3 days to 2026-12-09 instead of 144. A pg_cron job, `start-status-check`, now starts it every 30 minutes through
  `private.start_workflow` as D128 starts the nightly runs, passing the hour it is in Champaign so it is always due. The
  GitHub schedule stays as the backup. `status.yml`'s check job now reads `main` as it is when the job runs, not when
  the run was started, so a run that waited behind another can't write over that one's change.

## Accounts save plans and settings while signed in (2026-12-10, #151, #152, #153, #154)

- **D154 Signing in saves a student's plans and settings to their account; the owner approved it.** Until now
  everything a student entered stayed in their browser. Now, while they're signed in, the keys in `SYNC_KEYS`
  (`web/lib/saved.ts`: plans, the cart, schedule rules, My courses, About you, score weights) are saved to one row of
  `private.saved_data`, exactly as the browser keeps them (compressed since D154.6). The row is under an HMAC-SHA256 of
  `account:` and the address, keyed with `REVIEWER_HASH_KEY`, so it can't be matched to the reviewer hash on reviews.
  Only the service role reads it, through `GET`, `PUT` and `DELETE /v1/me/saved`. Where a student lives, review drafts
  and hidden banners never go there. Sign-in stays Google or Microsoft with an Illinois address (D100, D125): #151's
  email link isn't built, since it would need another provider and mail sending.
- **D154.2 A notice comes before the first sign-in.** The sign-in page first shows what an account keeps, where (a
  private database only the site's server reads), and that it's never sold, shared, shown or used for ads or AI. "I
  agree" goes on to the providers; "Don't show this again" saves `illini-scheduler:account-notice:v1` so it's skipped
  next time. A sign-in started from a review or Your data goes straight to the provider only when one provider is on
  and the notice was hidden.
- **D154.3 The first sync merges, after that the newer side wins.** The first sync in a tab merges the account and the
  browser and never overwrites: a plan with the same name and the same courses is kept once, one with other courses
  comes in as "(this device)", the account's plans come first and anything past 10 is left out and counted; My courses
  keeps every course from both. The tab then remembers a fingerprint of what it saved (`illini-scheduler:account-sync:v1`,
  sessionStorage). If only the account changed, the browser takes it; if only the browser changed, it's saved; if both
  did, they're merged again. A change is saved 2 seconds after the page sees it (it looks every 3 seconds), and the
  account is read on load and when the tab is focused. A failed sync keeps the browser's copy and tries again later.
- **D154.4 Deleting is two places.** Your data shows the row as stored, downloads everything as JSON, and deletes the
  saved data (then signs out, or the next sync would save it again). "Delete everything" asks the student to type
  `delete`, deletes their reviews, reports and saved data, and signs them out everywhere; the browser's own copy stays
  until they delete it below. A sign-in deleted after 2 hours (D105) leaves the saved data for the next sign-in.
- **D154.5 A failing sync backs off.** A tab whose sync fails waits 30 seconds before the next try, doubling to 10
  minutes at most (`retryDelay` in `web/lib/account.ts`), and stops once the API answers 401 or 403, until the tab
  signs in again. Without this, a save that keeps failing (the server down, more than 100 KB) sent a request and a
  sign-in check every 5 seconds from every open tab.
- **D154.6 Saved data is compressed, 50 KB an account, and what doesn't fit stays in the browser.** Supabase's free
  database is 500 MB, and 100 KB of uncompressed JSON an account would fill it at 5,000 students. The site now sends
  the gzip of the values' JSON (`packSaved` in `web/lib/saved.ts`, the browser's own CompressionStream) and the
  database keeps those bytes, at most 50,000, so 10,000 full accounts fit; plans shrink about 5 to 10 times, and most
  accounts take a few KB. When they don't fit, plans are left out from the last one back (never the active one), and
  the schedule, My courses and settings always go (`packForAccount` in `web/lib/account.ts`). The plans left out stay
  in that browser only: the tab remembers their ids and puts them back when it takes the account's copy, and Your data
  says how many. The API unpacks every upload with a 500 KB cap before saving, so a small upload that unpacks huge (a
  "zip bomb") is refused and only `SYNC_KEYS` are ever stored. Rows saved before keep their uncompressed `data` until
  their next save.
- **D154.7 Saves are counted per account in the database, and an unused account is deleted after a year.** The API's
  60 a minute per address is counted in each instance's memory, so it doesn't bound writes to the database. `save_packed`
  now takes 30 saves a minute per account, counted in the row across every instance (the site saves at most one every
  few seconds), and answers `too_many`, which the API sends as 429. Saved plans shouldn't outlive their student: the
  daily pg_cron job `forget-unused-saved` deletes an account neither read nor saved for 365 days, and reading an account
  notes when (`seen_at`, at most once a day). The privacy page says so.
- **D154.8 Plans past 10 in a merge are kept in the browser, not lost.** When a browser and an account together have
  more than 10 plans, the plan list keeps 10 (the account's first). Until now the browser's extra plans were deleted.
  They're now kept in `illini-scheduler:plans-overflow:v1` (20 at most, never sent), and Your data lists them with Bring
  back, once the list has room, and Delete.

## The third security pass (2026-12-10)

- **D155.1 Each message of an MCP batch counts toward the 60 a minute.** `POST /mcp` takes a JSON-RPC batch of up to
  100 messages (the MCP SDK's `MAX_BATCH_SIZE`), and the per-address limit counted the request once, so one address
  could make 100 tool calls for each of its 60 requests: 6,000 a minute. Schedule builds (D151.2) and seat checks
  (D149.3) were already counted per call; searches, courses and gen-eds weren't. The API now counts every message past
  the first, and a batch that goes past the limit is refused whole with 429. MCP clients send one message a request
  (the 2025-06-18 protocol dropped batches), so they don't notice.
- **D155.2 A student's daily caps on reviews and reports are taken one at a time.** `post_review` (10 reviews a day,
  D149.4) and `report_review` (10 reports a day) count today's rows, then insert. Requests from one student sent at the
  same moment each counted before the others' rows were committed, so a burst could get past either cap. Each now
  takes `pg_advisory_xact_lock` on the student's keyed hash first, so one student's posts run one after another; other
  students don't wait. The bodies moved unchanged to `private.post_review` and `private.report_review`, which only
  the `public` functions can run; a later change to either body is made there.

## A stalled Pages deploy is tried again (2026-12-10)

- **D156 The deploy job tries `deploy-pages` twice.** Deploys usually take under a minute, but GitHub Pages sometimes
  sits on `syncing_files` until `actions/deploy-pages` gives up at 10 minutes, a limit the action won't raise (runs on
  2026-12-09 19:32 and 2026-12-11 02:42 UTC failed this way after the build and every browser test passed). The action
  cancels its deployment when it times out, so the job now deploys the same artifact a second time before failing.
  The second try can't be `deploy-pages` again: it names its deployment after the commit, so a second run finds the
  deployment it just cancelled and polls an empty status for 10 minutes (the 6:30am and 8am Central runs on
  2026-12-11). The retry calls `POST /repos/{owner}/{repo}/pages/deployments` itself under the name
  `<sha>-retry-<attempt>` and waits up to 30 minutes, so a slow sync now costs up to 40 minutes instead of a day's data.

## The r/UIUC signal is removed (2026-12-12, issue #505)

- **D157 Reddit's data is out of reach, so the job is deleted.** D31 built the r/UIUC course and instructor signal and
  left it switched off until Reddit approved Data API access. Reddit gives tokens only to apps it approves under its
  Responsible Builder Policy, and its Data API Terms limit use to the approved case, so a student project has no
  realistic way in. The job never ran and the site never showed its data, but it cost 1,278 lines, a weekly workflow
  and four secrets, so illini-scheduler/data#34 deletes it. D31 stays as history. What students say about a course
  comes from reviews posted on the site (#128).

## Every published term is open until its last day (2026-12-12, issue #500)

- **D158 Open terms follow what Course Explorer publishes.** meta.json `open_terms` lists every term Course Explorer
  has published whose last day of instruction (`term_dates.<term>.end`) hasn't passed, summer and winter included, and
  always `next_term`. A term closes the day after its last day of instruction, not at the end of finals, because no
  one plans classes for a term whose classes are over. The site, the MCP server and the API read the list and name no
  term in code. The list follows publishing, not the month: when Course Explorer publishes a term isn't fixed, a term it
  hasn't published has no sections to plan with, and one it has published is one students are already planning.

## New database objects start closed (2026-12-13)

- **D159 Nothing new in the database is open by default.** Supabase grants the public key and signed-in browsers every
  table, sequence and function a migration makes in `public`, and Postgres lets anyone run a new function, so each
  migration had to revoke by hand (D149.5). `20261213000001_default_privileges.sql` turns those defaults off: a new
  object is reachable only through an explicit `grant`. `access.test.sql` makes a table and a function and fails if
  either is open, and fails when a security definer function doesn't fix its `search_path`. After each deploy,
  `api/scripts/access-check.mjs` calls every function the migrations make in `public` with the public key, read from
  the migrations rather than a list that had fallen 7 functions behind.

## The four-year plan gets a page of its own (2026-12-13, issue #526)

- **D160 One plan, two places to see it.** `/plan/` shows the same plan as the degree checklist's "Plan by term" box:
  both read My courses' `plan` (lib/plan.ts) through `useChecklist`, so My courses, AP and IB credit and the program
  count the same way, and a share link from either page opens the same plan. A second copy would have let the two
  drift apart. The page is in the Plan menu between the degree checklist and the schedule builder, the order a
  student goes from what's left, to when, to which sections.
- **D160.1 Terms in rows by school year.** A row is fall, winter, spring and summer of one school year, the way
  students and the catalog's sample sequences count years, so "2027-28" holds Fall 2027 to Summer 2028.
- **D160.2 Winter terms.** `2028-wi` is the January session before spring 2028. Winter terms show when the student
  switches them on (`gw=1` in the link, `gw` in the saved list) or when one holds a course, as summers already do.
  Old links and lists have no `gw` and open as before. A graduation term is still a fall or a spring.
- **D160.3 Adding from elsewhere.** Add to plan on a course page and on each degree checklist option offers the plan's
  terms, or the next 4 years of falls and springs (and summers and winters when switched on) before a graduation term
  is picked. A course already planned moves; one in My courses has no button. The schedule builder's Add to four-year
  plan puts the cart's courses into the term it's building, only for the next term or later (what a student takes now
  goes in My courses as in progress), leaves a course already planned in another term where it is, and says so.

## Students' reviews on the home page (2026-12-13)

- **D161 A sliding row of reviews under the search.** The home page reads the newest 200 approved reviews from the
  public `course_reviews` view (the same view and key course pages use, D101), and shows 12: only ones with a comment of
  30 or more characters, at most 2 per course, picked at random on each visit. Each card names the class (code and
  title) and its professor, from the course's file in `data/course/`; a TA review says "A teaching assistant" and one
  with no professor says neither. The row moves left to right at about 1 card per 7 seconds, stops on hover, on focus
  and with Pause, and doesn't move for `prefers-reduced-motion`. When the view can't be read or has no such review,
  the row isn't shown. Nothing a student enters is sent: the page only reads.

## Syllabus facts on reviews (2026-12-14, #529)

- **D162 Facts, never the syllabus.** Instructors own the copyright of their syllabi (Senate statement GP.18.04,
  2019-04-22), and the Student Code, § 1-302(t), bars a student from distributing "copyrighted lecture notes or other
  course materials without the express permission of the copyright holder". So the site takes no file and no pasted
  text. A review may carry `syllabus`: answers to fixed questions (the grade split, midterms, dropped scores, cutoffs,
  attendance, late work, extra credit, group work) that a student who took the class reports, like the rest of a
  review. The one link it keeps is an `https` address anyone can open; sign-in hosts (Canvas, Box, Google Drive,
  OneDrive, SharePoint, PrairieLearn, Gradescope and others in `LOGIN_HOSTS`, `web/lib/syllabus.ts`) are refused, and
  nothing is copied from it.
- **D162.1 Part of a review, so signed in.** The facts are a step of the review form (folded until opened, like D148.3),
  not a separate form: they need the same @illinois.edu sign-in, keep only the keyed hash, and are covered by reports,
  Your data and deletes already. About 300 bytes a review, a `jsonb` column on `private.reviews`; 40,000 sets take
  about 12 MB of the free plan's 500 MB, so nothing is compressed and no Storage bucket is used.
- **D162.2 Shown once checked or matched.** A review's rating and comment show at once, as before; its facts wait
  (`facts_status`). They show once a maintainer or the owner approves them, or once another approved review of the same
  course, term and professor (or both by a TA) gives weights that name the same parts, each within 2 points; then
  every waiting set that matches is approved. Made-up answers are very unlikely to match another student's. A set with
  a link always waits for a person, who opens it to check it needs no sign-in.
- **D162.3 Contributors decide.** The contributors page's Syllabus facts card lists waiting sets, oldest first, with
  Approve and Reject and a reason (`POST /v1/team/reviews/{id}/facts`, `public.decide_syllabus`), kept in
  `review_decisions` as `approve_facts` or `reject_facts`. A rejection hides only the facts; the review stays. A viewer
  sees only how many wait.
- **D162.4 What pages show.** For each professor, only the latest term with approved facts: the split most students
  gave (with how many gave it when they differ), and the most common answer to each other question, "from N students",
  with "What students report, not the syllabus itself."

## Step 3 of the review form (2026-12-15, #535)

- **D163 Midterms are how the course is run.** Step 3 asks how many midterms (None, 1, 2, 3, 4 or more) and, when
  there were some, where (in class, evening exam, CBTF, online, take-home), as one-tap answers like the final. They
  leave the syllabus facts (D162), which keep only what's in the syllabus: the grade split, drops, cutoffs and
  policies. No posted review had syllabus facts when this changed, so nothing moved.
- **D163.1 The final's Other is typed.** Picking Other opens a box for what it was, 1 to 40 characters, checked for
  contact details and starred like the comment (`final_other`); cards say "Final: <what they typed>". Text without
  Other is refused. The course summary still counts Other as one answer, not by what was typed.
- **D163.2 "Assignment platform".** The form and cards call it that, which says what it is in two words.

## Review cards (2026-12-15, #536)

- **D164 Numbers as bars.** A review card shows quality and difficulty (out of 5) and hours a week (full at 20,
  `HOURS_FULL`) as bars, from the mockup for #539 (`review_mockup.html`, not in the repository). Each bar is one of five colors, `--color-level-1` (data red) to
  `--color-level-5` (Prairie green): quality as given, difficulty turned around, hours in bands (3 or less, 6, 10, 15,
  more), `levelOf` in `web/lib/reviews.ts`. The value is printed beside every bar and each is a `meter` with a label,
  so color is never the only cue. Reviews from before quality was asked show no quality bar.
- **D164.1 Not from the mockup.** No posting date (the public view doesn't keep it, D101), no grade on another
  student's review (D134), no remove button on a posted review (only My reviews removes it from the browser), and the
  site's fonts and tokens.

## A review's Details view (2026-12-15, #537)

- **D165 Details is a dialog.** Each review card, public or your own, has Details, which opens a native `<dialog>`
  (`web/components/ReviewDetails.tsx`) with the course's title, code and term, the professor, tags, bars and summary,
  then Course details in two columns (`courseDetails` in `web/lib/reviews.ts`: the final, midterms, assignment
  platform, textbook, hours, major, attendance, take again, each "-" when not answered, D166), the syllabus facts and
  the whole comment. `showModal()` keeps focus inside, Escape closes it and focus goes back to Details. At 375px it
  fills the screen. Its contents exist only while it's open, so the page doesn't hold the card's text twice.
- **D165.1 What it never shows.** Who wrote a posted review or when (D101), and a grade on anyone else's review (D134).
  Your own draft shows your grade, marked "only you see this", and Edit for one not yet posted, which closes the view
  before opening the form. A posted review has Ask for removal on the card and in Details (D166).

## One review card (2026-12-15, #544)

- **D166 Every page uses `ReviewCard`.** A course page, the Reviews page, the home page's strip and My reviews show a
  review the same way (`web/components/ReviewCard.tsx`): "ATMS 120, Fall 2026" with the professor under it, tags,
  the Quality, Difficulty and Hours a week bars (all three; an empty bar and "-" for one not given, like quality on
  reviews from before it was asked), take again, major and attendance on one line with dividers, a rule, the comment,
  and a row with Details and the page's own links. How the course is run, the syllabus and your grade are in Details.
  The home page reads the whole row of `course_reviews` for this, and cuts the comment to 4 lines.
- **D166.1 No Report button, and Ask for removal is only the link.** The owner asked for fewer links on each card.
  Ask for removal opens the mail app with the review's id; the address is on the Privacy and Terms pages. `POST
  /v1/reviews/{id}/report` and the three-report rule stay for links already sent, and a contributor can still hide a
  review.

## Reviews strip, one gen-ed section, one list of courses taken (2026-12-15)

- **D167 The home strip's cards always link.** The moving copy of each card was `inert`, so the link worked only while
  the original was on screen. Neither copy is inert now (the copy is hidden from screen readers). Keyboard focus and
  an open Details view pause the strip while they last; they no longer turn it into a scrolling row for good, only
  the pause button and reduced motion do.
- **D167.1 A card shows every tag on one row you can drag.** The course's tags first, then the professor's, on one
  row of fixed height so cards line up (an empty row for a card with none). The mouse drags it sideways with a grab
  cursor; touch scrolls it. This replaces a first cut that showed only 3 tags.
- **D168 "Plan by term" is off the degree checklist.** `/plan/` is the one place for the plan (D160). The checklist keeps
  the Add to plan menus and says when each requirement is finished.
- **D168.1 General education is one section.** `GenedSection` lists the gen-ed groups once after every major and
  minor, from the first program's results, because they are the same for all of them. `/plan/` shows What you've
  taken (the checklist's `TakenPanel`, one My courses), so a course is added once.
- **D168.2 Add to plan warns about a term the course doesn't usually run in (#116).** It still adds the course: the
  pattern comes from the last four years of Course Explorer and can be wrong. The warning is under the button for as
  long as the course is planned there. The course page's menu has no pattern yet, so it doesn't warn.

- **D169 My reviews reads posted reviews from the database, signed in only.** A signed-out student sees a sign-in
  prompt and nothing else. Signed in, `MyPostedReviews` (`web/components/MyPostedReviews.tsx`) lists the rows GET
  /v1/me returns, with the same `ReviewCard`, and Delete calls DELETE /v1/me/reviews/{id}, then reads the list again.
  Once a review is posted the browser keeps no copy of it (`readDrafts` drops old posted copies), so no page can show
  a review the database no longer has. Drafts never posted stay in the browser only, as before, shown under the posted
  ones once signed in.

- **D170 The team's reviews from before 2026-12-15 04:02 UTC are deleted.** Every review then in the database (9
  approved, ATMS 120 to STAT 107, Fall 2026) was the team's own, posted while the flow was built. The owner asked for
  all of them to go. `20261215040000_delete_team_test_reviews.sql` deletes them by `created_at`, so a review posted
  after the cutoff stays. There is no undo beyond Supabase's own backups.

## One hash per review (2026-12-15, #531)

- **D171 No two of a student's rows share a hash.** This replaces D100's one hash per student. A review's `reviewer`
  is HMAC(key, `review:` address | subject | number | term), a report's `reporter` is HMAC(key, `report:` address |
  review id), so one review per course and term and three different reporters still hold. Before, anyone with a copy
  of the database could see that one ID wrote 6 reviews and 2 reports; now they see 8 unrelated values.
- **D171.1 Your data and My reviews find rows by numbered slots.** Each review, report and deletion note takes one
  of the student's 300 slots, `owner` = HMAC(key, `owner:` address | n). The API sends all 300 and the database gives a
  new row the first free one. Chosen over keeping the list in `private.saved_data` (the issue's option 1) because the
  list can't fall out of step with the rows: a delete or a moderator's decision needs no second write. 300 covers 10
  a day for a month; at 300 posting answers `full` (409) until the student deletes some. A deletion note keeps its
  review's slot, so it still shows on Your data.
- **D171.2 The daily caps count under a day's hash.** `private.daily_counts` keeps HMAC(key, `day:` address | UTC
  date) and two counts; rows go once the day is over. Deleting a review doesn't give its count back.
- **D171.3 Old rows are rehashed when their student next looks.** The address isn't stored, so rows from before #531
  keep the old per-student hash until the student opens Your data or My reviews; the API then sends each its new hash
  and a slot (`public.adopt_mine`). Until then they still list, delete, count as posted for their course and term and
  as reported for their review. Nothing is dropped.
- **D171.4 The old functions stay one release.** `my_rows`, `delete_my_rows`, the three-argument `report_review` and
  a `post_review` without `today` work as before, so the API deployed before the migration keeps working until the
  new one is. A later migration drops them.
- **D171.5 Emailed deletion requests name review keys.** There is no single reviewer ID to send; Your data lists each
  review's own `reviewer` hash and fills them into the email. Not the public id: `course_reviews` shows it to everyone,
  so it would let anyone ask for anyone's review to go.
- **D171.6 Review ids are taken in one written form only.** A report's hash is made from the id in the URL, and
  Postgres reads one uuid written several ways, so the routes take only the lower-case 8-4-4-4-12 form; otherwise one
  student could report a review as three.

## Panning the review strip, and courses offered in a picked term (2026-12-21, #564, #566)

- **D172 The reviews strip moves by scrolling.** The CSS animation in D161 restarted from the newest card on pause.
  The strip is now a scroll area moved a little each frame, so a pause holds it mid-card, a drag pans it and it
  carries on from there. It holds enough copies of the cards to fill the page, and wraps by one set, which looks the
  same. Reduced motion still starts it paused.
- **D172.1 A term without a schedule doesn't filter.** "Only courses offered in" reads next term from `geneds.json`,
  and winter and summer from `winter.json` and `summer.json` when they hold that term's published schedule. For any
  other term, such as next fall, the list stays unfiltered and says why, since last year's offerings aren't a schedule.

## Summer hour limit (2026-12-22, #547)

- **D173 The summer limit is in credit hours, and Grainger's rule is named.** A student reported a limit of three
  summer courses; no UIUC page says that. The Registrar, LAS and Fine and Applied Arts give 9 hours without overload
  approval, and Grainger permits no summer overload, so the summer warning says so and links Grainger's page. The
  site doesn't ask a student's college, so every student sees that sentence.

## What you'll need to buy, on the Sections tab (2026-12-23, #62)

- **D174 At the top of the Sections tab, for the picked term.** The list is per term and sometimes per section, and the
  Sections tab already follows the term tabs and lists the sections, so the block sits above its table. "Before you
  register" shows only next term and would add a fourth row to the course page's first view (Part 5).
- **D174.1 Only what the export has.** Each item shows its title, need (left blank when the source doesn't say), price
  with its read date, the sections it's for by code, and the quoted sentence with its source. Author, edition,
  formats and ISBN wait for the bookstore's list (#59, #60), so there's no ISBN copy button yet.
- **D174.2 Never "nothing to buy".** A term with no items says "No materials list found", and every term links the
  syllabus and the bookstore's Shop Course Materials page (`BOOKSTORE_URL` in `web/lib/materials.ts`), since most
  courses list nothing in Course Explorer.
- **D174.3 iClicker in one line.** The option comes from the item kinds: the remote, the app, either, or not stated.
  The campus guide's rules (`iclicker_notes` in `meta.json`) are word for word in an `Info` popover, not a paragraph.

## Course page trims, sharing and gen-ed ticks (2026-12-28, #581 to #587)

- **D175.1 Professors start closed.** This replaces the first part of D122.4: the page no longer opens the top
  professor's row, on load or after a term switch. A click, the header's best pick or a `#prof-...` link opens one.
- **D175.2 The score is its own button.** A professor's score opens the breakdown (`Info` with a `trigger`), so it has
  no (i) beside it. Other numbers keep theirs.
- **D175.3 Light only.** The site declares `color-scheme: only light`, the browsers' documented way to be left out of
  automatic dark mode. The white links in #584 and #586 weren't reproduced, so this cause isn't confirmed.
- **D175.4 Share with what the device has.** On a touch device with `navigator.share`, `ShareButton` opens the share
  menu; elsewhere it copies the link. It's on course pages, the schedule builder, and the degree checklist and plan
  page. Points for sharing aren't part of this.
- **D175.5 A gen-ed tick is the whole requirement.** No course or hours are picked with it, so it adds no credit
  hours. It's saved with the hand-checked requirements (`MyState.ticked`), so reloads, share links and accounts carry
  it. A gen-ed that courses already fill shows ticked and locked.

## Fewer boxes in step 2, underlined header notes (2026-12-28)

- **D176.1 Header numbers lose their (i).** The line under the number (students and terms, seat status) is underlined
  and opens the source note, like a professor's score (D175.2). A line that already holds a link keeps the underline on
  the number instead.
- **D176.2 Exam credit is a list, not cards.** One row an exam. The table's name and date, what unticking does and
  CITL's notes sit under "About this credit"; the DARS estimate line stays in view. Copy share link moved up beside
  "My courses".

## Estimated materials cost, and AI apps by web address (2026-12-28, #63)

- **D177.1 What the estimate counts.** Items marked `required`, the cheapest priced `choose-one` item, and Day1Access,
  which has no `need` but is charged unless the student opts out (D78.2). Recommended, optional and free items are
  left out. It uses what the export has now (D78, D174.1): formats and ISBNs still wait for the bookstore (#59, #60).
- **D177.2 Once, not twice.** One iClicker, laptop or calculator covers every course. A course that takes either
  iClicker option, or doesn't say which, is covered by the one another course needs. Day1Access counts once a course,
  at the higher price, since a lecture and its discussion can each print the charge a few cents apart (HDFS 105:
  $45.88 and $45.75). A price such as "$45.88 and $61.00" is added up.
- **D177.3 Never $0.** With no price it says "Not listed". With an unpriced item, or a course with nothing listed, it
  says "From $45.88", and the (i) names them.
- **D177.4 The hosted server comes first on the AI page.** ChatGPT, Gemini, Perplexity, Grok and Mistral on the web
  take only a web address, and it needs no Node.js. Each app's steps are from its own help pages, read 2026-12-28.
  These apps can send many students' requests from a few addresses, which share the per-address limits (D151.2), so
  the page says to wait a minute or run it locally.
- **D177.5 The bookstore's Day1Access list is copied by hand, only where it disagrees.** Its terms of use allow only web
  browsers, no scrapers or other tools, so the pipeline doesn't read it unless the bookstore agrees (#59). A person
  copied the Fall 2026 and Spring 2027 lists on 2026-12-28, and each difference was checked against Course Explorer's
  text that day. `web/lib/bookstore-day1.json` keeps only the courses with a difference: another price (FIN 221 in the fall:
  $133.12, Course Explorer $45.88), or a course only one list has (BUS 101 in the fall). `day1Mismatches` shows both
  prices on the course page and in the builder's (i), with the date, and stops once Course Explorer agrees. The estimate
  still adds up Course Explorer's price, since it's read every night and the copy isn't.
- **D177.6 A price both lists have says it's confirmed.** Course pages and the builder's (i) say "Confirmed price" and
  name the two sources, with the date the bookstore's list was copied. So `bookstore-day1.json` now holds the whole
  copied list, not only the differences. It's confirmed only when the bookstore has that price for every section the
  price covers. A course the bookstore lists twice at one price (MCB 461 in the fall) and one with two prices on Course
  Explorer (THEA 101) are left out: neither confirmed nor called different.

## Privacy and terms, rebuilt (2026-12-28)

- **D178.1 Our own words, a usual structure.** Both pages have the parts people expect of such pages (a contents list,
  fair use, who owns what, links, no warranty, changes). The Illini Union Bookstore's terms suggested what to cover;
  none of its text is copied, since it's theirs and describes a store. No earlier promise was dropped.
- **D178.2 New rules in the terms.** No breaking in, flooding, scripted reviews or working out who wrote one; a posted
  review stays the student's, and the site may show it until it's deleted; materials prices are estimates. No
  governing law or age limit is stated: nobody has decided one, and no lawyer has read either page.

## Program courses a gen-ed row names (2026-12-29, illini-scheduler/data#21)

- **D179.1 "Fulfilled by" covers only the courses it names.** 23 programs' pages don't say "Some Gen Ed requirements
  may be met by courses required and/or electives in the program", but their gen-ed rows name program courses
  ("fulfilled by ABE 469"). A double-counting rule can now list `courses`; `canShare` skips it for any other course,
  so a program course the page doesn't name still shows "rules unclear".
- **D179.2 Cultural Studies and program courses.** On those pages a Cultural Studies course may also count for the
  program: gened.illinois.edu says these courses "may fulfill other curricular requirements".

## Live bus times removed (2026-12-29, issue #430)

- **D180.1 The timetable is enough for planning a schedule.** "Buses right now" and `GET /v1/departures` (D132, D133)
  are gone. MTD's license asks a public website for written confirmation before it uses the live feed (D133.4), and we
  had not asked. A planner needs the routes and the usual times, not the next bus, so we chose to drop
  the feature. Leave-by times, the best bus line, the routes and the maps stay, from the published timetable, whose
  terms were accepted on 2026-11-22 (D50.1).
- **D180.2 What is left in place.** `public.take_outbound` still accepts `mtd`, so no migration is needed. A page opened
  before the change gets a 404 from the API and says live times aren't available.

## A primary and a secondary field (2026-12-29, illini-scheduler/data#21)

- **D181.1 Two picks, found by name.** Civil Engineering students choose a primary and a secondary field, or the General
  Civil Engineering Option instead of both. Like tracks (D58.1), the fields are groups named as the catalog names them,
  "... Primary" and "... Secondary", so the data needs no new field. `withTrack` asks for both, and drops the secondary
  pick when the first one is a track of its own. The link keeps both picks in `tr=`.
- **D181.2 The secondary field must differ.** The catalog says "1 secondary field that is different from but complements
  and adds breadth to their primary field selection", so the primary field isn't offered again.
- **D181.3 One course in both fields stays unclear.** The catalog doesn't say whether CEE 401 can count for a primary and
  a secondary field that both list it, so the checklist counts it once and says to ask an advisor (#451).
- **D181.4 One course never fills two items of one requirement.** "Select 2 courses, each from a different Area" lists
  CEE 407 in two areas. `evaluate` now skips it for the second without calling that unclear.

## Backups and the public archive (2026-12-29, issue #601, illini-scheduler/data#45)

- **D182.1 Backups go to a private GitHub repository.** Turso was considered, but it now belongs to Supabase, whose loss
  the backups are for, and it isn't Postgres, so it could hold only the same encrypted file.
- **D182.2 Locked with a public key.** The job encrypts with `.github/backup-cert.pem` and can't open what it made. The
  private key is kept by maintainers and never on GitHub, so neither the repository nor a workflow is enough to read them.
- **D182.3 Every day, kept 14 days.** At most a day of reviews can be lost. A longer time would keep what students delete
  for longer. The privacy page says 14 days.
- **D182.4 Every copy is restored before it's saved.** The job loads it into an empty database and compares every row.
  It prints no rows and no counts, because this repository's logs are public. Request counts, which are emptied
  daily, aren't copied.
- **D182.5 The archive is public, from Summer 2026.** illini-scheduler/archive keeps each term's classes, professors and
  GPAs, updated on the 1st of each month from our own export and Wade's files. Its git history shows how a term changed,
  so there is no separate monthly download. Rate My Professors data, anything students wrote and classes of 20 or fewer
  students stay out.

## About you first, and a simpler schedule builder (2026-12-29, issue #610)

- **D183.1 About you comes before the first schedules.** FIN 221 CRN 60404 is only for Business and Technology and
  Management minors, and the builder recommended it to a student in neither: About you was under More options, so most
  students never filled it in, and an unanswered question can't leave a section out (D38). It's now the first block.
  Generate schedules asks for it once. This replaces the place D60.2 gave it.
- **D183.2 "None" is an answer.** Undergraduates give a class standing, a major and minors, or tick "Undeclared or not
  listed" and "No minors", saved as `noMajor` and `noMinors` with About you. Graduate and professional students give only
  their level, since the catalog programs we have are undergraduate.
- **D183.3 A shared link opens without questions.** Whoever opens it wants to see that schedule. Pressing Generate
  schedules asks.
- **D183.4 Four features went.** The lunch break and No rushed walks must-haves (D52.3, D60.2), the Customize sliders
  (D60.4), Compare the top schedules (D68.5) and Ask your AI (D68.4). Blocked times can keep lunch free, each schedule
  still lists its rushed walks, and walking still counts in the ranking.
- **D183.5 Old links still open.** `lu`, `lf`, `lt`, `lm`, `nw`, `se` and `sl` are ignored, and weights in `w` that
  aren't one of the five presets are read as Balanced. The address is rewritten without them. Early means before 10am
  and late after 5pm, the old defaults.
- **D183.6 The AI connector and the API match.** `build_schedules` and `POST /v1/schedules` no longer take `lunch_break`,
  `no_rushed_walks` or single weights in `what_matters`; a request that sends one gets an error naming the field. Leaving
  them silently ignored would return schedules that break what was asked.

## The site looks after more of itself (2026-12-29, issue #609)

- **D184.1 Schedules stay on.** GitHub switches off scheduled workflows after 60 days without activity in a public
  repository. A job in `review-checks.yml`, and one in the data repository's `term-watch.yml`, switches each on again
  every day. They're jobs in workflows that already ran, since the owner asked for fewer workflows (D142.1). One a
  person switched off stays off.
- **D184.2 `contributors.yml` opens its own pull request.** This amends D142.2: Actions may open pull requests since
  2026-12-29 (#611), so there's no issue with a link. GitHub holds the checks on a pull request a workflow opens until
  someone with write access presses "Approve workflows to run", and checks started with `workflow_dispatch` don't count
  as required ones (seen on #615). A person merges it anyway, because a profile name can be someone's full name. It
  opens one only when someone is new, not when the order changed.
- **D184.3 Small security updates merge themselves.** `dependabot-merge.yml` turns on auto-merge for a minor or patch
  update of one package, which waits for `test`, `versions` and `e2e`. #578 and #579 had waited 6 days. Majors, 0.x
  minors, the monthly groups and updates to the workflows' own actions wait for a person. It then deploys the API, since a merge by
  a workflow starts no other workflow. The rule reads the pull request's title, so no outside action is needed.

## Syllabus facts show at once (2026-12-29, issue #563)

- **D185 Automatic by default, manual with a button.** This changes D162.2. Contributors don't have the syllabi, so
  they can't check an answer against its source, and a queue grows with the reviews. New facts now show as soon as
  they're posted. On the contributors page a maintainer or the owner can switch to Manual, which brings back D162.2's
  rules: a contributor's approval or a second student's matching split. The owner asked for the button.
- **D185.1 A link still waits for a person.** The rest of a set is a number or a fixed answer, and a typed grade part is
  checked for contact details and starred. A link opens a page we haven't seen, on a site students trust.
- **D185.2 Shown facts can be removed.** The page lists the last 100 sets that show, each with a reason and Remove,
  kept in `review_decisions` as `reject_facts`. The review stays. An older set is removed from the SQL editor.
- **D185.3 The switch isn't retroactive.** It decides only for facts posted after it: those waiting stay in the queue,
  and those showing stay up.

## Numbered steps for AI apps (2027-01-02, #101)

- **D186 Steps come from doing them, where we can.** This amends D177.4, whose steps came from help pages alone. On
  2027-01-02 a person signed in to ChatGPT, Gemini, Perplexity, Grok and Mistral on free accounts, and the server was
  added and asked a question in each. Where an app and its help page differed, the steps follow the app: OpenAI's page
  leaves out free accounts, which can add a server, and xAI's names a New Connector button that wasn't there. Claude's
  and VS Code's clicks are still from their help pages, and the guide says so.
- **D186.1 The steps are in `docs/AI-APPS.md`, not on the page.** Seven apps with 5 to 8 steps each is too long for the AI
  page, and a doc can be fixed without a release when an app moves a button. The page keeps the address and a link to
  each app's steps.
- **D186.2 A plugin for Perplexity.** Its free plan has no "Add MCP connector", but it imports plugins from a public
  GitHub folder. `plugin/` holds only a manifest and the server's address, in Claude Code's format, which Perplexity
  reads. `ai-apps.test.ts` checks that the address matches the site's. It has no version, so releases don't touch it.
- **D186.3 Gemini's link fills in the address.** `?mcp_url=` isn't in Google's help, so the step also says what to do if the
  address isn't there.

## Rate My Professors data comes off the site (2027-01-02, #281)

- **D187 No Rate My Professors data, only links.** On 2026-12-07 we asked Rate My Professors by email whether we could
  show its ratings with credit. It said no: "Our support team isn't able to grant written permission or custom content
  licenses to republish or display Rate My Professors ratings on third-party tools, even for free, non-commercial
  student projects. Under our Terms of Use, automated scraping, crawling, or copying site data without prior written
  authorization isn't permitted." It has no public API or data feed. So its ratings, tags, review text and the exam
  facts quoted from its reviews are off every page, `/v1/` and the MCP server, the schedule builder no longer ranks by
  them, and the pipeline stops reading the site. This replaces every earlier decision about showing or matching them.
- **D187.1 Links stay, as a search.** The same email says: "You're welcome to link users directly to an instructor's
  public Rate My Professors profile page". It asks for the full name and nothing that suggests it's affiliated with us,
  so the link reads "Look up (name) on Rate My Professors" and never "RMP". A profile's address came from the data we
  have to drop, so the link searches for the name and "University of Illinois" instead. It works for new professors too,
  and costs the student one more click.
- **D187.2 Student reviews take its place on the course page.** A professor's row holds the reviews posted here that
  name them, and the Quality and Difficulty columns are those reviews' averages. This replaces D111's "not in the
  collapsed row", which kept the columns for Rate My Professors. Reviews of past professors, teaching assistants or no
  one stay in the list under the table, whose totals still count every review.
- **D187.3 Old links still open.** A schedule link's `w` has a digit per weight, by position. The Rate My Professors
  digit is written as 0 and ignored, so the others keep their places. The gen-ed finder ignores `rmp` in an old link.
