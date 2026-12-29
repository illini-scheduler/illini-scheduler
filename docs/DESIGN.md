# Design

How Illini Scheduler looks and why. Part 1 is the audit of the site as it was on 2026-11-16 (its screenshots were removed
from the repository in #181). Part 2 is the direction the redesign follows. Part 3 lists the tokens and shared
components that implement it. Part 4 covers the logo, navigation and page structure added in v0.4.0. Part 5 is how
much each page may hold, and where new features go (#237).

## Part 1. Audit (before)

Built from `main` at 140df9d with full data, 1280px and 375px wide.

**Course page (CS 124, MATH 221, STAT 107).** The page that matters most, and the hardest to read.

- **Professor data is split in three places.** Sections name "Lewis, C"; the instructor card further down says
  "Colleen Lewis"; past instructors are behind a link at the bottom. Nothing connects a section row to its
  professor's card. On STAT 107 the first instructor card starts after 27 section rows (about 1,500px down); on
  MATH 221 after 60+.
- **Reviews have no clear owner.** RMP snippets sit in the card as small quotes with "(CS105 2026-05-13)" after each.
  On CS 124 all three reviews are for CS 105, and nothing says they're for another course. On MATH 221 one card shows
  2011–2018 reviews for AFRO 310 and EPS 310, which is almost certainly a different person matched by "Anderson, J".
- **A wall of identical cards.** MATH 221 (Fall 2026) shows 30+ two-column cards, mostly discussion TAs, each
  repeating the same 3-line paragraph ("No grades on record for this instructor ... new instructors appear only
  after their first term is published"). Lecturers and TAs look the same.
- **Too much small grey text.** Source lines, the chart caption, review text, "Teaching Spring 2027", tags and the
  seat-status explanation are 12px #566173; the chart axis labels are SVG text that renders at about 5px on a phone.
- **The same kind of number formatted different ways.** RMP is "Quality 2.2/5" while GPA is a bare "3.59"; dates
  are "Nov 16, 2026" in one place and "2026-05-13" in another; terms are "Fall 2021" in text and "2021-fa" on the
  chart axis; the summary shows the recent GPA while the instructor block shows the all-time one.
- **Colour has no single meaning.** Orange is the brand, the "Add to schedule" button, every link, gen-ed badges and
  the focus ring. Green is "Open", the "High" outlook, the A grade segment and "above average". Red is "Closed", the
  D/F segment and "below average". Amber is "Restricted", C grades, "special" and "Limited data".
- **Dotted underlines look like links.** Every number with a source (`Metric`) has a dotted underline and a
  hover-only tooltip, which phones can't open.
- **Explanations push the data down.** "Each card's ± compares that instructor with the course in the terms they
  taught (grading changes over the years...)", the RSS paragraph and the chart caption are full paragraphs between
  the heading and the numbers.
- **Template tells.** An all-caps "BEFORE YOU REGISTER" eyebrow, a unicode star on "★ Ranked excellent", "↗" after
  every external link ("Check live seats ↗" 40 times on a page), and middle-dot strings ("CS 124 · Computer
  Science", "Instructors · Spring 2027", "n=352 · 97% A").
- **Mobile.** The summary's four facts wrap into a narrow 2x2 grid with underlined headline text; section cards put
  CRN, code, time, place and professor in an order that changes from row to row.

**Gen-ed finder.** Course rows are good, but each row has four differently sized columns with their own grey
label ("Recent GPA", "Best instructor next term", "Open") repeated on every row, a full orange button on every
row, and gen-ed badges in the same orange as the button. The intro paragraph is 14px grey.

**Schedule builder.** Each course in the cart gets its own tinted card (blue, yellow, green), and those colours mean
nothing outside the calendar. The help text for "Include special sections" is grey 12px in parentheses. The sliders
and the big orange button use the same colour as links.

**Just opened.** Every row repeats a full orange "Add to schedule" button (50 identical buttons in a screen); the
status change "LD8 opened (Closed → CrossListOpen)" is green text, so "opened" relies on colour; CRN and time are
grey 12px.

**Home.** Four bordered cards with an arrow after each title; the "Data freshness" card is styled like a link but
isn't one.

**Site-wide.** No brand fonts (system UI stack), body text mixes 12, 13, 14 and 16px, borders around nearly every
block, the footer disclaimer is the only place sources are explained.

## Part 2. Direction

**Subject, audience, job.** UIUC students choosing a course, a professor and a section, usually during a
registration window, often on a phone. The page has one job: put the numbers that decide "which professor, which
section" side by side so they can be compared without reading paragraphs, then hand off to Self-Service.

**Concept: a ledger.** Professors, sections and courses are rows on one shared column grid, so the same kind of number
sits in the same column all the way down the page and comparisons come from alignment, not from cards. The professors
are a `<table>` (`ProfessorTable` in `ProfessorLedger.tsx`), every header and cell right-aligned, that scrolls sideways
inside its own box on a phone (D121). A row expands in place to show everything else about that professor. This aligned, expandable professor ledger is the one bold
element; everything around it stays quiet.

### Typography

- **Face** (brand.illinois.edu/visual-identity/typography): Source Sans 3 for everything, the brand's "workhorse" and
  its face for headlines in heavier weights. One family, self-hosted at build time by `next/font`. (Montserrat was
  dropped after review: its geometric headings read as a template look.)
- **Five sizes, no others:** 14px (labels, captions, meta), 16px (body), 19px (row titles, h3), 24px (section headings,
  headline numbers), 32px (page title). Body text is 16px; nothing is smaller than 14px.
- **Tabular numbers** (`tnum`) on every GPA, rating, percentage, count and time, so columns line up.
- Sentence case everywhere. No all-caps labels, no letter-spaced eyebrows above headings.

### Colour

From the Illinois brand web palette (brand.illinois.edu/visual-identity/color and brand.illinois.edu/web/web-color,
read 2026-11-16). Each colour has one meaning.

| Token | Hex | Brand name | Meaning | Contrast on white |
| --- | --- | --- | --- | --- |
| `ink` | #252525 | il-storm-10 | Body text | 15.3 |
| `heading` / `navy` | #13294B | il-blue | Headings, headline numbers, site header | 14.5 |
| `action` | #1D58A7 | il-industrial | **Every** link and button, focus ring. Nothing else is this colour | 7.0 |
| `orange` | #FF5F05 | il-orange | Brand mark only (wordmark, the rule under the header). Never small text | — |
| `muted` | #5E6162 | Storm shade | Secondary text. Brand Storm #707372 is 4.35:1 on the grey panel, so a darker shade is used | 6.3 (5.7 on panel) |
| `panel` | #F4F4F4 | il-storm-95 | The one quiet surface | — |
| `up` | #006230 | il-prairie | Higher than the course average | 7.5 |
| `down` | #B42318 | data red | Lower than the course average. The brand palette has no red; the brand allows extra colours for data | 6.6 |
| `restricted` on `restricted-bg` | #7D3E13 on #FEF0D0 | Earth on Harvest tint | Warnings: status banners and the status page's notice | 7.2 |

- Green and red appear **only** as "above / below the course average" (GPA difference). Seat status never uses them.
- Every coloured state also has words: "+0.12" with "above the course average" for screen readers, "Open",
  "Restricted", "Closed" on every seat badge.
- The grade distribution bar uses a blue-to-grey ramp (A darkest, D/F lightest) with the percentages written out, so
  it doesn't borrow the meaning of green and red.

### Spacing and surfaces

- Tailwind's 4px scale only (4, 8, 12, 16, 24, 32, 48). One radius: 4px.
- Rows separated by hairlines and whitespace, not boxed in cards. The only filled surface is `panel`, used for the
  course summary and an expanded professor panel.
- Content is left aligned. Text blocks are capped at about 70 characters per line.
- The page is 72rem wide at most, so a list row can show every column next to the gen-ed filters.

### Hierarchy

- Each block has one main number (24px, semibold, `heading`); everything else is 14–16px.
- Where a number comes from (source, term range, sample size) opens from a dotted underline, by hover, focus or tap: on
  the line under a header number, or on the number itself (a professor's score, or a header number with no such line).
  Where there's nothing to underline, it's an (i) button. Nothing is dropped, it just stops pushing the data down the page.
- One disclaimer, in the footer.

### Not a template

No emoji or unicode stars as icons, no gradients, no arrows appended to links, no walls of identical cards, no
middle-dot strings of metadata, no filler copy. One icon set (`components/ui/Icon.tsx`: 16px line icons, 1.75 stroke)
used everywhere; the external-link icon only marks links that leave the site.

## Part 3. Tokens and components

**Tokens** live in the `@theme` block of `web/app/globals.css`. Tailwind's default type and radius scales are reset
(`--text-*: initial`, `--radius-*: initial`), so `text-xs`, `text-3xl`, `rounded-lg` and friends simply don't exist and
can't creep back in. Classes to use:

| Kind | Classes |
| --- | --- |
| Text | `text-ink`, `text-heading`, `text-muted`, `text-action`, `text-up`, `text-down` |
| Surfaces | `bg-white`, `bg-panel`, `bg-navy` (site header), `bg-action-tint` (selected / hover) |
| Warnings | `bg-restricted-bg text-restricted` (status banners) |
| Grades | `bg-grade-a`, `bg-grade-b`, `bg-grade-c`, `bg-grade-df` (only via `<GradeBar>`) |
| Type | `text-sm` 14, `text-base` 16, `text-lg` 19, `text-xl` 24, `text-2xl` 32; `font-display` (Source Sans 3, used bold for headings); `tnum` for numbers |
| Radius | `rounded` (4px), `rounded-full` for dots |
| Course colours | `course-0` ... `course-5` with `course-swatch` / `course-block`: brand supporting colours that tell courses apart in the schedule calendar and cart, and nothing else |

**Shared components** (`web/components/ui/`):

| Component | Use |
| --- | --- |
| `Icon` | The only icon set: chevrons, info, external, copy, check, plus, award, sort, alert, search, clock, layers, cap, refresh, bus, bike... |
| `Info` | (i) button with a popover for a number's source, term range and sample size; hover, focus or tap. With `trigger`, that text is the button, with a dotted underline (a professor's score, a header number's line) |
| `Stat` | One labelled number with optional sub-line and source (`<dl>` item) |
| `Badge` | Neutral chip: gen-ed code, credit hours, "Limited data", "special" |
| `Delta` | ± difference from the course average in green/red, with "above/below the course average" for screen readers |
| `SectionHeader` | h2/h3 with actions on the right and a one-line lead |
| `DataRow` | Label/value row inside a `<dl>` |
| `Expandable` | Disclosure button + panel (`aria-expanded`, `aria-controls`) |
| `CourseRow` | One course in a list (search results, degree checklist; the gen-ed finder uses a ruled table instead, D13.24): code and title, then fixed columns (score, GPA, best professor, RMP, next term, action) in the same place on every list. Uses container queries, so it lays out by the width it gets (a narrow sidebar stacks it). `table` draws it as a ruled table with a shaded header row (the degree checklist's options), from a 56rem container |

`web/components/ShareButton.tsx` is the one share control: the phone's share menu, or Copy link on a computer (course
page header, schedule builder, degree checklist and plan page).

`web/components/WeightsControl.tsx` is the one place students set the best-pick weights (course page, gen-ed finder,
degree checklist). Course-page pieces built on them live in `web/components/course/` (`ProfessorLedger`, `SectionsList`, `CompareTable`,
`BestPick`, `ScoreBreakdown`, `CourseView`).

## Part 4. Logo, navigation and page structure (v0.4.0)

### Logo

The first favicon was a calendar glyph: a rounded square with two rings on top, the icon every scheduling app uses.
The mark is now the "ili" of Illini drawn as three columns of a week timetable: the white strokes are days and the
orange squares, which are also the dots of the i's, are classes placed in them. Flat colour only (Illini Blue tile,
white, Illinois Orange), no gradient or outline, and readable at 16px because it's three bars. It deliberately isn't
the Block I, which belongs to the University. `web/components/Logo.tsx` has the mark (`LogoMark`, without the tile, for
the navy header and footer) and the wordmark "**Illini** Scheduler" (bold, then regular, Source Sans 3);
`web/app/icon.svg` is the same mark on its tile. Exported files for banners, slides and social cards (SVG and PNG,
for light and dark backgrounds) are in [docs/brand/](brand/README.md).

### Navigation

- In the order students use them: Course search, Gen-ed finder, a Plan menu (Degree checklist, Four-year plan,
  Schedule builder, with the cart count on the tab), Reviews, then Sign in (D127.1, D160). On phones the menu lists all
  six pages as rows. The labels say what the page does, not just its topic ("Degree" told you nothing about what's
  there). The list lives in `web/lib/nav.ts` and feeds the header, the phone menu and the footer (D61, D73, D84). Just
  opened, which the footer used to add, came down with seat tracking (D114).
- Hairline dividers (white at 25%) between items so each one reads as its own target, and a 16px line icon before
  each label.
- The current page: light fill, bold, and a 4px orange bar at the bottom that joins the header's orange rule. Orange is
  still only brand chrome (the rule and the mark); the bar is part of that rule.
- Below 1024px the items don't fit in one row, so a Menu button (with the cart count and a calendar glyph, so the
  number reads as a schedule) opens the same list as full-width rows separated by hairlines, the current one marked by
  an orange bar on its left.
- **Search from every page.** Off the home page the Course search tab is the search: a click opens the search in a
  light panel under the header (in the phone menu too), and a double click or the logo goes to the home page. There is
  no separate Search button. `/` opens it from anywhere that isn't a text field. The home page is the search, so it
  has no header search and `/` focuses its box.
- **Always one gesture away.** The header is sticky but slides up while you scroll down and comes back as soon as you
  scroll up (no animation with reduced motion). It sets `--site-header` to the height it covers, and sticky bars below
  it (the course page's "On this page") use `top: var(--site-header)` so they sit underneath instead of being covered.
- **Keyboard and touch.** Inside the header the focus ring is white (14:1 on navy; the blue ring is 2:1 there), inset so
  full-height tabs don't clip it. Phone buttons are at least 44px tall. Escape or a tap outside closes the menu or the
  search and returns focus to the button that opened it. The cart count is a number for the eye and words for screen
  readers ("Menu, 2 courses in your schedule").
- After "Add to schedule" on a course page, "Open schedule builder" appears next to it: the next step is a link, not
  a trip back to the header.

### Home page

The page title and the search box (codes, titles, professors, CRNs) with often-searched courses as outlined chips.
On the right, where the Just opened box was until seat tracking came down (D114), the Top gen-eds box (D117): same
2px `action` border and no fill, 4 courses (code, title on one line, GPA) without their category or rank, then an
All gen-eds button that stays put. The 4 courses change to the next page every 5 seconds, 4 pages and round, with a
pause icon at the top right (D123, D125). Under 1024px it follows the search.
Nothing else: every other page is in the header (DECISIONS D39.1). No hero image, no gradients.

### Shared pieces added

| Component | Use |
| --- | --- |
| `Logo`, `LogoMark` | Wordmark and mark (header, footer) |
| `Contributors` | The footer's thank-you under the version: every contributor's avatar in a row, like a GitHub repository's Contributors box. Hover or focus one for a white card with their name and @login (CSS only); each links to their GitHub profile. Avatars are 96px files in `web/public/contributors/`, listed in `web/lib/contributors.ts`, so the footer makes no request to GitHub |
| `SiteNav` | Header with the divided nav, current-page marker, phone menu, site search and scroll reveal |
| `home/TopGeneds` | The home page box: the best pick for the coming term in each gen-ed category, with its GPA, built with the page (D117) |
| `home/YourSchedule` | The saved course list in a sentence, with a link back to the builder |
| `LegalPage`, `LegalTable` | The Privacy and Terms of use pages: the short version, "On this page" (beside the text from 1024px, above it on a phone), then numbered sections with a rule above each |
| `ForgetRetired` | Shows nothing: deletes what the site no longer saves (`RETIRED` in `web/lib/privacy.ts`) once per page load |
| `OldSiteImport` (#334) | The one-time "Bring over what you saved on the old address?" for a link from kamransingri.github.io: at the top of `main` on whichever page the link opens, in the builder's banner style (`bg-panel`, one main and one outlined button), then a one-line "Done" |
| `ProgramPicker` (v0.5.0) | A searchable list for one choice among many: type to filter (best match first, college underneath), or browse everything grouped under sticky headings. Same input style as the other fields, a chevron to say it opens, the current choice ticked |
| `CoursePicker` | A box for one course: type a subject (`CS`), a code (`CS 124`) or words from a title, and pick from the list that opens under it, by mouse or the arrow keys and Enter. The course's title shows under the box once the code is whole. Used by the Reviews page and the degree checklist's Type a course tab (#393), where a whole code closes the list so Enter adds it |

The schedule builder's left column uses blocks under a navy rule: each block (About you, Your courses,
Must-haves, What matters to you) sits under a 4px navy rule. About you (#610) is open until it's answered, then one line
with "Change". The two rule blocks fold with a one-line summary of what's set. Inside them (#238): Must-haves show three
rules and "More options" (with "N on"), What matters shows the presets, and each course row shows "Locked: …" and a
"Pick sections" disclosure.

## Part 5. Keeping pages simple (#237)

Pages grew one feature at a time, and each feature brought its own panel, banner, badge or box without anything being
taken away (#236). From here on every page has **one main job**, its first view shows what that job needs, and the
rest sits behind one "More" control per area or goes. The Simplify issues (#238 to #244, done 2026-11-28) brought each
page to the first view below.

### Each page's job and first view

"First view" is what's on screen before scrolling, with a typical saved state (a few courses in the schedule, a major
picked).

| Page | Main job | First view at 1280px | First view at 375px |
| --- | --- | --- | --- |
| Course search (`/`) | Find a course, a professor or a CRN | The title, the search box and often-searched courses, Top gen-eds beside them, then a full-width row of students' reviews sliding left to right (D161), which holds its place when paused and can then be dragged (D172) | The same, stacked; the reviews row stays one row |
| Course page | Decide whether to take the course, and with whom | Code, title, Course Explorer, Add to schedule (then "Open schedule builder"), Add to plan (then "Open four-year plan") and Copy link (Share on a phone), recent GPA, next-term lectures, the best pick, and "Before you register" (with the description); then Professors and Sections as two tabs, Sections starting with "What you'll need to buy" for its term (D174) | Code, title, Add to schedule and the three numbers, stacked |
| Gen-ed finder | Find courses that fill a gen-ed, best first | The term row (terms in order with years, across the page, greyed out without data; the coming winter sits between fall and spring), the category grid, Double-dips only, sort, then results; the other filters under "More filters" with how many are on | Term, a Filters button with how many are on, then results |
| Degree checklist | See what's left of my program and what to take next | A program's header links its Catalog page, and for a major its Sample sequence (and Course map, once the data has one, D118). Three steps, each opening and closing from its heading: 1 Your program (major, an optional second major, minors, level, and standing for undergraduates; the heading names the program), 2 What you've taken (one "Add what you've taken" box, and My courses as a grid of chips by status with each status's count, in a 15rem box that scrolls past 20 courses with Show all, #548), 3 What's left (open requirements first, their options as tables; finished ones one line each; General education once after every major and minor) | The same three steps, stacked; the gen-ed requirements once in their own section at the end of step 3; the four-year plan is on `/plan/` only |
| Four-year plan (`/plan/`) | Lay out the terms until I graduate | What you've taken (the add box and the course list), then Expected graduation, Summer terms and Winter terms, one line of hours done and planned, then a row per school year with a box per term (four across: fall, winter, spring, summer); below, the program's open requirements with the term each is finished in, and a link to the degree checklist (D160) | The same, one term box per row |
| Status (`/status/`) | Know whether something is broken and what to do instead | One sentence for the whole site, then each part of the site with Working, Partly working, Maintenance or Down and a bar for each of the last 90 days, hovering or tapping a day's bar opens its card under the bars (each incident with every update and the report, D130); then maintenance coming up, and the last 90 days' incidents | The same, stacked; a tap opens a day's card |
| Just opened (`/opened/`) | Learn that seats aren't tracked, and where to go instead | A heading and three short paragraphs: why, Course Explorer's closed-to-open email, and the schedule builder link (D114.4) | The same |
| Reviews | See what students say about a class and its professors, or review one I took | Find reviews (the class box) and Write a review side by side. Until a class is picked, the home page's row of students' reviews below them, without its All reviews link (#562). With a class: All professors, then its professors, on the left (with a box to find one by name above more than 8); on the right, each professor's syllabus facts, then every review of the class with the course page's Student reviews (picked first, #437), or the picked professor's syllabus facts and Add what's in the syllabus, then their reviews in one list (students' here first, then Rate My Professors' written ones, students' cards as one `ReviewCard` on every page (D166), with bars for quality, difficulty and hours a week (one color per level from data red to Prairie green, the value always printed, D164; Details opens everything the review says in a dialog, D165), each card naming its source, with no Rate My Professors bars or scores, and a cut-short one linking to the rest on their site; D141, D144), after a note when they teach only restricted sections, and your own below. A sort and filter bar above a professor's reviews (D134.4). The form (`?write=1`) fits down to Post review: class, term, professor and grade, then hours, major, attendance, take again, quality and difficulty, then How the course is run folded to one row (the final with a box for Other, the midterms, the assignment platform and the textbook when opened, D148.3, D163) and From the syllabus folded the same way (the grade split with its running total, midterms, cutoffs, attendance, late work, extra credit, group work and a public link, D162) on the left; course tags, professor tags and the comment on the right, and the no-edits note beside Post review (D134.5, D134.6). My reviews (`/reviews/mine/`, from the account menu, which it highlights instead of the Reviews tab) is Write a review beside the title, then the form's list of your reviews alone; Edit opens the form above it for a review not yet posted | Find reviews, then Write a review, then the row of reviews (still one row); then professors, then their reviews |
| Contributors (`/contributors/`) | See the backend at a glance, as a contributor | Signed out, a Sign in link and why. Signed in as a contributor: the API version and their role, then Status (open incidents), Course data (the build's and site-data's term sources), Reviews (counts; for an owner or maintainer, the queue with each comment, reasons, signals and decision buttons, and the last 50 decisions), Syllabus facts (how many wait; for an owner or maintainer, the Automatic and Manual buttons, each waiting set with its answers and link, a reason and Approve and Reject, and the sets showing now with Remove, D162.3, D185), Health (the nightly starter, old sign-ins, Auth settings, the API's version), Workflows (each one's last run), Work (CI on `main`, urgent issues and pull requests waiting, with their checks) and Links (the Supabase ones for the owner). Anyone else sees the API's refusal | The same, stacked; the workflow table scrolls sideways |
| Your data (`/your-data/`) | See everything the site holds about me, as stored, and delete any of it | On the server, then In this browser below it (#565). On the server: signed out, one Sign in button and why; signed in, the address with Sign out, the review keys, Saved to your account (each key as stored, Download everything, Delete saved data and sign out), the tables' columns, a table of reviews (course, term, professor, quality, posted, status, with Show and Delete; Show opens the row as stored beside what everyone sees, one at a time), tables of reports and deletion notes, each scrolling inside a 20rem box past 5 rows (#533), then Delete everything and sign out behind typing `delete` (D154.4). In this browser: a table of saved items (what, key, size, Show and Delete), then Delete everything | The same; tables scroll sideways inside their box |
| Schedule builder | Turn my courses into a schedule I can register | Left: About you (one line once answered), Your courses, three must-haves in view (No classes before, Done by, Days off) with "More options", and the priority presets. Right: the summary numbers (with the estimated materials cost, #63), the Week / Finals week / Getting there tabs, the calendar and its section rows | About you, Your courses, the must-haves in one line, then the schedule |

### The budget

1. **One banner at a time** on a page. A second message waits, or becomes a short toast that goes away on its own.
   The status banner (`StatusBanner`, D124) is the site's, above every page: one message at a time, with Hide.
2. **One "More" per area.** Secondary options sit behind one "More options" (or "More filters") that says how many are
   on: "More options, 2 on". Nothing that's on is hidden without that count.
3. **Rows don't grow.** A new always-visible badge or button on a row replaces one that's there; otherwise it goes in
   the row's details. A row's problem (closed, restricted) may show on the row itself.
4. **Explanations go in an `Info` popover**, not a paragraph. A paragraph only when the page can't be used without
   reading it first.
5. **One place per thing.** When two blocks show the same information, keep one and link to it from the other (a
   section's seats live in Course Explorer; the course page links each section there).
6. **Four tabs, a Plan menu and the account.** The header holds Course search, Gen-ed finder, Plan (a menu with the
   Degree checklist, the Four-year plan and the Schedule builder) and Reviews (Part 4, D73, D127.1).
   A new page goes in the footer unless it replaces one of them. Signed out, the last item is a Sign in link to the
   sign-in page (`/sign-in/`, #384, #390, which comes back to the page you were on). Until a student ticks "Don't show
   this again", the page first shows `AccountNotice`: what an account keeps, where, that it's never sold, then I agree
   or Cancel (D154.2). Signed in (#379) it's the NetID,
   which opens the address, My reviews, Your data, Contributors for a contributor (D127) and Sign out. On phones Sign in
   or the address with My reviews, Your data, Contributors and Sign out are at the end of the menu.
7. **Say where it goes.** Every issue that adds to a page names the page, the block it joins, and what it replaces or
   hides ("Where it goes" in the issue templates). Every pull request that changes a page shows it before and after
   at 1280px and 375px.
