# Limitations

This page lists what Illini Scheduler can't do, or does only approximately, and where each gap comes from. Read it
before relying on a number or filing a bug. Planned work is in the
[GitHub issues](https://github.com/illini-scheduler/illini-scheduler/issues). When you change something listed here,
update this page in the same pull request.

## The site itself

- **Unofficial.** It isn't affiliated with the University of Illinois. Confirm sections, seats and restrictions in
  Self-Service before registering.
- **Status can be 30 minutes late.** The check behind the status page runs every 30 minutes, GitHub caches the status
  file for up to 5 minutes, and a person writes the cause and the report. Without JavaScript the banner doesn't show
  and the status page shows the file as of the last deploy (D124).
- **Saved to an account only while signed in.** The site is a set of files on GitHub Pages. Signed out, your courses,
  degree progress and schedule live in your browser's storage (and in the share link), so they don't sync between
  devices and are lost if you clear site data. Signed in, they're saved to your account (D154), with limits: a sign-in
  lasts one tab and two hours at most, so you sign in again on each device; another device picks up a change when the
  page is opened, focused or reloaded, not at once; the first sync in a browser merges, so a plan with the same name
  and other courses comes in as "(this device)", and plans past 10 wait on Your data until there's room (D154.8); an
  account is deleted after a year nobody signs in to it (D154.7); an account holds 50 KB
  compressed (D154.6), and plans that don't fit stay in the browser that has them, so another device doesn't see them;
  and where you live and review drafts never sync. Sign-in is Google or Microsoft with an Illinois
  address only: there's no email link (#151 asked for one).
- **Storage shared with the organization's other Pages sites.** Browsers keep `localStorage` per origin, and every GitHub
  Pages site under `illini-scheduler.github.io` is one origin, so a page published there by another repository could read
  students' saved data (My courses, About you, where they live). Nothing else may be published from that organization
  until the site has its own domain (#276, D82). The privacy page says so.
- **Reviews prove a student, not the class.** Posting needs a Google sign-in with an `@illinois.edu` address (#132,
  D100), so only Illinois accounts post, one review per course and term, but nothing proves the writer took that
  class. Reviews show at once. The site has no Report button any more: Ask for removal opens an email to us (#394). The
  API still takes reports, which wait for a maintainer, and three that a review attacks or names someone hide it until
  then (BACKEND.md, Moderating reviews; #383, D149.4). Spam can show until someone asks for its removal. The target is a check within 2 days, kept by volunteers, so it can take
  longer. Reviews show at once with their term and
  professor (D101), so in a small class a review may point to who wrote it. A student can't edit a posted review (the
  form and the terms say so, D134.5), but can delete it on the Your data page (#379) and post it again; deleting leaves
  a note of its course and term so limits still hold (D105.4). A review's grade never shows with it, only as counts by
  letter once 5 reviews of the course or professor give one (D134.2), but someone watching the counts as a new review
  appears can tell its letter. Grades are what students say they got, not checked against anything. The professor
  is required where the course lists any (D134.7), but the list is who teaches it now or taught it in the last 3
  years in the GPA data, which lags a term, so a professor new last term may be missing and can't be picked. A review deleted on another device or tab can still show on a page already open for up to a minute (D136).
  How the course is run (the final, the platforms and the textbook) is one student's report of their term, not the
  syllabus, and courses change these between terms and professors; a course's summary shows once 3 reviews answer
  (D148).
  Syllabus facts (#529) are what students report from the syllabus, not the syllabus itself, and only the latest term's
  show for a professor; a syllabus can change during a term. Facts show once a contributor approves them or a second
  student's grade split matches within 2 points, so two students giving the same wrong split would show (D162.2).
  The sign-in that holds the address stays in Supabase until Sign out, or two hours at most (D105.1). The
  questions may still change (D84, #131). A comment with an email address or phone number is refused, including ten
  digits in a row and addresses spelled out ("netid at illinois dot edu"), and curse words and slurs are starred out
  (D104, D106). Still not caught: a phone number that is also a valid ISBN-10 (about 1 in 11), numbers spelled out
  ("two one seven"), numbers outside the US, an address with an unusual domain spelled without "dot", and curse words
  or slurs that are misspelled, split up ("s h i t") or not on the list; those are left to reports.
- **The old address forwards, and brings saved data for a while.** Links to `kamransingri.github.io/illini-scheduler/`
  open the same page here through the 404 page of the owner's own site on that origin (`tools/old-address.js`, D92).
  Until 2027-06-01 they also carry what the student saved there, and the page offers to bring it over: only keys that
  are empty here, the schedule whole or as extra plans (up to 10), and never seat alerts or watched sections, which
  the site no longer has (#409). It only works in the browser the data was saved in, and only by opening an old link.
  GitHub answers those links with status 404 before the page redirects, so search engines drop them.
- **AI apps added by web address can share one limit.** Claude, ChatGPT and others call the server from their own
  addresses, so students using the same app at once can meet the per-address limits below together (D177.4).
- **The HTTP API is on a free plan.** It allows 60 requests a minute from one address, and 6 schedule builds
  (`POST /v1/schedules` and `build_schedules` together). A build searches for at most 1 second: with many large courses
  it shows the best schedules found by then and says so (`search_stopped_early`), and the site's own builder may find
  a better one (docs/BACKEND.md, Limits). The JSON files have no limit.
- **Old share links still work, until 2027-12-01.** Since #475 the degree checklist and the schedule builder keep what
  you entered after `#` in the address, which browsers never send to a server. A link from before, with it after `?`,
  opens the same page and moves it behind `#`; that first load still sent it to GitHub Pages, as every load did before.
  After 2027-12-01 `?` links may stop being read.
- **Links from the data go only to known sites.** A catalog, sample-sequence, course-map, credit-table or Rate My
  Professors link shows as plain text unless it's an `https` address on `illinois.edu` (or a subdomain) or
  `www.ratemyprofessors.com` (#473).
- **Rebuilt once a day.** The site rebuilds nightly at 09:00 UTC from the data read in the same run.

## Seats

- **Not tracked.** Technology Services, who run Course Explorer, took enrollment status out of its API and told us on
  2026-12-04 that an outside app may not keep thousands of sections' seat status in sync (#408, DECISIONS D114). So
  the site shows no seat status: Just opened, the watch list, seat alerts, the course seat feeds and the schedule
  builder's "Open sections only" are gone. A course page's Course Explorer button opens the course there, which shows
  whether each section is open, and Course Explorer can email you when a section goes from closed to open.
- **Live checks are capped.** `GET /v1/seats` and `check_seats` allow 10 checks a minute from one address, and the API
  asks Course Explorer at most 30 times a minute in all (D149.3). In a rush, a check can answer "busy" and send you to
  Course Explorer.
- **Only an AI app can check seats.** Course pages no longer have Check seats now (D122.3). An AI app connected to
  the MCP server can still check one course with `check_seats`, which reads its Course Explorer page once (#410, D115):
  the same course is answered from one read for 2 minutes, a busy Course Explorer (202, 429, or over 8 seconds) is
  never retried, and it gives Course Explorer's open, closed or restricted, never seat counts.
- **Backups don't know what's full.** The schedule builder's backups are the next-best sections that fit, open or not.

## Course and seat data

- **No seat counts.** How many seats are left, the capacity and the waitlist exist only in Self-Service, which needs a
  NetID; the site links to it and never scrapes it.
- **Snapshots.** The nightly build reads the current and next term from the Course Explorer API once a night, between
  3am and 7am Central (DECISIONS D116). A term it can't read in that window comes from Wade Fagen-Ulmschneider's
  mirror, which can lag the live site. A section added or changed during the day shows up the next morning.
- **Final exams** appear only after Course Explorer publishes them (usually around mid-term). Each course's exams are
  read at most once a week, and the first week after they're published only some courses have them (D116.4). Exams a department or instructor schedules itself (CBTF exams, take-home finals) aren't in that schedule, so
  the builder lists those courses as having no final listed and can't check them for conflicts.
- **Calendar export (.ics)** uses the Registrar's academic calendar for each loaded term, read every night (meta.json
  `term_dates`, D131) with the source and read date: first and last day of instruction, the 8-week halves, and all-campus holidays
  and breaks, which are left out as `EXDATE`s. Final exams are added as one-off events when they're listed (a box
  next to Download .ics turns them off), and a class that meets on a different
  schedule than Course Explorer lists won't match. A term the Registrar hasn't published, or whose calendar page the
  nightly couldn't read, gets dates estimated from the usual pattern, and the builder and every exported event say so.
- **Search by CRN** covers the next and the current term only.
- **Building locations** come from OpenStreetMap (`buildings.json`, #93). About 97% of next term's in-person
  meetings have one; a building OSM doesn't have (the School of Information Sciences building, the Veterinary
  Teaching Hospital) or a name nobody has checked in `data/buildings.csv` has none. A building is one point at its
  centre, not its entrances.
- **Getting there** (#96) uses MTD's published timetable, one bus and no transfers. MTD publishes one term at a time, so
  next term's trips use this term's times until MTD publishes the next. Walking times are straight-line estimates.
  Buses run late, and the timetable can't see detours or cancellations. "Buses right now" (#97) shows the next buses MTD is tracking at the stop nearest the class you're in or going to, only during the term and only when you press the button (or Refresh); it's the stop as MTD's realtime feed had it up to 15 seconds ago. A bus MTD isn't tracking, a detour or a cancelled trip isn't there, so "none due" doesn't mean none runs, and it says live times aren't available when MTD's feed isn't answering. It doesn't plan with them: the trips above still use
  the timetable. Bike times use the same
  straight-line estimate at 15 km/h plus 2 minutes to lock up, so hills, lights and finding a rack aren't counted.
  Driving isn't shown: campus parking needs a permit or a paid spot, and the time is mostly finding one (D110).
- **The map of each day** needs WebGL and OpenFreeMap's tile servers. Without either, the list of stops still shows.
  Walking lines are straight lines between buildings, not the path you'd walk.
- **Only the renumberings in `data/renumbered.csv` are linked** (33 in 2026-11, including the 2026-2027 French,
  German, Italian, Spanish and Scandinavian sequences). Each needs a source, so a renumbering the catalog doesn't
  state stays unlinked and that course's history stops at the change. My courses and the degree checklist don't
  translate old numbers: a student who took SPAN 200 adds it as SPAN 210 by hand (D23.4).
- **What to buy** (`terms.<term>.materials`, #61) comes only from Course Explorer section text and the official course
  pages listed in `data/course-pages.csv` (15 physics pages in 2026-11), never from the bookstore, whose
  `robots.txt` disallows its textbook lists (#59). About 215 courses a term have anything listed, most of them a
  Day1Access charge or a mention of Canvas; a course with no list may still need things, so the syllabus and the
  bookstore have the final word. A course page counts only for the term in its address (`fa2026`), so next term has
  nothing from course pages until the department publishes them. Prices are as written on the read date.
  The course page's "What you'll need to buy" (#62) shows only that: no author, edition, formats or ISBN, which only the
  bookstore's list has (#60). Lists change during the term and differ by section, and an item is shown for the
  sections the source names, so the syllabus and the bookstore's Shop Course Materials page have the final word.
  The schedule builder's "Est. materials" (#63) adds up the same list, so for most schedules it's a lower bound
  ("From $45.88") or "Not listed" (D177).
  Where the bookstore's Day1Access list has the same price it says confirmed, and where it has another both are shown,
  from a copy made by hand on 2026-12-28 (`web/lib/bookstore-day1.json`, D177.5, D177.6). It isn't updated on its own,
  so someone copies it again each term (#597), and it can't say which price is right.

## GPA data

- **Through Summer 2026.** "Recent" GPA means Fall 2022 to Spring 2026. A new professor or new course has no grade
  history.
- **Name matching.** Course Explorer writes only a last name and an initial ("Gonzalez, D"), so the site works out who
  that is from the GPA dataset: the course's past teachers, the catalog's cross-listed twins and sections that meet
  together. When that stays ambiguous the name is left unmatched rather than guessed, and logged in
  `data/unmatched.csv` (mostly TAs). In November 2026, 86% of CS, 91% of MATH and 87% of STAT lecture instructors were
  matched (`python -m pipeline.names --report` in illini-scheduler/data, [#12](https://github.com/illini-scheduler/illini-scheduler/issues/12)).
  Most of the rest have no grade history at all, such as new instructors and seminars.

## Rate My Professors

- **No official API.** The pipeline uses the same queries the RMP website uses, rate limited and cached (asked again
  once a semester, used for up to 240 days, D120). If RMP changes them, ratings stop updating until the pipeline is fixed.
- **Coverage.** Every professor a course page shows is looked up, next term's first. New lookups are capped at 20
  minutes per nightly run, so coverage keeps growing over several nights (DECISIONS D18.6). Instructors without a
  match show a search link.
- **Matching is by name, department and reviews.** Nicknames, middle names and one-letter spelling slips match only
  when the department or the reviews back them up, so some professors will still be missed, and a profile shows only
  on courses whose subject it fits. A two-part surname that RMP lists under one part ("Fagen-Ulmschneider" as "Wade
  Fagen") is searched part by part when the whole name finds no one.
- **Reviews.** Only a professor's 20 newest RMP ratings are read. A course page shows only that course's (and its old
  numbers'), or, when there are none, the professor's reviews for other courses, marked as such. A professor with many
  newer reviews for other courses may show none for this one.
- **RMP ratings are self-selected.** The people who rate are not a random sample. The best pick score no longer
  uses them (D119).

## Best pick score

- **A heuristic, not a prediction.** It's built from official grades, teaching awards and this site's reviews, with
  small samples pulled toward an average (D119). It doesn't predict your grade, and you can change the weights.
- **The score is curved (D135).** A score is the weighted average stretched about 1.4 to 1.5 times its distance from
  50, so 88 means "among the best here", not "88% good", and two scores 10 apart were about 7 apart before the curve.
- **Awards are the campus lists only.** Teachers Ranked as Excellent (to Summer 2025) and the ISG FLEX Award (from
  Fall 2025), since Fall 2020, at most 6 per professor, for any course they taught. Research, service and
  long-service awards aren't in any source we read, so `SCORE_CONFIG.AWARD_KIND` has weights for them that nothing
  uses yet.
- **How common an award is in a department isn't exported yet.** Until `meta.score_priors.award_share` is in the
  data, every subject uses `DEFAULT_AWARD_SHARE` (20%), so an award counts the same in every department.
- **Terms taught come from the GPA dataset.** It leaves out sections of 20 or fewer students and lags Course
  Explorer by a term or more, so a professor new to a course counts as about 1 term of experience
  (`EXP_NO_HISTORY`), and awards are divided by the terms taught *this* course while the award list covers all of
  theirs.
- **% A and withdrawals: the professor against the course over all terms.** The GPA difference compares the same
  terms (D13.18); the % A and % W differences compare the professor's terms with all of the course's.
- **Lists weigh % A and withdrawals over all terms.** The gen-ed finder and the degree checklist get % A, %
  withdrawals, terms taught and awards from `pa`, `pw`, `a`, `w`, `t` and `aw` (docs/API.md, exported since
  illini-scheduler/data#29). Course pages weight recent terms more (`TERM_DECAY`) and the lists have only the
  all-terms shares, so a course page and a list can give a professor different scores.
- **Consistency and trend wait for term-by-term grades.** Until the data has `instructors.<key>.gpa.by_term`,
  every professor's consistency is 0.5 and no decline is found. The lists (gen-ed finder, degree checklist, MCP)
  won't have them even then, since `profs[]` carries no terms. A trend over 4 to 8 terms has little power: only a
  steady fall shows as significant, and a real but uneven one may not.
- **Workload is what reviewers say.** Hours a week are self-reported and include lectures; with no reviews giving
  hours, workload counts as the course average.
- **Reviews count only on course pages.** They're read in the browser, so the gen-ed finder, the degree checklist
  and the MCP server score with awards alone.

## Summer courses

- **Last summer's classes until the next is published.** Course Explorer lists a summer around March, so until then
  the gen-ed finder's Summer view, course pages and the search show the newest summer it has (Summer 2026 in November 2026), says so, and shows how many of the last three
  summers each class ran in. A class can still be dropped or added for the coming summer.
- **Classes only, no seats.** Independent study, internships, research and study abroad aren't listed. Summer sections
  aren't in the schedule builder or the seat checks; confirm sections in Course Explorer and Self-Service. A summer
  class with no fall or spring section in the current or next term has no course page here, so the search sends it to
  Course Explorer.
- **Winter session** (#269) comes from the Course Explorer API for the coming winter, read once a night one page at a
  time, and from Wade Fagen-Ulmschneider's mirror for earlier winters. If the API can't be read that night, the build
  goes on without `winter.json`. Like summer: classes only, no seats, not in the schedule builder. The gen-ed finder's
  Winter view shows only a winter still ahead; after it ends, course pages say it ran until the next is listed.

## Gen-ed finder and schedule builder

- **The gen-ed finder checks only start time, end time and days off** from the schedule builder's must-haves. Blocked
  times and the lunch break are applied once the course is in the builder (DECISIONS D20.2). The times come from this
  browser, so a shared link with "Only courses that fit them" filters by the reader's own times.
- **The lunch break rule is fixed** at 45 free minutes between 11am and 2pm on each day with class.
- **Expected GPA** in the builder uses each section's instructor GPA for that course, else the course average; it is
  a guide, not a prediction.
- **Restrictions** are read from each section's "Restricted to ..." and "Not intended for ..." sentences in Course
  Explorer and checked against About you (level, class standing, and the major and minor picked in the degree
  checklist). About 87% of those sentences are read: level, class standing, majors and minors, colleges, departments
  and graduate or non-degree programs. Program cohorts (James Scholars, Merit, living-learning communities, ESL
  placement), sections that open to more students on a date, and Banner's own names for majors that differ from the
  catalog's are shown as "restricted" with the text. A department is never a "no", since a major's department
  can't be told from its name. Self-Service has the final word.
- **Credit-hour warnings** use the campus undergraduate limits (18 hours in fall and spring, 12 for full-time). Your
  college may add its own rules, graduate limits differ, and a variable-credit course counts as a range until you pick
  its hours in Self-Service.
- **Summer's limit is 9 credit hours, not a number of courses.** The planner doesn't know your college: it says
  Grainger allows no summer overload, and doesn't split Summer I from Summer II (Siebel caps Summer I at 4 hours).
- "Only courses offered in" knows a term only once its schedule is published. For a later term, such as Fall 2027, the
  list isn't limited. For a winter or summer term, the table's professors, sections and scores are still next term's.

## Degree planner

- **Not an official degree audit.** Use DARS and your advisor for that.
- **A gen-ed tick is your word.** The Gen-eds tab marks the whole requirement met without a course, so it adds no
  credit hours. It lists the gen-eds of the program you picked.
- **Mostly imported automatically.** 317 majors and concentrations and 127 minors were read by
  illini-scheduler/data's `pipeline/catalog_import.py` from the 2026-2027 catalog. Seven were checked by hand, line by line, against their catalog pages: Computer Science,
  Psychology (its main page; the ten concentrations are imported), Economics, Mechanical Engineering, Finance,
  Accountancy, and Finance + Data Science. The others say they were read automatically.
- **One catalog year.** Each program shows the catalog year its requirements come from. When the catalog moves to a new
  year, the importer re-reads every program and the checklist shows the new year's requirements (D131.3); a student
  who entered under an earlier catalog may follow that year's, which the catalog's archive and DARS have.
- **Sample sequence links are built, not read.** A major's Sample sequence link opens its catalog page at the Sample
  Sequence tab (DECISIONS D118). A major whose page has no such tab opens on the page's overview. Course maps (like
  Grainger's curricular maps) aren't linked yet: the catalog import that reads both links off each page is blocked by
  the catalog's bot check (illini-scheduler/data#8).
- **Prose rules aren't checked.** Requirements the catalog states in words (advanced electives, CS focus areas,
  supporting course work) show the catalog's wording and a checkbox you tick yourself. Where the catalog is precise,
  hand-checked majors count them instead (CS technical electives: 18 hours of CS 397 and 400-level courses, minus the
  core).
- **Missing courses.** About 260 course codes in about 130 programs aren't offered in the terms the site loads. Of
  these, about 215 are in the 2026-2027 course catalog but rarely taught (often graduate courses), and about 40 aren't
  in it at all: retired or renumbered courses that program pages still list. They show greyed out, without a link.
- **Scope.** Undergraduate majors (with their concentrations) and minors in the 2026-2027 catalog, plus the 22 LAS
  undergraduate certificates as a link and one box to tick (D54). No other colleges' certificates, graduate programs or
  earlier catalog years.
- **Tracks are found by name.** A program offers a track choice only when the catalog lists its tracks as groups named
  "... Track" (D58.1). Options listed another way, such as Industrial Engineering's "Track Option Electives", show as
  requirements you tick yourself.
- **Major and minor overlap.** A course counts toward both your major and your minor on the checklist. The 30 minors
  whose catalog page asks for coursework distinct from the major show how much you have (D43, D47); other limits
  (no overlap with one named major) are only in the minor page's words. Minors closed to your major are greyed out
  only where the catalog or the department says so in words (24 minors, D55); others aren't checked.
- **Transcript and DARS import reads text, not the systems.** Both sit behind a NetID, so you copy the page and paste
  it; it's read in your browser. The parser was written from the transcript's published layout and the registrar's
  grade key, with hand-written samples, so a layout it hasn't seen may leave lines unread: it lists them instead of
  guessing, and you add those courses by hand.
- **AP and IB credit are estimates.** The courses come from CITL's tables for the year you started (AP: 2024-2025,
  2025-2026 or 2026-2027; IB: 2026-2027 only, because CITL's earlier IB tables don't separate Higher and Standard
  Level; SAT and ACT: 2025-2026 or 2026-2027, Composition I and placement only), copied by hand, with a few slips in CITL's tables corrected (docs/AP-CREDIT.md). The real credit shows on DARS
  once your scores reach the university. Dual credit and transfer credit aren't worked out: Illinois's equivalencies
  are in Transferology, which needs an account, so look your courses up there and add the Illinois course yourself as
  "AP, IB or transfer credit". Elective credit such as `MATH 1--` counts toward your hours,
  and toward a requirement only when it takes every course at that level in that subject.
- **Prerequisites are read from the catalog's sentence.** The checklist says met, not met or can't tell, with the
  sentence beside it. Anything the site can't check (consent of the instructor, "or equivalent", a grade, a clause it
  can't read) is "can't tell", never a guess, and a course's section may add prerequisites of its own. On 150
  hand-labelled courses it read none looser than the catalog (DECISIONS.md D49).
- **Class standing comes from step 1, not your hours.** A rule like "Restricted to students with Senior class
  standing" or "junior standing" is checked against the class standing you pick in step 1 (D112); without one it's
  "can't tell: needs ...". "Restricted to" sentences written the catalog's own way ("Art and Design majors",
  "BFA Theatre concentration in Acting", "Music Majors or with instructor approval") aren't read, so they don't
  count; one naming a department or `major(s)` the way Course Explorer does is. The four-year plan doesn't check
  standing.
- **Double counting** is allowed only where the catalog or the gen-ed rules say so in quotable words. Anything else
  shows as "rules unclear" instead of being guessed. A course approved for Advanced Composition or Quantitative
  Reasoning II counts for its other gen-ed category too. Two program groups that list the same course (common in
  Grainger programs) are still unclear until an advisor confirms them (#18).
- **A second major** gets its own checklist from the same courses (#400). A course that counts toward both majors is
  counted in both and listed, because no catalog rule we can read says how many hours may be shared: ask your advisor.
  A minor's "distinct from your major" rule treats both majors as "the major". The schedule builder's "Restricted to
  students in ..." checks and the four-year plan still use the first major only.

## Development

- On Windows, the "lower-case course URL redirects" Playwright test fails locally because the file system ignores
  case. It passes on GitHub's Linux runners.
- A full build writes about 28,600 files. In a synced folder (OneDrive, Dropbox), pause syncing while building.
