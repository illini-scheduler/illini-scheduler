import { expect, test } from "@playwright/test";

const req = (page: import("@playwright/test").Page, id: string) => page.locator(`[data-group="${id}"]`);

test("adding a finished course updates the checklist and the URL", async ({ page }) => {
  await page.goto("./degree/");
  const program = page.getByRole("combobox", { name: "Major", exact: true });
  await program.fill("finance data");
  await page.getByRole("option", { name: /^Finance \+ Data Science, BS/ }).click();
  await expect(page.getByTestId("degree-progress")).toContainText("0 of 19");
  await page.getByLabel("Course code").fill("stat 107");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByTestId("my-courses")).toContainText("STAT 107");
  await expect(req(page, "ds-fundamentals")).toHaveAttribute("data-status", "partial");
  await expect(req(page, "qr")).toHaveAttribute("data-status", "partial");
  await expect(page).toHaveURL(/m=STAT107/);
  // a code the site doesn't know is refused with a reason
  await page.getByLabel("Course code").fill("ZZZ 999");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "ZZZ 999" })).toContainText("ZZZ 999 isn't in the course data");
});

test("a shared checklist: done groups fold away, AP credit counts, gen-eds double count where the catalog allows", async ({ page }) => {
  await page.goto("./degree/?p=finance-data-science&m=ECON102,ECON103,STAT107,MATH220~c");
  const sbs = req(page, "sbs");
  await expect(sbs).toHaveAttribute("data-status", "done"); // ECON 102 + 103 also count as social science
  await expect(sbs.locator("[data-code]")).toHaveCount(0); // no options listed for a finished requirement
  await expect(req(page, "calculus")).toHaveAttribute("data-status", "done"); // AP credit
  await expect(req(page, "qr")).toHaveAttribute("data-status", "done");
  await expect(req(page, "business-core")).toContainText("ECON 102");
  // the "Also counts for" tag is gone: the other requirement lists the course itself
  await expect(page.getByText(/^Also counts for /)).toHaveCount(0);
});

test("an Advanced Composition course also counts for its other gen-ed category, as campus policy allows (#18)", async ({ page }) => {
  await page.goto("./degree/?p=finance-data-science&m=HIST140"); // ACP, Historical & Philosophical and Western
  await expect(req(page, "acp")).toHaveAttribute("data-status", "done");
  await expect(req(page, "hum")).toHaveAttribute("data-status", "partial");
  await expect(req(page, "hum")).toContainText("HIST 140");
  await expect(req(page, "hum")).not.toContainText("isn't counted twice");
});

test("the language requirement is ticked by hand", async ({ page }) => {
  await page.goto("./degree/?p=finance-data-science");
  const lang = req(page, "language");
  await expect(lang).toHaveAttribute("data-status", "open");
  await lang.getByLabel("I've met this requirement").check();
  await expect(lang).toHaveAttribute("data-status", "done");
  await expect(page).toHaveURL(/x=language/);
});

test("Add to schedule from the checklist puts the course in the schedule builder", async ({ page }) => {
  await page.goto("./degree/?p=finance-data-science&m=STAT107");
  const row = req(page, "finance-required").locator("[data-code]").first();
  const code = (await row.getAttribute("data-code"))!;
  await row.getByRole("button", { name: "Add to schedule" }).click();
  await expect(row.getByRole("button", { name: "In schedule" })).toBeVisible();
  await page.goto("./schedule/");
  await expect(page.getByTestId("cart")).toContainText(code);
});

test("opening a shared checklist doesn't overwrite your own list", async ({ page }) => {
  await page.goto("./degree/?p=finance-data-science&m=CMN101");
  await expect(page.getByTestId("my-courses")).toContainText("CMN 101"); // saved as your own list
  await page.goto("./degree/?p=finance-data-science&m=ECON102,ECON103");
  await expect(page.getByText("You opened a shared checklist")).toBeVisible();
  await page.getByRole("button", { name: "Back to my list" }).click();
  await expect(page.getByTestId("my-courses")).toContainText("CMN 101");
  await expect(page.getByTestId("my-courses")).not.toContainText("ECON 102");
});

test("375px: the checklist doesn't scroll sideways", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("./degree/?p=finance-data-science&m=STAT107,CMN101,ECON102,ECON103,BUS101,MATH220~c,MATH221~c,MATH234~c");
  await expect(page.getByTestId("degree-progress")).toBeVisible();
  const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(sw).toBeLessThanOrEqual(iw);
});

test("keyboard: type a course code and press Enter to add it", async ({ page }) => {
  await page.goto("./degree/?p=finance-data-science");
  await expect(page.getByTestId("degree-progress")).toBeVisible(); // course data loaded
  await page.getByLabel("Course code").fill("CMN 101");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("my-courses")).toContainText("CMN 101");
  await expect(req(page, "business-core")).toHaveAttribute("data-status", "partial");
});

test("typing part of a course offers matching courses to pick, then Add adds it (#393)", async ({ page }) => {
  await page.goto("./degree/?p=finance-data-science");
  await expect(page.getByTestId("degree-progress")).toBeVisible(); // course data loaded
  const box = page.getByRole("combobox", { name: "Course code" });
  await box.fill("stat");
  const options = page.getByTestId("course-options").getByRole("option");
  await expect(options.first()).toBeVisible();
  await page.getByTestId("course-options").getByRole("option", { name: /^STAT 107 / }).click();
  await expect(box).toHaveValue("STAT 107");
  await expect(page.getByTestId("course-options")).toHaveCount(0); // a whole code closes the list
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByTestId("my-courses")).toContainText("STAT 107");
  // the arrow keys and Enter pick from the list, a second Enter adds
  await box.fill("cmn 1");
  await box.press("ArrowDown");
  await box.press("Enter");
  await expect(box).toHaveValue(/^CMN 1\d\d$/);
  const picked = await box.inputValue();
  await box.press("Enter");
  await expect(page.getByTestId("my-courses")).toContainText(picked);
});

test("programs imported from the catalog say so and show prose rules in the catalog's words", async ({ page }) => {
  await page.goto("./degree/?p=computer-engineering-bs");
  await expect(page.getByTestId("generated-note")).toContainText("Read automatically from the catalog page");
  await expect(page.getByRole("combobox", { name: "Major", exact: true })).toHaveValue("Computer Engineering, BS");
  const manual = page.locator('[data-group^="technical-electives"]').first();
  await expect(manual).toHaveAttribute("data-status", "open");
  await expect(manual.getByTestId("catalog-words")).not.toBeEmpty();
});

test("a restricted minor stays selected from a shared link and explains the catalog rule", async ({ page }) => {
  await page.goto("./degree/?p=journalism-bs&mn=media-minor");
  await expect(page.getByTestId("not-open-warning")).toContainText("isn't open to Journalism, BS");
  await expect(page.getByTestId("not-open-warning")).toContainText("Students pursuing a major in the College of Media are not eligible");
  await expect(page.getByTestId("not-open-warning").getByRole("link", { name: "Check the source page." })).toHaveAttribute("href", "https://catalog.illinois.edu/undergraduate/media/minors/media/");
  await expect(page.locator("#minor-search")).toHaveValue("Media Minor");
  await expect(page).toHaveURL(/mn=media-minor/);

  const picker = page.locator("#minor-search");
  await picker.fill("media");
  const restricted = page.getByRole("option", { name: /Media Minor.*Not open to Journalism, BS/ });
  await expect(restricted).toHaveAttribute("aria-disabled", "true");
  await restricted.click({ force: true }); // exercise the event guard even though aria-disabled blocks normal clicks
  await expect(page).toHaveURL(/mn=media-minor/);
});

test("an Economics major sees the specific Economics minor restriction", async ({ page }) => {
  await page.goto("./degree/?p=economics-balas&mn=economics-minor");
  await expect(page.getByTestId("not-open-warning")).toContainText("isn't open to Economics, BALAS");
  await expect(page.getByTestId("not-open-warning")).toContainText("Economics BALAS");
  await expect(page).toHaveURL(/mn=economics-minor/);
});

test("a hand-checked major (Computer Science): no import note, focus areas in one requirement, technical electives counted (#17)", async ({ page }) => {
  // six 400-level CS courses, one from the team project list; CS 421 is in the core, so it isn't a technical elective too
  await page.goto("./degree/?p=computer-science-bs&m=CS411,CS412,CS440,CS446,CS447,CS473,CS421");
  await expect(page.getByTestId("degree-progress")).toBeVisible();
  await expect(page.getByTestId("generated-note")).toHaveCount(0);
  await expect(req(page, "orientation")).toContainText(/CS 210|CS 211/); // required again, not a tick box
  const focus = req(page, "focus-area");
  await expect(focus.getByTestId("catalog-words")).toContainText("single focus area");
  await expect(focus.getByTestId("catalog-words")).toContainText("Software Foundations: CS 407");
  await expect(focus.getByTestId("catalog-words").getByRole("link", { name: "CS 422" })).toBeVisible(); // a listed course links to its page
  await expect(page.locator('[data-group^="software-foundations"]')).toHaveCount(0); // one requirement, not eight
  await expect(req(page, "technical-electives")).toHaveAttribute("data-status", "done"); // 18 hours from CS 4xx
  await expect(req(page, "technical-electives")).not.toContainText("CS 421");
  await expect(req(page, "team-project")).toHaveAttribute("data-status", "done"); // CS 411 counts for both, as the catalog says
});

test("the major picker searches all majors by name, acronym and college", async ({ page }) => {
  await page.goto("./degree/");
  const program = page.getByRole("combobox", { name: "Major", exact: true });
  const list = page.getByTestId("program-list");
  // focus shows every program, grouped by college
  await program.click();
  await expect(list.getByRole("group").first()).toBeVisible();
  expect(await list.getByRole("option").count()).toBeGreaterThan(100);
  // an acronym: the plain major first, then the CS + X programs
  await program.fill("cs");
  await expect(list.getByRole("option").first()).toContainText("Computer Science, BS");
  await expect(list.getByRole("option").filter({ hasText: "Computer Science +" }).first()).toBeVisible();
  // keyboard: Enter picks the highlighted program and the checklist loads
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/p=computer-science-bs/);
  await expect(program).toHaveValue("Computer Science, BS");
  await expect(page.getByText("The Grainger College of Engineering, 2026-2027 catalog", { exact: true })).toBeVisible();
  await expect(page.getByTestId("degree-progress")).toBeVisible();
  // nothing matches: say so; Escape puts the current program back
  await program.click();
  await program.fill("zzzz");
  await expect(page.getByText(/No major matches “zzzz”/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
  await expect(program).toHaveValue("Computer Science, BS");
  // a college finds its programs; arrows move the highlight
  await program.fill("gies");
  await expect(list.getByRole("option").first()).toContainText("Gies College of Business");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page).not.toHaveURL(/p=computer-science-bs/);
});

test("finished courses link to their professors, so students can rate them", async ({ page }) => {
  await page.goto("./degree/?p=finance-data-science&m=STAT107,CS124~p");
  const mine = page.getByTestId("my-courses");
  await expect(mine.getByRole("link", { name: "STAT 107" })).toHaveAttribute("href", /\/course\/STAT\/107\/#professors$/);
  await expect(mine).toContainText("CS 124");
  await expect(mine.getByRole("link", { name: "CS 124" })).toHaveCount(0); // in progress, not finished
  await expect(page.getByTestId("rate-hint")).toBeVisible();
});

test("step 1 names the program in its heading, and each step opens and closes", async ({ page }) => {
  await page.goto("./degree/?p=finance-data-science&mn=statistics-minor");
  await expect(page.getByTestId("degree-progress")).toBeVisible();
  await expect(page.getByLabel(/from one college/)).toHaveCount(0); // no college dropdown: people know their program
  await expect(page.getByTestId("step-1-summary")).toHaveText("Major - Finance + Data Science, Minor - Statistics");
  const step3 = page.getByTestId("step-3");
  const toggle = step3.getByRole("button", { name: /What's left/ });
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("degree-progress")).toBeHidden();
  await toggle.click();
  await expect(page.getByTestId("degree-progress")).toBeVisible();
  // the options are tables, with column headers
  const table = page.getByTestId("options-table").first();
  await expect(table.getByRole("columnheader", { name: "Course", exact: true })).toBeVisible();
  await expect(table.getByRole("columnheader", { name: "Professor", exact: true })).toBeVisible();
  await expect(table.getByRole("row").nth(1)).toBeVisible();
});

test("class standing is only asked of undergraduates", async ({ page }) => {
  await page.goto("./degree/");
  const about = page.getByTestId("degree-about-you");
  await about.getByLabel("Student level").selectOption("undergrad");
  await expect(about.getByLabel("Class standing")).toBeVisible();
  await about.getByLabel("Student level").selectOption("graduate");
  await expect(about.getByLabel("Class standing")).toHaveCount(0);
  await about.getByLabel("Student level").selectOption("professional");
  await expect(about.getByLabel("Class standing")).toHaveCount(0);
});

test("a minor gets its own checklist from the same course list, and can be removed", async ({ page }) => {
  await page.goto("./degree/?p=computer-science-bs&m=FSHN220,FSHN420");
  await expect(page.getByTestId("degree-progress")).toBeVisible();
  await expect(page.getByTestId("minor-checklist")).toHaveCount(0); // optional: none until you pick one
  const minor = page.getByRole("combobox", { name: /Minor/ });
  await minor.fill("nutrition");
  await page.getByRole("option", { name: /^Human Nutrition Minor/ }).click();
  await expect(page).toHaveURL(/mn=nutrition-minor/);
  const checklist = page.getByTestId("minor-checklist");
  await expect(checklist.getByRole("heading", { name: /Human Nutrition Minor/ })).toBeVisible();
  // the courses you've added count toward the minor too
  const required = checklist.locator('[data-group^="required-courses"]');
  await expect(required).toHaveAttribute("data-status", "partial");
  await expect(required).toContainText("FSHN 220");
  await expect(checklist.locator('[data-group^="select-two"]')).toContainText("2 more courses (0 of 2)");
  await expect(page.getByTestId("minor-progress")).toContainText("0 of 2");
  // the major's checklist is still there, and the link carries both
  await expect(page.getByTestId("degree-progress")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("minor-checklist")).toBeVisible();
  await expect(minor).toHaveValue("Human Nutrition Minor");
  // remove it
  await page.getByRole("button", { name: "Remove Human Nutrition Minor" }).click();
  await expect(page.getByTestId("minor-checklist")).toHaveCount(0);
  await expect(page).not.toHaveURL(/mn=/);
});

test("a certificate is picked in the minor slot, ticked, shared and reloaded (#113)", async ({ page }) => {
  await page.goto("./degree/?p=computer-science-bs");
  await page.getByRole("combobox", { name: /Minor or certificate/ }).fill("neuroscience");
  await page.getByRole("option", { name: /^Neuroscience Certificate/ }).click();
  await expect(page).toHaveURL(/mn=neuroscience-certificate/);
  const cert = page.locator('[data-testid="minor-checklist"][data-minor="neuroscience-certificate"]');
  await expect(cert.getByRole("link", { name: "Program page" })).toHaveAttribute("href", /mcb\.illinois\.edu/);
  await cert.locator('[data-group^="requirements"]').getByLabel("I've met this requirement").check();
  await expect(page).toHaveURL(/x=neuroscience-certificate--requirements/);
  await page.reload();
  await expect(cert.locator('[data-group^="requirements"]')).toHaveAttribute("data-status", "done");
});

test("a minor's tick boxes are kept apart from the major's", async ({ page }) => {
  await page.goto("./degree/?p=finance-data-science&mn=history-minor");
  const more = page.getByTestId("minor-checklist").locator('[data-group^="more-requirements"]');
  await more.getByLabel("I've met this requirement").check();
  await expect(more).toHaveAttribute("data-status", "done");
  await expect(page).toHaveURL(/x=history-minor--more-requirements/);
  await expect(req(page, "language")).toHaveAttribute("data-status", "open"); // the major's boxes are untouched
});

test("a link from before #111, with one minor and its old ticks, opens as it did", async ({ page }) => {
  await page.goto("./degree/?p=finance-data-science&mn=history-minor&x=mn--more-requirements-2");
  const more = page.getByTestId("minor-checklist").locator('[data-group^="more-requirements"]');
  await expect(more).toHaveAttribute("data-status", "done");
  await expect(page).toHaveURL(/x=history-minor--more-requirements/);
});

test("two minors: each gets its own checklist and ticks, and the link brings both back", async ({ page }) => {
  await page.goto("./degree/?p=computer-science-bs&m=FSHN220");
  await page.getByRole("combobox", { name: /Minor/ }).fill("nutrition");
  await page.getByRole("option", { name: /^Human Nutrition Minor/ }).click();
  const another = page.getByRole("combobox", { name: /Another minor/ });
  await another.fill("history");
  // a minor you've picked isn't offered again
  await expect(page.getByRole("option", { name: /^Human Nutrition Minor/ })).toHaveCount(0);
  await page.getByRole("option", { name: /^History Minor/ }).click();
  await expect(page).toHaveURL(/mn=nutrition-minor%2Chistory-minor|mn=nutrition-minor,history-minor/);
  const nutrition = page.locator('[data-testid="minor-checklist"][data-minor="nutrition-minor"]');
  const history = page.locator('[data-testid="minor-checklist"][data-minor="history-minor"]');
  await expect(nutrition.getByRole("heading", { name: /Human Nutrition Minor/ })).toBeVisible();
  await expect(history.getByRole("heading", { name: /History Minor/ })).toBeVisible();
  await history.locator('[data-group^="more-requirements"]').getByLabel("I've met this requirement").check();
  await expect(page).toHaveURL(/x=history-minor--more-requirements/);
  await expect(page.getByRole("combobox", { name: "Third minor" })).toHaveCount(0);

  await page.reload();
  await expect(nutrition.locator('[data-group^="required-courses"]')).toContainText("FSHN 220");
  await expect(history.locator('[data-group^="more-requirements"]')).toHaveAttribute("data-status", "done");
  await expect(page.getByRole("combobox", { name: "Second minor" })).toHaveValue("History Minor");

  // removing the first moves the second up, with its ticks
  await page.getByRole("button", { name: "Remove Human Nutrition Minor" }).click();
  await expect(page.getByTestId("minor-checklist")).toHaveCount(1);
  await expect(page).toHaveURL(/mn=history-minor(&|$)/);
  await expect(history.locator('[data-group^="more-requirements"]')).toHaveAttribute("data-status", "done");
});

test("a joint-college major is in the checklist: Statistics & Computer Science (#231)", async ({ page }) => {
  await page.goto("./degree/");
  const program = page.getByRole("combobox", { name: "Major", exact: true });
  await program.fill("statistics & computer");
  await page.getByRole("option", { name: /^Statistics & Computer Science, BSLAS/ }).click();
  await expect(page).toHaveURL(/p=statistics-computer-science-bslas/);
  await expect(req(page, "computer-science-foundation-3")).toBeVisible();
  await expect(req(page, "probability-and-statistics-foundation-6")).toContainText("STAT");
});

test("a program with tracks shows only the one you pick, and the link keeps it", async ({ page }) => {
  await page.goto("./degree/?p=physics-bs");
  const picker = page.getByTestId("track-picker");
  await expect(picker).toContainText("This program has 5 tracks");
  await expect(page.locator('[data-group="track"]')).toContainText("Pick a track");
  await picker.getByRole("combobox").selectOption({ label: "Astrophysics Track" });
  await expect(page).toHaveURL(/tr=physics-bs%3Aastrophysics-track|tr=physics-bs:astrophysics-track/);
  await expect(page.getByTestId("requirements").first()).not.toContainText("Pick a track");
  await expect(page.locator("main")).toContainText("Astrophysics Track");
  await expect(page.locator("main h4, main [data-group]").filter({ hasText: "Nuclear Physics Track" })).toHaveCount(0);
  await page.reload();
  await expect(picker.getByRole("combobox")).toHaveValue("astrophysics-track");
});

test("Civil Engineering asks for a primary and a different secondary field, or the General Option (D181)", async ({ page }) => {
  // the test serves the fields, so it doesn't depend on which export the build used
  await page.route("**/data/degrees/civil-engineering-bs.json", async (r) => {
    const deg = await (await r.fetch()).json();
    const base = { ...deg.groups[0], kind: "program", section: "Fields", rule: "all", n: null, items: [[["CEE 201"]]], from: [], eligible: [], exclusive: null, notes: [] };
    const names = ["Water Primary", "Roads Primary", "Water Secondary", "Roads Secondary", "General Option Track"];
    await r.fulfill({ json: { ...deg, groups: names.map((name, i) => ({ ...base, id: `f-${i}`, name })) } });
  });
  await page.goto("./degree/?p=civil-engineering-bs");
  const first = page.getByTestId("track-picker").getByRole("combobox");
  const second = page.getByTestId("secondary-picker").getByRole("combobox");
  await expect(page.locator('[data-group="track-2"]')).toContainText("Pick a secondary field");
  await expect(page.locator('[data-group="track-2"]').getByRole("checkbox")).toHaveCount(0);
  await first.selectOption({ label: "Water Primary" });
  await expect(second.locator("option")).toHaveText(["Pick a secondary field", "Roads Secondary"]);
  await second.selectOption({ label: "Roads Secondary" });
  await expect(page.locator("[data-group^=f-]")).toHaveCount(2);
  await page.reload();
  await expect(first).toHaveValue("water-primary");
  await expect(second).toHaveValue("roads-secondary");
  await first.selectOption({ label: "General Option Track" });
  await expect(second).toHaveCount(0);
  await expect(page.locator("[data-group^=f-]")).toHaveCount(1);
});

test("three steps: program, what you've taken in one tabbed box, what's left; the plan folded until there is one (#243)", async ({ page }) => {
  await page.goto("./degree/?p=finance-data-science&m=MATH220~c");
  for (const name of ["Your program", "What you've taken", "What's left"]) await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  const box = page.getByTestId("add-taken");
  await expect(box.getByRole("tab", { name: "Type a course" })).toHaveAttribute("aria-selected", "true");
  await expect(box.getByLabel("Course code")).toBeVisible();
  await box.getByRole("tab", { name: "Type a course" }).press("ArrowRight"); // the tablist pattern: arrows move and select
  await expect(box.getByRole("tab", { name: "Transcript" })).toHaveAttribute("aria-selected", "true");
  await expect(box.getByRole("textbox", { name: "Pasted transcript or DARS audit" })).toBeVisible();
  await box.getByRole("tab", { name: "Exam scores" }).click();
  await expect(box.getByRole("combobox", { name: "AP exam", exact: true })).toBeVisible();
  await expect(box.getByLabel("Course code")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Plan by term" })).toHaveCount(0); // the plan lives on /plan/ only
  await expect(page.getByTestId("plan")).toHaveCount(0);

  // a finished requirement is one line, after the open ones in its section, with no course options
  const calc = page.locator('[data-group="calculus"]').first();
  await expect(calc).toHaveAttribute("data-status", "done");
  await expect(calc.locator("[data-code]")).toHaveCount(0);
  const statuses = await calc.locator("xpath=..").locator(":scope > li").evaluateAll((lis) => lis.map((li) => li.getAttribute("data-status")));
  const firstDone = statuses.findIndex((s) => s === "done" || s === "in_progress");
  expect(statuses.slice(firstDone).every((s) => s === "done" || s === "in_progress")).toBe(true);
});

test("level and class standing set in step 1 are the schedule builder's About you (#243)", async ({ page }) => {
  await page.goto("./degree/?p=finance-bs");
  const about = page.getByTestId("degree-about-you");
  await about.getByLabel("Student level").selectOption("undergrad");
  await about.getByLabel("Class standing").selectOption("junior");
  await page.goto("./schedule/?c=CS124&t=2027-sp");
  await page.getByTestId("more-options-toggle").click(); // About you is under More options (#238)
  const builder = page.getByTestId("about-you");
  await expect(builder.getByLabel("Student level")).toHaveValue("undergrad");
  await expect(builder.getByLabel("Class standing")).toHaveValue("junior");
  await expect(builder.getByTestId("about-major")).toContainText("Finance, BS");
});

test("a second major gets its own checklist from the same course list, in the link, and can be removed (#400)", async ({ page }) => {
  await page.goto("./degree/?p=finance-data-science&m=STAT107,MATH220");
  await expect(page.getByTestId("degree-progress")).toBeVisible();
  await expect(page.getByTestId("major2-checklist")).toHaveCount(0); // optional: none until you pick one
  const second = page.getByRole("combobox", { name: /Second major/ });
  await second.fill("computer science");
  await page.getByRole("option", { name: /^Computer Science, BS/ }).first().click();
  await expect(page).toHaveURL(/p2=computer-science/);
  const checklist = page.getByTestId("major2-checklist");
  await expect(checklist.getByRole("heading", { level: 3, name: /Computer Science/ })).toBeVisible();
  await expect(page.getByTestId("major2-progress")).toContainText("requirements done");
  await expect(page.getByTestId("gened-checklist")).toHaveCount(1); // gen eds once, not at the end of each major
  await expect(checklist.getByTestId("gened-checklist")).toHaveCount(0);
  await expect(page.getByTestId("step-1-summary")).toContainText("Second major - ");
  // the first major's checklist is still there, and a program can't be both majors
  await expect(page.getByTestId("degree-progress")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("major2-checklist")).toBeVisible();
  await expect(second).toHaveValue(/Computer Science/);
  await second.fill("finance");
  await expect(page.getByRole("option", { name: /Finance \+ Data Science/ })).toHaveCount(0);
  await second.press("Escape");
  // remove it
  await page.getByRole("button", { name: /^Remove Computer Science/ }).click();
  await expect(page.getByTestId("major2-checklist")).toHaveCount(0);
  await expect(page).not.toHaveURL(/p2=/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
});

test("375px: the second major fits the phone screen (#400)", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("./degree/?p=finance-data-science&p2=computer-science-bs&m=STAT107");
  await expect(page.getByTestId("major2-checklist")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("a catalog class standing restriction is a prerequisite, checked against step 1's standing (#401)", async ({ page }) => {
  // JOUR 310: "Restricted to students with Sophomore, Junior, or Senior class standing."
  await page.goto("./degree/?p=journalism-bs");
  const line = page.locator('[data-group^="context-courses"] [data-code="JOUR 310"] [data-prereq]').first();
  // no standing yet: it names what it needs instead of only "can't tell"
  await expect(line).toHaveAttribute("data-prereq", "unclear");
  await expect(line).toContainText("Prerequisites: can't tell: needs Sophomore, Junior or Senior class standing (set your class standing in step 1)");
  const about = page.getByTestId("degree-about-you");
  await about.getByLabel("Student level").selectOption("undergrad");
  await about.getByLabel("Class standing").selectOption("freshman");
  await expect(line).toHaveAttribute("data-prereq", "no");
  await expect(line).toContainText("Prerequisites not met: needs Sophomore, Junior or Senior class standing");
  await about.getByLabel("Class standing").selectOption("junior");
  await expect(line).toHaveAttribute("data-prereq", "met");
});

test("a major links its catalog page's Sample Sequence tab; a minor doesn't (D118)", async ({ page }) => {
  await page.goto("./degree/?p=computer-science-bs");
  const seq = page.getByTestId("sample-sequence-link");
  await expect(seq).toHaveAttribute("href", "https://catalog.illinois.edu/undergraduate/engineering/computer-science-bs/#samplesequencetext");
  await expect(seq).toHaveAttribute("target", "_blank");
  await page.goto("./degree/?p=computer-science-bs&mn=history-minor");
  await expect(page.getByRole("link", { name: "Catalog page" })).toHaveCount(2); // the major's and the minor's
  await expect(page.getByTestId("sample-sequence-link")).toHaveCount(1); // the major's only
});

test("a course planned for a term it doesn't usually run in is warned about, and stays in the plan", async ({ page }) => {
  await page.goto("./degree/?p=finance-data-science");
  await page.getByLabel("Add MATH 227 to your four-year plan").first().selectOption({ label: "Fall 2027" }); // MATH 227 runs in spring only
  const warning = page.getByTestId("offering-warning").first();
  await expect(warning).toContainText("Usually runs in spring only, not in Fall 2027.");
  await expect(page.getByLabel("MATH 227 is planned for Fall 2027: move it to another term").first()).toBeAttached();
  await page.getByLabel("MATH 227 is planned for Fall 2027: move it to another term").first().selectOption({ label: "Spring 2028" });
  await expect(page.getByTestId("offering-warning")).toHaveCount(0);
});

test("40 courses taken fit in one compact box with Show all, and a course can still be removed (#548)", async ({ page }) => {
  const codes = Array.from({ length: 40 }, (_, i) => `CS${100 + i}${i >= 30 ? "~p" : ""}`);
  await page.goto(`./degree/?p=finance-data-science&m=${codes.join(",")}`);
  const groups = page.getByTestId("my-course-groups");
  await expect(groups.getByRole("listitem")).toHaveCount(40);
  await expect(groups).toContainText("Completed (30)");
  await expect(groups).toContainText("In progress (10)");
  // a set height of 15rem (240px), scrolling, instead of the full length
  const boxed = (await groups.boundingBox())!.height;
  expect(boxed).toBeLessThanOrEqual(241);
  expect(await groups.evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true);
  // the last course is still reachable and removable inside the box
  await groups.getByRole("button", { name: "Remove CS 139" }).click();
  await expect(groups.getByRole("listitem")).toHaveCount(39);
  await page.getByRole("button", { name: "Show all 39 courses" }).click();
  expect((await groups.boundingBox())!.height).toBeGreaterThan(boxed);
  await page.getByRole("button", { name: "Show fewer" }).click();
  expect((await groups.boundingBox())!.height).toBeLessThanOrEqual(241);
});

test("a requirement's popover links its official source page (#594)", async ({ page }) => {
  await page.goto("./degree/?p=finance-data-science");
  // one with its own source, and one that uses the program's
  const own = req(page, "language").getByRole("button", { name: /^Catalog notes for / });
  const link = (id: string) => req(page, id).getByRole("tooltip").getByRole("link", { name: "Academic Catalog" });
  await own.focus();
  await page.keyboard.press("Tab");
  await expect(link("language")).toBeFocused();
  await expect(link("language")).toHaveAttribute("href", "https://catalog.illinois.edu/general-information/degree-general-education-requirements/");
  await expect(link("language")).toHaveAttribute("target", "_blank");

  // by mouse, without a click: the popover stays open on the way from the (i) to the link
  const info = req(page, "business-core").getByRole("button", { name: /^Catalog notes for / });
  await info.scrollIntoViewIfNeeded();
  await info.hover();
  const box = (await link("business-core").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 40 });
  await expect(link("business-core")).toBeVisible();
  await expect(link("business-core")).toHaveAttribute("href", "https://catalog.illinois.edu/undergraduate/bus/finance-data-science-bs/");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 800 }, hasTouch: true });
  test("a tap opens a requirement's popover, and a tap follows its source link (#594)", async ({ page, context }) => {
    await context.route("https://catalog.illinois.edu/**", (r) => r.fulfill({ body: "catalog" }));
    await page.goto("./degree/?p=finance-data-science");
    const r = req(page, "business-core");
    await r.getByRole("button", { name: /^Catalog notes for / }).tap();
    const [opened] = await Promise.all([context.waitForEvent("page"), r.getByRole("tooltip").getByRole("link", { name: "Academic Catalog" }).tap()]);
    expect(opened.url()).toContain("finance-data-science-bs");
  });
});
