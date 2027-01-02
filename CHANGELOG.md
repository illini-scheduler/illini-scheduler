# Changelog

Every release of the site and the data pipeline, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/);
CONTRIBUTING.md says what counts as a major, minor or patch change. Add a line under **Unreleased** in the same pull
request as the change. `make release V=minor` (or `patch`) turns Unreleased into the next version, and the release
workflow tags it and publishes the GitHub release once it reaches `main`. Before 0.2.0-beta.1 the version was 0.1.0:
the first build, phases 0 to 12 (its build log, docs/PROGRESS.md, was removed after 0.6.0 and is in git
history).

## [Unreleased]

### Added

- Schedule builder: each schedule shows its estimated materials cost next to its GPA and hours. The (i) lists what it adds up, what has no price, and the courses with nothing listed.
- Use it from your AI app: a guide with numbered steps for Claude, ChatGPT, Gemini, Perplexity, Grok, Mistral and VS Code, with nothing to install, and setup for Codex, Gemini CLI and Cursor. ChatGPT, Gemini, Perplexity, Grok and Mistral were set up on free accounts. You can download our icon for apps that ask for one.
- Degree checklist: Civil Engineering asks for your primary and secondary field, or the General Option, and shows only their requirements.
- Past terms: a public archive of every class since Summer 2026, who taught it and its average GPA, as files for Excel or Google Sheets: https://github.com/illini-scheduler/archive.
- Privacy: reviews and saved plans are now backed up every day, encrypted. What you delete is gone from the backups after 14 days.

### Changed

- Reviews: what you report from a syllabus shows on the course page right away, unless it has a link, which a contributor checks first. Contributors can remove wrong answers.
- Schedule builder: About you (level, class standing, major and minors) is at the top and comes before your first schedules, so sections you can't register for are left out. It's asked once and shared with the degree checklist.
- Getting there: Drop a pin is next to Where you live.
- Course pages and the schedule builder: a Day1Access price says it's confirmed when Course Explorer and the bookstore's list agree. Where they disagree, you see both prices. Every Day1Access price links the bookstore's list.
- Privacy and Terms of use: a short version, a list of what's on the page and numbered sections. New: a table of what's kept, where and for how long, the services the site uses, fair use, prices, and who owns what.
- Degree checklist: the source in a requirement's (i) is a link to its official page.
- Course pages: the (i) buttons at the top are gone. Tap the underlined line under a number to see where it comes from.
- Course pages: open a professor to read the student reviews that name them. Quality and Difficulty in the professor list and Compare now come from this site's reviews, with a dash until someone writes one.
- Each professor has a link to look them up on Rate My Professors.
- Degree checklist and four-year plan: AP, IB, ACT and SAT credit is one short list, the fine print is under About this
  credit, and Copy share link is at the top of My courses.

### Removed

- Rate My Professors ratings, reviews and tags, everywhere on the site, in the API and in AI apps. We asked to show them and Rate My Professors said no. The gen-ed finder's rating column, filter and sort are gone too. Best pick scores don't change, since they never used them; the schedule builder no longer ranks by them.
- Schedule builder: the lunch break and No rushed walks rules, the Customize sliders, Compare the top schedules and Ask your AI. Old links still open. To keep lunch free, block the time under More options. Rushed walks are still listed on each schedule.
- Getting there: live bus times (Buses right now). Leave-by times, the best bus line, routes and maps stay, from MTD's published timetable.

### Fixed

- AI apps: checking a course's seats now says which sections are lectures, labs or discussions, so your app won't call an open lab an open lecture.
- Degree checklist: where a program's catalog page names the courses that fulfill a gen-ed, those courses count for both instead of showing "rules unclear".
- Add what you've taken: the four tabs fit on one row again. Paste your transcript is now called Transcript.

## [0.32.0] - 2026-12-28

### Added

- Degree checklist and plan page: a Gen-eds tab under Add what you've taken, to tick off the gen-eds you've finished.
- Send a page to a friend: course pages have a Copy link button, and on a phone it, like Copy share link on the other pages, opens the phone's share menu.
- Four-year plan: a summer over 9 credit hours now says Grainger Engineering doesn't allow a summer overload, with a link to its rule.
- GenEd finder: under More filters, "Only courses offered in" takes a term, such as Winter 2027. A term whose schedule isn't published yet says so and isn't used to limit the list.
- A wide table or row you can drag sideways shows a hand pointer.
- Add to plan on the degree checklist warns when a course doesn't usually run in the term you pick; you can still add it.
- The four-year plan page lists what you've taken and lets you add it there; it is the same list as the degree checklist.
- The Reviews page shows the home page's row of students' reviews below Find reviews and Write a review, until you pick a class.
- Course pages: the Sections tab starts with "What you'll need to buy" for the term: each item with whether it's required, its price and the date it was read, the sections it's for, the sentence it was found in, and which iClicker option the course takes. It always points to your syllabus and the bookstore, and says "No materials list found" when there isn't one.

### Changed

- Course pages start with every professor closed.
- Course pages: hover or tap a professor's score to see how it's worked out; the (i) beside it is gone.
- Course pages: the best pick's score is under the professor's name.
- Pausing the row of students' reviews keeps it where it is, and you can drag it while it's paused.
- Your data: your reviews are one row of cards you scroll sideways, by dragging or with the arrow keys.
- Degree checklist and plan page: AP, IB and test credit show as smaller cards.
- GenEd finder: shorter category names, such as Adv Comp and Quant I.
- Course pages: Add to plan and Add to schedule are the same height.
- Degree checklist and plan page: the courses you've taken are a tidy grid by status with a count for each, and past 20 courses they sit in a box that scrolls, with Show all, so What's left stays close.
- Your data is shorter: your reviews are one table with a row each (Show opens what's stored), reports, deletion notes and what's in this browser are tables too, and long lists scroll in their own box.
- Each review and report you post is stored under its own keyed hash, so no one with a copy of the review database can tell that two of them are by the same student. Your data lists a key for each review instead of one reviewer ID; reviews you posted before still show and delete as before.
- Degree checklist: general education requirements are listed once, after your majors and minors, instead of at the end of each major.
- Degree checklist: the "Plan by term" box is gone; the four-year plan page has the plan.
- Review cards show all their tags on one line you can drag sideways with the mouse, centred in its row, so cards line up.
- Signing in from the Sign in page itself takes you to the home page, signed in, instead of leaving you on the sign-in page.

### Fixed

- The site tells browsers it has no dark version, so a browser's dark mode shouldn't turn links white on light panels.
- Four-year plan: a course code typed into a term while the course list is still loading is added, instead of being refused as not in the course data.
- My reviews needs sign-in, and shows your posted reviews from the review database, whichever browser you posted them from.
- Deleting a posted review on My reviews deletes it from the site, not only from this browser.
- Posting a review the site already has for that course and term no longer says "Posted"; it says the earlier one is still there and how to replace it.
- A review's title on the home page always opens its course page.
- Opening a review's Details on the home page no longer turns the rotating reviews into a scroll bar.

### Removed

- Data format 2: the public data no longer has the empty seat-status fields (`status_known`, `n_open`, each section's `status`, `status_at` and `status_since`, `seat_events`) or `seat-events.json` (#512).

## [0.31.0] - 2026-12-14

### Changed

- Every review looks the same on a course page, the Reviews page, the home page and My reviews: the class and term,
  the professor, the quality, difficulty and hours bars (a dash for one not given), would take it again, major and
  attendance on one line, the comment, then Details and Ask for removal on one row. Details shows a dash for anything
  not answered.

### Removed

- The Report button on reviews, and the email address under Ask for removal (the link opens your mail app).

## [0.30.1] - 2026-12-14

### Fixed

- A review's Details view on a wide screen is only as tall as what it shows.

## [0.30.0] - 2026-12-14

### Added

- Every review has a Details button that opens everything it says: the bars, the final, midterms, assignment
  platform, textbook, hours, attendance, what the syllabus said and the whole comment. Your own reviews also show your
  grade there, which only you see.

## [0.29.0] - 2026-12-14

### Changed

- Review cards show quality, difficulty and hours a week as colored bars, each with its number, and a short line
  under them: would take it again, for their major, attendance.

## [0.28.0] - 2026-12-14

### Changed

- How the course is run asks about the midterms (how many, and where), and when you pick Other for the final you can
  type what it was. "Assignments turned in on" is now "Assignment platform".

## [0.27.1] - 2026-12-14

### Changed

- Your data and the contributors page use the full width of the screen instead of stopping two thirds across.
- The Reviews page no longer has a separate Syllabus facts box: Write a review has the syllabus step.

## [0.27.0] - 2026-12-14

### Added

- Reviews have an optional "From the syllabus" step: how the grade is split (it checks the parts add up to 100%, and
  converts points), the midterms, dropped scores, the curve, attendance, late work, extra credit, group work and a
  public syllabus link. No syllabus file or text is ever taken. Course pages and the Reviews page show each
  professor's facts once a contributor checks them or a second student's grade split matches.
- The schedule builder's term menu offers every term you can plan once Course Explorer publishes it, winter and summer
  included, and drops a term after its last day of classes. A shared link to a term that has ended opens in the next
  term with your courses.
- In summer, classes in different sessions can meet at the same hour: Session I and Session II don't clash, the weekly
  calendar names each class's session, and the calendar export dates each class from its own session.
- Course pages have a tab for every term you can plan, summer and winter included, and the gen-ed finder's Summer and
  Winter views add a class and open the schedule builder on that term. The AI apps answer for any open term.
- A Four-year plan page in the Plan menu: a box for each term, a row for each school year, with winter and summer terms
  when you want them, and the term your plan finishes each requirement in. Add a course to it from its course page,
  from the degree checklist's course options, or put the schedule builder's courses into the term it's building.
- The home page shows what students say: their reviews slide past under the search, each with its class and
  professor, and open the course's page. Pause stops them.

### Changed

- What your account keeps is compressed, so it holds much more: up to 50 KB compressed, usually a few hundred KB of
  plans. If your plans still don't fit, the ones that don't stay in this browser only, and Your data says how many and
  how much of the 50 KB you use.
- An account nobody signs in to for a year is deleted, and an account takes at most 30 saves a minute.

### Fixed

- On a phone, a course page's term tabs and the gen-ed finder's Winter and Summer tables no longer make the
  page scroll sideways now that the winter session has its own tab.
- The hosted MCP server counts each message of a batch toward the 60 requests a minute, and the limits of 10 reviews
  and 10 reports a day can no longer be passed by sending many at once.
- When this browser and your account had more than 10 plans together, signing in deleted this browser's extra plans.
  They now wait on Your data, in this browser, with Bring back and Delete.

## [0.26.0] - 2026-12-10

### Added

- The API lists MTD's bus stops near campus (`GET /v1/stops`) and where each class building is (`GET /v1/buildings`),
  each with its source, its terms and the credit to show, and docs/API.md has a table of every source behind the API.
- Sign in with your Illinois account to keep your plans, My courses and settings on every device. Before your first
  sign-in a notice says what's saved, that it's in a private database only the site's server reads, and that it's
  never sold; tick "Don't show this again" to skip it. Your data shows what your account holds, downloads it, and
  deletes it. Where you live never leaves your browser.

### Changed

- The gen-ed finder and the degree checklist score each professor with their % A, withdrawals, terms taught and
  teaching awards, as course pages do, instead of counting everyone as new with no awards.

## [0.25.1] - 2026-12-09

### Changed

- The AI connector's npm package (`illini-scheduler-mcp`) is published straight from GitHub Actions with npm trusted
  publishing: each version on npm shows the commit and workflow that built it, and no npm password or token exists.

## [0.25.0] - 2026-12-09

### Changed

- The degree checklist and the schedule builder keep what you enter after the `#` in the address, the part browsers
  never send to a server. Share links from before still open the same checklist or schedule.
- The API and AI apps build up to 6 schedules a minute from one place, and a very large build shows the best
  schedules found in a second, with what to change to search them all.

## [0.24.0] - 2026-12-08

### Added

- A review can now say **how the course is run**: the final's format, where assignments are turned in (Canvas,
  PrairieLearn and others, or type your own) and whether you needed the textbook. All three are optional. Each review
  shows the answers in one line, and a course's reviews sum them up once 3 students answer.

### Changed

- A review is hidden at once only when three students report it as a personal attack or for naming someone; spam and
  off-topic reports wait for a maintainer. Each student can report 10 reviews a day.
- Live seat and bus checks allow 10 a minute from one place, so they stay fast for everyone.

### Fixed

- Course data updates every night again. It last updated on December 5.

## [0.23.0-beta.1] - 2026-12-08

### Added

- **My reviews**: signed in, open it from the menu under your NetID to see the reviews you wrote, edit or post one you
  haven't posted yet, or start a new one with **Write a review**.
- Took a class with a **teaching assistant** instead of a professor? Pick **A teaching assistant (TA)** in the
  Professor list. The review says so and can be filtered by it, and it doesn't count toward any professor's reviews or
  score.

### Changed

- On the **Reviews** page, a professor's reviews from Illini Scheduler and Rate My Professors are now **one list**,
  without the Rate My Professors quality and difficulty bars and scores, and the professor list no longer shows a Rate
  My Professors score. A Rate My Professors review that's cut short links to the rest on their site.
- **Your data** warns you to keep your reviewer ID (your keyed hash) to yourself.
- The **Reviews** page: searching a class now shows **all its reviews** first, with the sort and filter bar, under
  **All professors** at the top of the professor list. Pick a professor to see only theirs (#437).
- Writing a review: the form is three numbered steps that tick off as they're filled in, and it says how many answers
  are in and which are still missing before you post.

### Removed

- Getting there: **Use where I am now**. Its location was often far off, so trips started from the wrong place.
  Pick a hall or building, or drop a pin, instead. The site no longer asks your browser for your location.

## [0.22.0] - 2026-12-07

### Fixed

- A review you delete on Your data is gone from course pages and the Reviews page right away. Before, a page you had
  already opened kept showing it until you reloaded.

### Added

- Reviews now ask **which professor you had**: it's required whenever the course lists its professors.
- Reviews ask **how good the class was** (1 to 5 stars), your **grade** (optional, and never shown on your review:
  only as counts by letter once 5 students give one) and up to 5 **tags about the course** (Curved exams,
  Participation, Projects, Lots of reading, Lots of quizzes, Weekly homework). The form says a posted review can't be changed
  (#426).
- Reviews on a course page and on the Reviews page can be **sorted** by term, quality or difficulty and **filtered**
  by term, stars, tag and professor; the choices stay in the link. A course page shows the average quality, the
  course tags picked most and the grades reviewers got (#426).
- **Buses right now** in the schedule builder's Getting there tab: during the term, press **Show the next buses there**
  to see the next buses MTD is tracking at the stop nearest the class you're in or going to, with a Refresh button
  (#97). A bus MTD isn't tracking isn't listed.
- **Your data** now says how to ask for your reviews to be deleted if you can't sign in: email the project address with your reviewer ID and a maintainer deletes them within 2 days (#380).
- Degree checklist: a **Sample sequence** link next to a major's Catalog page opens the catalog's semester-by-semester
  plan for it (#393).
- **Top gen-eds** on the home page shows 4 top gen-ed courses at a time and moves to the next 4 every 5 seconds, over
  4 pages. Hovering or the pause icon stops it, and **All gen-eds** stays at the bottom.
- The **Sign in** page is centred.
- A **Contributors** page (`/contributors/`) for the people who build the site: after an Illinois sign-in it shows
  the status, where tonight's course data came from, the review queue, the last run of each workflow and links to the
  backend. Only contributors' addresses can open it.
- A **Status** page (`/status/`, in the footer) shows whether the website, the course data, the API and reviews are
  working, with a bar for each of the last 90 days, each incident's updates and, afterwards, what happened. A banner at the top of every page shows
  planned maintenance, an open problem, or that tonight's sections came from the backup copy of Course Explorer
  (without restrictions and some professors). Hide closes it.

### Changed

- The **best pick score** is curved around 50, so the strongest professors show in the high 80s instead of the mid
  70s, and weak ones go lower. Once a course has reviews, a professor rated 4 stars or more stays in the high 80s, and
  how good students say the class was counts toward likeability. **How the score is worked out** shows the curve.
- New terms come to the site on their own: the night after Course Explorer publishes a new fall or spring term, course
  pages, the schedule builder and the gen-ed finder move to it, and calendar export dates come from the Registrar's
  calendar each night. A new catalog year's degree requirements follow the same way.
- The **Status** page: hover over or tap a day's bar to see that day's problems, every update and what happened. The
  separate "Now" list is gone.
- The status banner: **Hide** now keeps it hidden in your browser until a different problem comes up, instead of
  only until you reload. It's green when something has just been fixed, yellow when part of the site is partly
  working and red when it's down.
- The header: **Degree checklist** and **Schedule builder** are now in one **Plan** menu, **Reviews** is a tab of its
  own again, and **Sign in** is a plain link instead of a menu.
- The **best pick score** no longer uses Rate My Professors. It is now easiness (the course's GPA, % A and
  withdrawals, recent terms counting more, and how the professor compares), likeability (teaching awards, adjusted
  for how common they are in the department, then reviews posted on this site, which count more from 5, 10 and 20
  reviews), experience and workload per credit hour, and how steady the professor's grades are. A significant fall
  in a professor's grades over 4 or more terms takes points off. The score's (i) shows each part, and its weights are
  three sliders in the gen-ed finder and degree checklist.
- Course pages: professors are a table with every column right-aligned, and the best pick score has its own column.
  Rate My Professors shows quality and difficulty with the number of ratings, without would-take-again or the date it
  was read. The best pick weights are no longer on the course page.
- Course pages: **Course Explorer** is a button next to **Add to schedule**, and **Ask your AI** is gone from course
  pages.
- Course pages: the course description is shown in **Before you register**, under Prerequisites, instead of in a
  dropdown.
- Course pages: **Professors** and **Sections** are tabs that switch the view in place instead of scrolling, and
  Sections lists every section without a dropdown.
- Course pages: an open professor row lists their first 4 sections, lectures first, with **Show more** for the rest,
  and the top professor's row starts open.
- Course pages: the Sections tab is one table (CRN, section, time, room, professor, Add) instead of groups of rows.

### Removed

- Course pages: the note saying when a term's sections usually come out, and the "Took this course?" line. Rating a
  professor stays in their row.
- Course pages: **Check seats now**. The Course Explorer button opens the course there, which shows open sections.

## [0.21.0] - 2026-12-04

### Added

- **Top gen-eds** on the home page, where Just opened was: the best pick in each gen-ed category for the coming
  term, with its average GPA, linking to its course page and to the gen-ed finder.
- The footer thanks everyone who has contributed to Illini Scheduler: a row of their GitHub profile pictures under the version, each showing their name on hover and linking to their profile.
- **Check seats now** on a course page's sections: one press reads that course's Course Explorer page and shows which
  sections are open, closed or restricted, with the time it was read. AI apps get the same as the MCP tool
  `check_seats`, and the API as `GET /v1/seats/{term}/{subject}/{number}` (#410).

### Changed

- Sections for the current and next term are read from Course Explorer itself each night, between 3am and 7am
  Central, instead of from a copy that could lag behind. Final exams come from Course Explorer's own exam list and
  are checked once a week per course (#408).

### Removed

- **Just opened**, the home page's Just opened panel, watching sections and seat alerts. Technology Services, who run
  Course Explorer, asked outside apps not to keep checking the seat status of thousands of sections, so Illini
  Scheduler no longer tracks seats. `/opened/` now says so and points you to Course Explorer, which can email you when
  a section opens (#409).
- Seat status on course pages, the gen-ed finder and the schedule builder: each section links to its Course Explorer
  page instead. The course pages' seat feed (RSS), the schedule builder's **Open sections only**, **Sections open
  right now** and **Can register now**, and the open-seats part of the best pick score go with it. Your saved watch
  list is deleted from your browser the next time you open the site (#409).

## [0.20.0] - 2026-12-04

### Added

- Questions and feature ideas have a home in [GitHub Discussions](https://github.com/illini-scheduler/illini-scheduler/discussions), and reporting a bug on GitHub opens a short form that asks for the page link and site version.
- Degree checklist: add an optional **Second major** (a dual or additional major) beside your major. It gets its own checklist from the same courses, is kept in your share link, and a note lists any course that counts toward both majors (#400).
- A **Sign in** page (`/sign-in/`): the header's Sign in opens it and brings you back to the page you were on.
  It has **Sign in with Google**, and **Sign in with Microsoft** marked coming soon until it's turned on. Signed in, it says so, with Your data and Sign out (#390).
- The degree checklist's course box suggests courses as you type, like the Reviews page: type "stat" or part of a
  title, pick one with the mouse or the arrow keys, then Add (#393).
- The gen-ed finder has a **Student reviews** column: for a course students have reviewed on the Reviews page, the
  average hours a week and difficulty out of 5, and how many reviews they come from (#133).
- **Getting there** in the schedule builder also says how long each trip of 8 minutes' walk or more takes by bike,
  and between classes whether biking makes it in time when walking won't (#392).
- A professor's details on a course page start with **Students on this site**: from the reviews posted here that
  name them for that course, how many would take it again, the difficulty, hours a week and the tags picked most,
  with a link to read them. Rate My Professors stays below it, apart (#155).

### Changed

- The privacy, terms and data sources pages give illinischeduler@gmail.com for questions, corrections and removals, so an instructor shown with the wrong ratings needn't open a public GitHub issue. The terms page has a new **Corrections and removals** section: a wrong Rate My Professors match is fixed within a week, and anything not from a public source is removed or hidden (#283).
- Every student review has an **Ask for removal** email link next to Report, to illinischeduler@gmail.com, with the review filled in; no sign-in or GitHub account needed. The terms page gives the same address in place of the GitHub issue, and says a maintainer answers within 2 days (#394).
- Degree checklist: catalog lines like "Restricted to students with Sophomore, Junior, or Senior class standing", "junior standing" and "Restricted to students in the X department" are read as prerequisites. They're checked against the class standing and major you pick in step 1, and when the site can't tell it now says what's needed ("can't tell: needs Senior class standing") instead of only "can't tell" (#401).
- The header's Sign in is a dropdown with **Reviews** right under it (Reviews moved out of the tabs on wide screens). Once you're signed in the same dropdown shows your NetID, with Your data and **Sign out**.
- Gen-ed finder: the table keeps the normal cursor, and the term row (the years) shows the drag cursor.
- Degree checklist: the course rows no longer repeat "Also counts for ..." and the gen-ed tags, the professor stepper says "1 of 3" instead of "1 of 3, best", and the GPA line says "N students" instead of "course, N students".

### Fixed

- The (i) boxes no longer cut off long links, like a catalog address.

## [0.19.0] - 2026-12-01

### Added

- A **Your data** page, linked from the footer: sign in with your Illinois Google account to see every row the review
  database holds for you, exactly as stored, next to what everyone else sees, with the tables' column names so you
  can check there's no name or address. Delete one review or all of them. It also lists everything this site saved
  in your browser, shows each one, and deletes any of it (#379).
- Reviews also refuse a phone number written as ten digits in a row (unless it's a book's ISBN) and an email address
  written out ("netid at illinois dot edu"). Curse words and slurs in a review show starred out, like "sh*t"; the
  form says so before you post (#376).
- Reviews on course pages have a **Report** button too; signing in to report comes back to that course page. Reviews
  still post at once, but a person now checks every reported review, and every review that had a slur starred out
  (#383).
- Signed in, the header shows your NetID, with **Your data** and **Sign out**. Posting and reporting reuse the
  sign-in instead of asking again; signing out deletes it at once, and it ends on its own after two hours (#379).
- Signed out, the header shows **Sign in** with a profile icon (the last row of the menu on phones). It opens the
  Your data page, where you sign in with your Illinois Google account (#384).
- Reviews can be posted. **Post review** asks you to sign in with your Illinois Google account, so only students
  post, one review per course and term. Reviews show no name, and appear at once under Find reviews and in a new
  **Student reviews** section on each course page. Anyone can report a review; three reports hide it (#132).

- An **Online** filter in the gen-ed finder, under Category: only gen-eds with an online section next term.
- The HTTP API is live at https://gdohyixadwipbmeennlt.supabase.co/functions/v1/api, for scripts and AI tools: course search, one course's sections, the
  gen-ed finder and the schedule builder, with no key. AI apps that add a connector by URL can use the MCP server at
  `https://gdohyixadwipbmeennlt.supabase.co/functions/v1/api/mcp` (#247).
- The AI-app package is also on GitHub Packages as `@illini-scheduler/illini-scheduler-mcp`, one more place to
  install it from (#167).
- The AI-app package is on npm: **Use it from your AI app** now sets it up with `npx -y illini-scheduler-mcp`, which
  starts the newest version each time (#167).
- A **Reviews** tab with two options. **Find reviews**: search a class, pick a professor teaching it or who taught
  it in the last 3 years (a box finds one by name when there are many), and see their Rate My Professors ratings and
  reviews for that class, and your own drafts. **Write a review**: type a subject or course code and pick the course
  from the list, then the term, the professor, hours a week, major or non-major, attendance, difficulty and whether
  you'd take it again. Tap green or red tags about the professor; they show at the top of your review. Reviews can't
  be posted yet, so each one is saved as a draft in your browser (#128, #357, #360).
- Find reviews says when a professor teaches only restricted sections of a class, like Gabriele La Nave's MATH 231 EL1
  and EL2 for new engineering freshmen, and quotes Course Explorer's restriction, since their reviews may come mostly
  from those students (#371).
- Links to the old kamransingri.github.io address open the same page at the new one. The first time, it asks whether
  to bring over the schedule, plans, My courses and settings you saved on the old address, and only fills in what's
  empty here (#334).

### Changed

- The terms page lists the rules for posting a review, and the review form links to them: who can post, what's
  shown, what isn't allowed, how reports work and how to ask for a review to come down (#131).
- A review whose comment has an email address or a phone number isn't posted: the form says to take it out first
  (#134).
- A course page's sections are in a dropdown: **Show N sections** opens the list. A CRN link, or **Sections** in the
  bar at the top, opens it straight away. Each group of sections (a lecture and its labs) can be hidden and shown again.
- The gen-ed finder's table and term row have no scrollbar: drag them sideways with the mouse, swipe, or use the
  arrow keys.
- Reviews you save are listed under **Your reviews** instead of "Your drafts", each marked posted or not posted.
- Just opened and the home page say live seat updates are under development. GitHub runs the live check only a few
  times a day, not every 10 minutes, so most changes show up with the daily check until the backend does it (#160).
- The project moved into the **illini-scheduler** GitHub organization. The site is now at
  https://illini-scheduler.github.io/illini-scheduler/ (links to the old kamransingri.github.io address forward
  there), its data, API, feeds and the AI-app package read from there, and the repository is
  github.com/illini-scheduler/illini-scheduler (old repository links redirect).

### Removed

- **Grades over time** on course pages. The course average and grade mix stay under Professors.
- The second copy of the site on Cloudflare (`illini-scheduler.kamransingri.workers.dev`): GitHub Pages is the one
  site (#245).

## [0.18.0] - 2026-11-29

### Added

- Winter session classes are in the data (`winter.json`, for scripts and AI tools): Winter 2027's 59 classes, all
  online, with how many of the last three winters each ran in. A course that runs only in winter is "Winter only"
  instead of "Not offered recently", and "When it's offered" says "plus winter" for a class that runs most winters
  (#269).
- Winter session classes on the site (#270): a **Winter** view in the gen-ed finder's term row (Winter 2027, before
  Spring 2027), a Winter line and tab on the course pages of courses that run in it, and a winter badge in the
  search. Winter classes with no course page here open Course Explorer.
- The degree checklist says when the next AP, IB, ACT and SAT credit tables are due: CITL usually publishes the
  2027-2028 tables around the end of April 2027 (#109).
- The course data files (`course/<SUBJECT>/<NUMBER>.json`, for scripts and AI tools) list what a course says to buy,
  each with the sentence it came from: Day1Access charges, lab fees, iClicker, access codes, lab kits and laptops, from
  Course Explorer and the physics course pages (#61). Course pages will show it later (#62).

### Changed

- The privacy page says that what the site saves in your browser shares its storage with any other GitHub Pages site
  under kamransingri.github.io, and that nothing else is published there until the site has its own address (#276).
- The degree checklist's three steps open and close from their headings, and step 1's heading names your program
  ("Major - Finance + Data Science, Minor - Statistics"). The college dropdown under the program boxes is gone (type
  or browse instead), and class standing is asked only of undergraduates. What's left shows each requirement's options
  as a table with column headers. Exam cards show the credit and placement, with CITL's notes behind an (i).
- The header has no separate Search button any more. Off the home page, the **Course search** tab opens the search
  instead; double-click it (or click the logo) to go to the home page.
- Professors' award badges include the ISG FLEX Award, which replaced Teachers Ranked as Excellent in Fall 2025, so
  Fall 2025 to Summer 2026 awards show. The badge says "Teaching award" (#267).
- The degree checklist is three steps (#243): 1 Your program (major, minors, and your level and class standing, which
  the schedule builder now reads from here too), 2 What you've taken (one box with tabs for typing a course, pasting a
  transcript and exam scores, instead of four separate blocks), 3 What's left (open requirements first, finished ones
  one line each). The four-year plan is "Plan by term" after the requirements, closed until you start a plan.
- The header has a **Gen-ed finder** tab again, next to Course search, and the home page's "Popular gen-eds" row is
  gone.
- Links to other sites (Rate My Professors, Course Explorer, Self-Service, GitHub...) open in a new tab.
- A professor's Rate My Professors bars are coloured from red to green by how good they are for you: high quality,
  low difficulty and high would-take-again are green. The "lower is easier" note is gone.
- A professor's reviews on a course page are only that course's. When there are none for it, their reviews for other
  courses show instead, marked as such.
- A course page's sections say "restricted" instead of "may be restricted", and so does the schedule builder. Seats
  say only Open, Restricted or Closed, without "since" a date.
- The Watch button says what it does when you point at it: Just opened lists the section first and can notify you.
- Course pages say each thing once (#241). What changed is gone as a section: "All changes" under Biggest recent change
  opens the list in place. Seat changes is gone too: they're on Just opened, and the RSS seat
  feed is in the Sections heading. Took this course? is one line under Professors, and the best pick
  weights are behind "How the best pick is scored" under the professor list. The in-page links are Professors,
  Sections and Grades.
- The schedule builder's results say each thing once (#239). Four numbers sit above the calendar (Expected GPA, Credit
  hours, Days off, Day span), with how Expected GPA is worked out behind its info button. The section list comes
  straight after the calendar, and each row shows the course, section, times, seats, Copy CRN and Lock; the professor,
  their score, backups, same-time sections and "Keep this time" are under "Professor, backup and more". A closed
  section says so on its own row ("Closed: Watch, or use backup AD4"), so the just-closed box and Sections to watch are
  gone. Download .ics, Copy share link and Ask your AI are in one **Save or share** menu next to Register in
  Self-Service and Copy all CRNs. Compare the top schedules starts closed, with Expected GPA, Days off, Day span, Gaps,
  Open now and what's different.
- The header's Search no longer shows a `/` box next to it. Pressing `/` still opens the search.

### Fixed

- Professors with a two-part surname that Rate My Professors lists under one part now get their ratings, such as Wade
  Fagen-Ulmschneider ("Wade Fagen" on RMP). They show after the next nightly data refresh.

## [0.17.0] - 2026-11-27

### Added

- Degree checklist: tracks. Programs that ask you to pick one track (the Economics, Classical Languages and Legal
  Studies minors, Physics, Classics, Media & Cinema Studies) now have a Track picker. Only the picked track's
  requirements show; the others stay in the picker, and the pick travels in the share link (`tr=`). Until you pick, a
  "Pick a track" requirement keeps the program from looking finished.
- An HTTP API for scripts and other student projects: course search, one course's sections, the gen-ed finder and
  the schedule builder at `/v1/`, with an OpenAPI description, the same answers as the MCP server, and no key
  (docs/API.md, "HTTP API"). It needs no database: a Supabase Edge Function built from `api/` reads the site's JSON
  from GitHub Pages, and it goes live once the Supabase project is set up (docs/BACKEND.md).
- A hosted MCP server at `/mcp` on the same API: AI apps that add a connector by URL get the same five tools as
  `npx illini-scheduler-mcp`, with nothing to install. It keeps nothing between requests and logs only which tool
  was used, never the question.
- A licence: the code and the MCP server's npm package are under the MIT licence (LICENSE). The data keeps its
  sources' terms, as docs/API.md says.

### Changed

- Degree checklist: each course option's "Best professor" column is now **Professor**, with arrows that step through
  everyone teaching it next term, best first. The row's GPA (that professor's own GPA in the course), score, RMP and
  open lectures change with the professor shown. The exported course summaries gain each professor's GPA (`profs[].g`,
  docs/API.md).

- The home page's popular gen-eds are course codes now (PSYC 100, ECON 102...): the gen-ed courses the most students
  took, each opening its course page, with "All gen-eds" for the finder.
- The header's Search is part of the tab strip instead of a boxed button next to it, and shows its `/` shortcut.
- The gen-ed finder's term switch is a row of terms in order with their years (Summer 2026, Fall 2026, Spring 2027,
  Summer 2027...) across the page. The terms without data are greyed out.

- Seat changes have one wording everywhere (#242): "Opened", "Opened, restricted" or "Closed", on the home page,
  Just opened, course pages and the schedule builder. Just opened's two "Only" checkboxes are one **Show** control
  (All, My schedule, Watched), next to **Closings too** and the search box. The home page's link is "All openings".
  Links with `?mine=1` and `?watch=1` work as before.

- The schedule builder's plans are one control (#240): "Plan: Fall main" opens a menu with your other plans, New
  plan, Duplicate, Rename, Delete and Compare plans, so it stays one line on a phone. A shared link shows one banner
  with at most two buttons: keep it as a new plan, or go back to yours ("How they differ" opens the must-haves). "This
  link is your plan" and "Deleted Fall main. Undo" are short notices that go away on their own. Saved plans and share
  links are unchanged.

- The gen-ed finder shows the term, the categories, Double-dips only and the sort (#244). Show, Your times, Credit
  hours, Minimum RMP rating and the best pick score weights are under one **More filters** that says how many are on,
  and the phone's Filters button counts every filter that's on. Filter links are unchanged.

- The schedule builder's left column is shorter (#238). Must-haves show No classes before, Done by and Days off;
  lunch, blocked times, open-only, no rushed walks, only sections you can register for, special sections and About you
  are under one **More options** that says how many are on. What matters to you shows the six presets, with the
  sliders under **Customize** ("Custom" shows when they don't match a preset). Each course's section dropdowns are
  behind **Pick sections**, and the course says what's locked ("Locked: L1", with Unlock). Saved settings and share
  links are unchanged.

- Pages have a budget (#237): docs/DESIGN.md Part 5 gives each page's main job and what shows first at 1280px and
  375px, and the rules that keep pages from growing back (one banner at a time, one "More" per area that says how many
  options are on, rows don't grow, one place per thing, three tabs). Task and Parent issues now say "Where it goes",
  and pull requests that change a page show it before and after.

- The site header is easier to get around (header critique). It has three tabs: Course
  search, Degree checklist and Schedule builder. The gen-ed finder is part of Course search: the home page's new
  "Popular gen-eds" row opens it with a category picked. Just opened is still a click away from the home page, course
  pages, the schedule builder and the footer. Search works from every page: a Search button in the header
  (and next to Menu on phones), or press `/`. The header slides away while you scroll down and comes back as soon as
  you scroll up, so it's never a long scroll away. After "Add to schedule" on a course page, "Open schedule builder"
  is right next to it. Keyboard focus in the header is now clearly visible, the phone buttons are easier to tap,
  Escape or a tap outside closes the menu, and screen readers hear the schedule count.

- A tidier footer: links grouped into Plan, More and Policies, only the current version (every version is on What's
  new), and the long data-sources paragraph moved to the Data sources page it already had.
- Faster deploys: a push to `main` reuses the database from the last nightly refresh instead of fetching every source
  again, so it goes live in a few minutes instead of about 28. The nightly run still refreshes everything; add
  `[refresh data]` to a commit message or pull request title (or tick "Refresh data" on a manual run) to refresh on a
  push. Lighthouse runs on refresh runs only.
- The header has four links: Just opened left it and is reached from the home page, course pages, the schedule
  builder and the footer.

## [0.16.0] - 2026-11-25

### Added

- Degree checklist: SAT and ACT scores (#104). Add your ACT English or SAT EBRW score next to AP and IB: 35+ (or 740+)
  gives RHET 105 credit and fills Composition I (34+ and 730+ for 2025-2026), lower scores show CITL's Rhetoric
  placement, and ACT Math 25 or SAT Math 590 or below shows the Chemistry 101 recommendation. RHET 105 from both an
  ACT/SAT score and AP English Language counts once. Scores travel in the share link (`t=`), and the weekly CITL
  check now watches the ACT and SAT rows and the Rhetoric and Chemistry placement pages.
- Degree checklist: 26 more majors and concentrations (#231), 317 instead of 291. The importer skipped the joint-
  college majors (Statistics & Computer Science, Mathematics & Computer Science, most CS + X majors, Agricultural &
  Biological Engineering and its six concentrations, Dance & Kinesiology) and Statistics, BSLAS, because their catalog
  links didn't match its pattern. Music Composition, BMUS and four ACES majors new for Spring 2027 (Consumer Economics
  and Finance, Environmental and Resource Economics and Policy, Food and Agribusiness Management, and the Agricultural
  & Applied Economics concentration) are in too. The importer now lists every index link it skips, with the reason.
- Degree checklist: minors your major can't take are greyed out (#230). In the minor picker, a minor closed to your
  major still shows, with "Not open to Journalism, BS" (or your major), and can't be picked. 24 minors carry a rule,
  each in the catalog's or department's own words with a link, such as Computer Science (not for CS, CS + X or
  Computer Engineering majors), Media (not for College of Media majors) and International Business (Gies only). A
  link or saved list with a combination that isn't allowed keeps the minor and says why at the top of its checklist.
- Degree checklist: undergraduate certificates (#113). The 22 LAS certificates can be picked beside the major in the
  minor slots, with a link to the unit's page and one box to tick; they aren't in the Academic Catalog (D54).
- Schedule builder: Getting there (#96). Pick the hall or building you live in (or use where you are now) and each day
  of a schedule says when to leave and whether to walk or take an MTD bus, with the stop, route and time, then the
  trip home. Between classes that are too far apart to walk in time, it shows the bus that makes it, or how late
  you'd be. Times come from MTD's published timetable and are estimates; where you live stays in your browser.
- Schedule builder: a map of each day (#95). In Getting there, "Show Monday's map" puts that day's classes on a campus
  map, numbered in class order with where you live, and lists the same stops with the walk to each and any tight
  ones. The map loads only when you open it.
- Getting there: drop a pin on the map for where you live (#96), if your place isn't in the list. It's saved in your
  browser only, rounded to about 100 m.
- Prerequisites are checked against My courses (#21). Each course option in the degree checklist says "Prerequisites
  met", "met if you take CS 225 at the same time", "not met: needs CS 173 or MATH 213" or "can't tell", next to the
  catalog's sentence. A new **You can take next** list shows the courses on your major's open requirements whose
  prerequisites you meet and that run next term, best picks first. The four-year plan warns when a planned course's
  prerequisites won't be done by that term.

- Paste your transcript or DARS audit into the degree checklist (#20). Copy Self-Service's Academic History or a DARS
  audit and paste it under My courses: the courses are read in your browser (nothing is sent or saved), shown as
  "adds 13, updates 1 (3 in progress)" with a box to leave any out, and applied to My courses. Withdrawn, failed or
  audited attempts are listed instead of added, lines it can't read are shown, and test credit on the transcript
  replaces the AP/IB estimate.
- A data sources page (#191), linked from the footer: where course, grade, gen-ed and rating data comes from, who
  publishes it and how often the site reads it. It quotes the University's FERPA exclusion from the GPA dataset, and
  a course's "Sections of 20 or fewer students are withheld" note links to it.
- Just opened says what each section is and who teaches it (#162): "Lecture with Geoffrey Challen" or
  "Discussion/Recitation" under the course name.
- Professor ratings from Rate My Professors show as three meters on course pages (#197): quality, difficulty
  (marked "lower is easier") and would take again, each with its number, instead of one line of small grey text.
- Paste your AP or IB scores in the degree checklist (#199, #200) instead of adding each exam by hand. Copy your
  College Board score page or IB results page into the box, check what was found (exams not recognised and ones
  that would replace an exam you entered are listed), then apply. Retakes keep the highest score. The text never
  leaves your browser.
- A privacy page (#142), linked from the footer: what the site keeps in your browser (every storage key, listed by
  what it holds), the little that leaves it (share links, and seat alerts once they're on), and a button that deletes
  everything the site saved in this browser. No accounts, analytics, ads or trackers.
- Terms of use (#143) and an AI use policy (#144), linked from the footer next to Privacy. The terms say the site is
  unofficial (check before you register), comes with no warranty, and how to reuse its data with credit to the
  sources. The AI use policy says how AI tools are used to build the site, that it never sends what you enter to an AI
  service, and how AI tools may read its data.
- Seat alerts with the site closed, on the site's side (#90). **Alert me** on a watched section asks once for
  notification permission, subscribes this browser and sends the alert server only the push address and the
  section's term and CRN; **Stop all alerts** or no longer watching a section undoes it. iPhones are told to add the
  site to the Home Screen first. The buttons appear once the alert server (#91) runs; until then Just opened works
  as before. docs/PUSH.md has the server's side.
- The site can be added to a phone's Home Screen and opens there as an app of its own.
- A four-year plan in the degree checklist (#114). Pick your expected graduation term and add the courses you still
  need to each term ahead (summers if you want them). Each term shows its hours, and each requirement says the term
  your plan finishes it in, or that it doesn't. My courses count as already done. The plan is saved in this browser
  and in the share link; older links open as before.
- Move courses around the four-year plan (#115): drag a course from a requirement's course options into a term, or
  from one term to another. Each planned course also has a **Move to** menu that works with the keyboard and screen
  readers, and on phones, where terms stack in one column.
- Warnings in the four-year plan (#116): a course placed in a term it doesn't usually run in ("Usually runs in fall
  only, not in Spring 2028", from the last four years of offerings), and a term over the 18-hour limit or under 12
  hours (not full-time), as in the schedule builder. Moving the course clears its warning.
- Minors whose catalog page asks for coursework distinct from the major say how much you have (#112). 30 minors
  ask for six hours (usually advanced, or two advanced courses for Animal Sciences) that don't also count toward the
  major, and almost all toward another minor too. Their checklist shows the rule in the catalog's words, which of your courses count, which don't
  because your major uses them, and flags a minor that leans on courses your major already uses.
- The source note on a course's GPA names and links Wade Fagen-Ulmschneider's GPA dataset and says what released the
  terms shown: FOIA requests before Spring 2025, Urbana Senate item EP.25.072 from Spring 2025 (#193). docs/API.md and
  llms.txt say the same, and a source note's links can be reached with the keyboard.
- The schedule builder works out walking time between back-to-back classes from building locations (#94). Each
  schedule lists the walks that take longer than the gap before the next class ("14 min walk, 10 min gap"), and a
  new must-have, **No rushed walks between classes**, skips schedules that have one.
- Getting there names your best bus (#216): the MTD line from a stop near where you live that reaches the most of
  your classes without a transfer, where to get off for each, the classes close enough to walk, and the next two
  lines. The line can be shown on the map.
- Classes on the schedule builder's week calendar lock and unlock with a click or Enter (#138), and "Lock this
  schedule" and "Unlock all" sit next to Copy all CRNs. On a phone, a tap opens the class's details with a Lock button.
- "Ask your AI" on course pages and schedules (#103) shows a short summary (sections, times, CRNs, GPA, Rate My
  Professors ratings, your must-haves) and a starter question, and copies exactly that text to paste into any AI app.
  The site sends nothing.
- Course pages always show the same term tabs (#140): this term, next term, and the next summer and fall. A term
  Course Explorer hasn't published is greyed out and says so; one the course isn't offered in is greyed but opens; the
  summer tab shows the course's summer line. Arrow keys move between the tabs, and the schedule builder's term list
  shows the unpublished terms greyed out.
- Time locks (#139): when two sections meet at the same time, "Keep 11am MWF, any section" keeps the course at that
  time in every schedule, whichever section it is, instead of locking one CRN. Share links carry it (`CS124@21-660`)
  and older links still open.

### Changed

- A lighter repository (#227): old screenshots and daily availability files were removed from git history, so a fresh
  clone went from about 47 MB to about 9 MB. Nothing in the site changed. Anyone with an older clone should re-clone
  (or `git fetch origin && git reset --hard origin/main`) before pushing.

### Fixed

- Your best bus: a line is suggested only when walk + ride + walk beats walking all the way (it ignored the ride, so
  a slow loop could win), each line is listed once, and MTD's "N/A" direction no longer shows ("toward N/A to
  Illini Union" now reads "toward Illini Union"). D53.3.
- Pipeline on Windows: `buildings.json`, `transit.json` and the OpenStreetMap cache are written as UTF-8, not the
  system code page, so the "©" in the OpenStreetMap credit no longer breaks them. The AP/IB score-import test reads
  tables with Windows line endings.
- Moving a course in the four-year plan right after the page opens works, instead of saying the course isn't in the
  course data until that data has loaded.

## [0.15.0] - 2026-11-20

### Added

- Up to three minors in the degree checklist (#111). Each one gets its own checklist and tick boxes under the major,
  and the share link carries all of them (`mn=` takes a list). A course that counts toward two of your minors is
  pointed out, since the catalog doesn't give a rule for that. Links and saved lists with one minor open as before.
- The MCP server comes with every release (#101). Claude Code, Claude Desktop and other MCP apps start it with
  `npx -y` and a link to the latest release, with no copy of the repository or build step. A new page, **Use it
  from your AI app** (linked in the footer), has the setup, and mcp/README.md the full guide. The server has the
  site's version, and CI installs the package into an empty folder and calls every tool before each merge.

## [0.14.1] - 2026-11-19

### Changed

- "New plan" in the schedule builder starts blank: no courses and the default must-haves and priorities. Duplicate
  still copies a plan with everything in it.
- A link with the same courses as one of your plans but other must-haves or priorities no longer opens as a new plan.
  The builder opens your plan with the link's rules, doesn't save them, and asks whether to use them in your plan,
  save them as a new plan, or keep yours.

## [0.14.0] - 2026-11-19

### Changed

- Opening a shared schedule link never replaces your own courses: it opens as a new plan, or as your own plan when
  it's one of yours.
- Summer classes are part of the site instead of a separate tab (#121, #122, #123, #124). The gen-ed finder has a
  Summer view with the old page's filters (gen-ed, session, online or on campus, ran every summer). Course pages say
  when a course runs in summer, and the search marks summer courses and finds summer classes that have no page here.
  Old /summer/ links open the same classes in the gen-ed finder. The header has five tabs, with their icons from
  1024px up.
- A simpler home page: the search, often-searched courses and Just opened, which now has a blue outline instead of
  a grey fill. The page grid, build numbers and "How it works" are gone; every page is in the header.

### Added

- Named schedules in the schedule builder (#26, #117, #118, #119). Keep up to 10 plans, like "Plan A" and "Plan B if
  CS 225 fills", each with its own courses, locks, must-haves, share link and .ics file. Create, duplicate, rename
  and delete them (with Undo) above the builder; your current courses and must-haves become Plan A. **Compare plans**
  puts each plan's best schedule side by side with the same numbers as the top-schedules table and says what's
  different ("CS 225 at 2pm TR, Fridays off"); open any plan from there.
- The MCP server builds schedules (#100). `build_schedules` takes a list of courses, locked CRNs, must-haves (earliest
  start, latest end, days off, lunch break, blocked times, open sections only) and what matters to you, and returns
  the top schedules with their CRNs, the way the site ranks them, or why nothing fits. Each schedule comes with a link
  that opens it in the schedule builder.
- An MCP server for your own AI app (#99). Add `mcp/` to Claude Desktop, Claude Code or another MCP client and ask
  about UIUC courses. It can search courses, show a course's sections with CRNs, seats, restrictions and professors'
  GPAs and ratings, find gen-eds ranked the way the site ranks them, and give the term dates. Answers come from the
  site's data and say when it was built. Setup: mcp/README.md.
- The data as an API for scripts and AI tools (#98). `llms.txt` at the site root says what the site covers and where
  the data files are. `docs/API.md` explains every file and field, its units and how often it's refreshed.
  `meta.json` has a `format_version` that goes up when a field is renamed or removed. A test fails when an exported
  field isn't in API.md.
- Restriction check (#78, #79, #80, #81). A new "About you" panel in the schedule builder takes your level and class
  standing; your major and minor come from the degree checklist. Each section's "Restricted to ..." and "Not intended
  for ..." sentences are checked against it. The builder skips sections that clearly leave you out (the new must-have
  "Only sections I can register for", on by default; sections you lock are kept). A locked one gets a warning in
  Course Explorer's words, and every restricted section is marked "Not for you", "May be restricted" or "Restricted:
  you qualify", on course pages too. A course where every lecture leaves you out says so in the cart. About you stays
  in your browser and isn't put in share links.
- Schedule builder: a backup for every section of your schedule, for when a section fills during registration (#74,
  #75, #76, #77). Each section shows the best other section of that course that still fits the rest of your week and
  your must-haves, with its CRN, seat status and why it's the backup ("same time, same professor"); more are a click
  away. "Use this instead" swaps it in (as a lock, so it goes into the share link) and keeps the rest of the schedule.
  While the page is open, a chosen section the live seat feed sees close is flagged with its backup. When nothing
  fits, it says why: closed, clashes with another course, or which must-have it breaks.
- Schedule builder: a Finals week view and exam-conflict check (#83, #84, #85). Each schedule's finals are shown by
  day. The builder warns when finals overlap or when three or more start within 24 hours, which the Student Code
  counts as an exam conflict. The warning names the course expected to offer the conflict exam and says to contact
  the instructors by the last day of class. The comparison table has a Finals column, and the .ics can include the
  finals.
- Schedule builder: credit-hour warnings with a link to the Registrar's limits (#82). Over 18 hours in fall or spring
  (9 in summer, one class in winter) says your college office has to approve an overload; a schedule under 12 hours
  says it isn't full-time, which can matter for financial aid, scholarships, insurance and visas. Variable-credit
  courses count as a range ("15–18"), and the cart shows a running total.

## [0.13.1] - 2026-11-19

### Added

- A quarterly data check (#71). On the 10th of January, April, July and October, `data-check.yml` runs
  `python -m pipeline.data_watch` and opens one issue. The issue has a table of how old each source is on the live
  site, flags what needs a look, and lists the review checklist. Flagged: Wade's GPA data two semesters behind, a file
  Wade changed that the site doesn't have, term dates still estimated, or an AP, IB or catalog year older than the
  current one. Its first run flagged Wade's Teachers Ranked as Excellent list, unchanged since October 2025.

## [0.13.0] - 2026-11-19

### Added

- Schedule builder: each section of a schedule has a Lock button. A locked section stays in every schedule and the
  other courses are built around it, and the schedule on screen stays open (#67). When a lock is why nothing fits, the
  builder names the locked section and offers to unlock it; a locked section that breaks a must-have is named with the
  rule it breaks ("starts at 10:00am, before 10:30am").
- Schedule builder: the lunch break can be changed, 30 to 90 minutes anywhere from 10:00am to 3:30pm (#56).

- Degree checklist: every concentration with requirements of its own is a program you can pick, 120 in all, such as
  "Psychology: Cognitive Neuroscience, BSLAS". Psychology's main page only names its concentrations, so its course
  requirements were missing before.

### Changed

- Degree checklist: Computer Science, Psychology, Economics, Mechanical Engineering, Finance and Accountancy were
  checked by hand against the catalog (#17). CS counts technical electives (18 hours), the team-project course and the
  science elective, and its eight focus areas are one requirement instead of eight tick boxes. Economics counts its
  required courses, 11 hours of advanced ECON and its math. Finance counts its 400-level FIN hours. Mechanical
  Engineering counts its MechSE electives.
- Catalog importer: "(choose one)" in a heading, "one course chosen from", advisory comments, rules above a named
  list, and headings with hours but no list are read correctly. 59 programs have fewer tick boxes and more counted
  rules.
- Degree checklist: a course approved for Advanced Composition or Quantitative Reasoning II now also counts for its
  other gen-ed category, as the campus gen-ed policy allows. HIST 140 fills Advanced Composition, Humanities and
  Western cultures, where Humanities used to say "rules unclear" (#18). In Finance, BS, FIN 221 from the business core
  no longer also counts as the "one additional" Finance course.

## [0.12.1] - 2026-11-18

### Fixed

- Course pages: more professors show their grade history and ratings. A course listed under two subjects (MATH 464
  is STAT 410) or meeting with another (CS 498 and NPRE 498) now finds its professor from either, and a name is
  matched using every course it teaches, not only the first. Lecture instructors matched: CS 86%, MATH 91%, STAT 87%,
  up from 83%, 86% and 79% (#12).
- Two professors who share a Course Explorer name in one subject, such as "Li, H" in History, are no longer shown as
  one person.

## [0.12.0] - 2026-11-18

### Added

- Degree checklist: **IB credit**. Add IB exams with their level (Higher or Standard) and score, next to AP exams, and
  the checklist fills in the courses CITL's 2026-2027 table gives, merged with AP credit. Six slips in CITL's table are
  corrected and noted. The weekly CITL check now watches the IB rows too. For dual and transfer credit the checklist
  points to Transferology (#25).
- **Summer courses** page: classes you can take over the summer, with filters for gen-ed, session, online or on
  campus, and classes that ran every recent summer. Until Summer 2027 is published it shows Summer 2026's 656 classes
  and says so (#35).

## [0.11.0] - 2026-11-18

### Added

- Schedule builder: a **Best professor** priority (Medium by default). Each lecture is scored with the course page's
  best-pick score, so schedules prefer the lecture taught by the course's best professor, and of two sections at the
  same time the better professor's is the one picked. Results label the lecture's professor score and "Best pick".
  A "Best professors" starting point turns it to High (#49).

### Fixed

- Degree checklist: course lists the catalog presents as a choice are no longer counted as all required. 23 lists in
  12 programs were affected, among them Political Science's concentration course lists, Speech and Hearing Science's
  "(Select one)" requirements and the Fine & Applied Arts online options. They now show the courses with the catalog's
  heading and a checkbox.

## [0.10.0] - 2026-11-18

### Added

- Renumbered courses carry their history (#29). 33 renumberings are linked, among them the 2026-2027 French, German,
  Italian, Spanish and Scandinavian sequences (FR 103 → FR 203, SPAN 200 → SPAN 210, …), SOCW 300 → SOCW 296 and the
  actuarial courses that moved from MATH to ASRM. The new course page says "Formerly …" with the source, and includes
  the old number's grades, offering pattern and changes, marked "as …". The old URL opens the new page, and searching
  the old number finds it.

## [0.9.0] - 2026-11-18

### Added

- Watch a section (#15). Course pages have a Watch button on every section row for the current and next term, and so
  does the schedule builder's "Sections to watch". Just opened lists the sections you watch at the top with their
  latest status and when they were checked, "Only sections I watch" shows only their changes (so "Notify me" covers
  only them), and "Copy link to this list" shares the list. Your list stays in your browser.
- The live seat check re-reads the courses on a watch list kept in the repo (`data/watch.txt`) on every run, even when
  they're quiet.

### Changed

- Just opened's live status line says how many courses were re-checked, instead of "watched".

## [0.8.0] - 2026-11-18

### Added

- Schedule builder: "Sections to watch" (#27). When a schedule needs sections that were Closed at the last check, it
  lists them with their CRNs and links to Self-Service for waitlists and to Just opened, which now starts filtered to
  your schedule's courses from that link (`/opened/?mine=1`).
- A Versions page (`/versions/`) lists every version and what changed in it, from CHANGELOG.md. The footer names the
  site's version and date and links the three before it and the full list.
- Gen-ed finder: it uses the start time, end time and days off you set in the schedule builder (#30). Each course is
  marked "Fits your times" or says why not ("Outside your times", "Only special sections", "No open section"), and
  "Only courses that fit them" hides the rest. Once you've added courses, "Plan them in the schedule builder" opens
  the builder with them and your must-haves.

### Changed

- Course pages: "Took this course?" sends students to rate their professor on Rate My Professors, choosing the course,
  instead of the "Suggest a note" link that needed a GitHub account.

### Fixed

- Calendar export (.ics): dates now come from the Registrar's Fall 2026 and Spring 2027 academic calendars, with the
  source and read date in every event. Labor Day (September 7, 2026) is now skipped; before, Monday classes showed up
  on it. The builder names the breaks it skips.
- Rate My Professors on course pages: professors who teach this term but not next, and past instructors, are now
  looked up too. MATH 221's Kim Whittlesey (104 ratings) showed "No RMP match" because she isn't teaching in Spring
  2027. Course pages now show RMP for past instructors as well.
- Rate My Professors matching: nicknames ("Bob" for Robert), a middle name RMP lists first and one-letter spelling
  differences now match when the reviews or department back it up; every subject a professor teaches counts, not just
  the first; reviews for a professor's own courses settle which of several same-named people it is.
- A profile only shows on courses it fits: MATH 221's "J. Anderson" was showing the reviews of an Education
  professor with the same name in Course Explorer.
- Course pages show up to 6 RMP reviews per professor, the ones written for that course first (it was 3, from any
  course).

## [0.7.0] - 2026-11-17

### Added

- Degree checklist: minors. Pick an optional minor under your major and its requirements get their own checklist below
  the major's, filled from the same course list, with the same ranked course options. All 127 minors in the 2026-2027
  catalog are imported (`python -m pipeline.catalog_import --only minors`). The minor is saved with your list and
  carried in the share link (`mn=`).
- Degree checklist: a college filter under the major and minor boxes ("Gies Business (6)", "LAS (52)"…) narrows the
  list to one college, and typing then searches only that college.
- Course pages: a "Rate them on RMP" link next to each matched professor's Rate My Professors page, and "Be the first
  to rate" on professors RMP knows but nobody has rated yet. Both open RMP's own rating form; the site posts nothing.
- Degree checklist: completed courses in My courses link to that course's professors, so you can rate yours.
- Degree checklist: CITL's general notes for the AP table you picked, word for word, under your expected AP credit.

### Changed

- Degree checklist: the program box is now labelled Major, and it opens empty with a "Type a major" hint, so you can
  type straight away instead of scrolling the full list.
- Catalog importer: a "Select two of the following:" header row becomes a "choose 2" rule instead of a tick box, and
  requirement files can say `type: minor`.
- The backlog is now GitHub issues (#9 to #34), labelled by area (`degree-planner`, `seats`, `rmp`, `needs-backend`,
  `needs-human`…); docs/IDEAS.md and docs/PROGRESS.md were removed (both are in git history). `.gitignore` also covers
  virtualenvs, logs, editor folders and OS files.

## [0.6.0] - 2026-11-17

### Added

- Degree checklist: add your AP exams and scores and the checklist fills in the courses they're expected to give,
  from CITL's AP credit table for the year you started at Illinois (2024-2025, 2025-2026 or 2026-2027). Calculus BC
  asks for the AB subscore and Music Theory for the aural subscore when the score depends on it; Calculus uses the
  Grainger rows for engineering programs. Each exam shows CITL's placement message word for word, and any course can be
  unticked if you'd rather take it than accept the credit. AP courses count at CITL's hours and carry an "AP credit"
  tag; the scores (not the courses) are kept in your browser and the share link.
- Degree checklist: the hours in My courses (with AP credit and in-progress hours) next to the program's minimum.

## [0.5.0] - 2026-11-17

### Added

- Degree checklist: the program picker is now a search box. Type part of the name ("finance"), an acronym ("CS",
  "MCB", "ME"), a nickname ("polisci") or the college ("Gies", "LAS"), or open it to browse all 171 programs grouped by
  college. Arrow keys and Enter pick; Escape puts your program back. The picked program's college and catalog year show
  under it.
- The site footer shows the version and links to its release notes.
- This changelog, CONTRIBUTING.md (branches, commits, versions and releases) and a pull request template.
- `tools/release.py` with `make release V=…`: moves every version file (web/package.json, its lock file,
  pyproject.toml) to the next version together and turns Unreleased into that version's section.
- Release workflow: when a new version reaches `main`, it tags that commit `vX.Y.Z` and publishes a GitHub release with
  the changelog section. Versions tagged before this (0.2.0-beta.1 to 0.4.0) get their release on its first run.
- CI checks that the version files agree, the changelog covers the version, a version only goes up and isn't tagged
  yet, and branch names follow the convention.
- The branch of a merged pull request is deleted automatically; a manual run of the same workflow deletes older merged
  branches.
- `.github/rulesets/` holds two rulesets for the repository owner to import: `main` only changes through pull requests
  with CI passing (the nightly data jobs can still push), and `v*` tags can only be made by the release workflow and
  never moved or deleted.

### Changed

- Version tags are made by the release workflow on `main`, no longer by hand on a feature branch.
- docs/README.md points here for releases instead of keeping its own table.

## [0.4.0] - 2026-11-17

### Added

- Search by CRN in every search box. A CRN opens the course page scrolled to that section; in the schedule builder it
  adds the course with that section locked.
- Just opened in near real time: the busiest next-term courses are re-checked about every 10 minutes (every 30
  overnight) by a new workflow, and the page updates itself, with an optional browser notification.
- Schedule builder must-haves (earliest start, latest end, days off, lunch break, open sections only) and priorities
  with your own "too early" and "too late" times, five presets and results that follow every change. A table compares
  the top schedules.
- Docs: the Reddit feedback idea, decisions D14, new screenshots.

### Changed

- New logo, a navigation bar with two-word items and dividers, and a home page in sections.
- Gen-ed finder: one chip per category in "Counts for", no time filters, open sections shown by default.

## [0.3.0] - 2026-11-16

### Added

- All 171 undergraduate programs imported from the 2026-2027 Academic Catalog, grouped by college on the degree
  checklist. Rules the catalog writes in prose are shown in its own words (DECISIONS D13.28).

### Changed

- Gen-ed finder: picked categories combine with AND, and results are a ruled table.
- One typeface (Source Sans 3) and an Illini Blue footer.

### Fixed

- Rate My Professors matches compound surnames (CS 173's Daniel Gonzalez Cedre).
- The degree checklist's keyboard test no longer races the data load in CI.

## [0.2.0] - 2026-11-16

### Added

- Degree requirement data (Finance + Data Science, BS, 2026-2027 catalog) and the degree checklist.
- Best pick score, with weights each student can set (DECISIONS D13.18).
- Final-exam times from Course Explorer, and clash warnings in the schedule builder.

### Changed

- The course page is built around professors, on an Illinois brand design system (docs/DESIGN.md).
- Home, search, gen-ed finder, schedule builder and Just opened restyled to match.

## [0.2.0-beta.1] - 2026-11-16

### Added

- Illinois brand tokens, fonts and shared UI components (docs/DESIGN.md).
- Professor rows on the course page: GPA, difference from the course, grades, RMP and open lectures. Each row opens to
  that professor's sections, reviews and exam notes, and Compare shows them side by side.
- Sections grouped by what you register for together.

### Fixed

- A partial Rate My Professors error no longer stops `make data`.
- RSS feeds are written as UTF-8.

[Unreleased]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.32.0...HEAD
[0.32.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.31.0...v0.32.0
[0.31.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.30.1...v0.31.0
[0.30.1]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.30.0...v0.30.1
[0.30.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.29.0...v0.30.0
[0.29.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.28.0...v0.29.0
[0.28.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.27.1...v0.28.0
[0.27.1]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.27.0...v0.27.1
[0.27.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.26.0...v0.27.0
[0.26.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.25.1...v0.26.0
[0.25.1]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.25.0...v0.25.1
[0.25.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.24.0...v0.25.0
[0.24.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.23.0-beta.1...v0.24.0
[0.23.0-beta.1]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.22.0...v0.23.0-beta.1
[0.22.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.21.0...v0.22.0
[0.21.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.20.0...v0.21.0
[0.20.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.19.0...v0.20.0
[0.19.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.18.0...v0.19.0
[0.18.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.17.0...v0.18.0
[0.17.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.16.0...v0.17.0
[0.16.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.15.0...v0.16.0
[0.15.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.14.1...v0.15.0
[0.14.1]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.14.0...v0.14.1
[0.14.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.13.1...v0.14.0
[0.13.1]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.13.0...v0.13.1
[0.13.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.12.1...v0.13.0
[0.12.1]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.12.0...v0.12.1
[0.12.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/illini-scheduler/illini-scheduler/compare/v0.2.0-beta.1...v0.2.0
[0.2.0-beta.1]: https://github.com/illini-scheduler/illini-scheduler/releases/tag/v0.2.0-beta.1
