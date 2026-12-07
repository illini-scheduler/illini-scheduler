import { expect, test, type Page } from "@playwright/test";
import { termDates } from "../../lib/terms";

// Map 4 (#96). The bus timetable and building locations are served by the test, so it doesn't depend on which
// pipeline database the build used: every building RHET 105 meets in is put 1.7 km north of "Test Hall", with a
// stop beside each and a bus every 5 minutes, all week.
const LON = -88.23;

function every5(from: number, to: number): [number, number][] {
  const out: [number, number][] = [];
  for (let t = from; t <= to; t += 5) out.push([t, 127]);
  return out;
}

test("pick where you live, see the bus to class, and keep it after a reload, never in the link", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));

  const course = await (await page.request.get("./data/course/RHET/105.json")).json();
  const names = new Set<string>();
  for (const t of Object.values(course.terms) as { sections: { meetings: { b: string }[] }[] }[])
    for (const s of t.sections) for (const m of s.meetings) if (m.b && m.b !== "Location Pending") names.add(m.b);
  expect(names.size).toBeGreaterThan(0);
  const buildings = Object.fromEntries([...names].map((b) => [b, { name: b, short: null, lat: 40.115, lon: LON }]));
  const transit = {
    credit: "Data provided by Champaign-Urbana Mass Transit District",
    feed: { version: "test", start: "2026-08-09", end: "2026-12-19" },
    week: {},
    routes: [["22", "Illini", "5a1d5a", "ffffff"]],
    stops: [
      ["Test Hall stop", 40.1003, LON],
      ["Campus stop", 40.1147, LON],
    ],
    patterns: [
      { r: 0, h: "North", s: [0, 1], o: [0, 6], t: every5(360, 1380) },
      { r: 0, h: "South", s: [1, 0], o: [0, 6], t: every5(360, 1380) },
    ],
    homes: [{ name: "Test Hall", kind: "hall", lat: 40.1, lon: LON }],
  };
  await page.route("**/data/transit.json", (r) => r.fulfill({ json: transit }));
  await page.route("**/data/buildings.json", (r) => r.fulfill({ json: { credit: "© OpenStreetMap contributors", osm_base: null, buildings } }));

  await page.goto("./schedule/?c=RHET105");
  await page.getByRole("button", { name: "Generate schedules" }).click();
  await expect(page.getByTestId("schedule-result")).toBeVisible();
  await page.getByRole("tab", { name: "Getting there" }).click();

  const there = page.getByTestId("getting-there");
  await expect(there).toContainText("Pick where you live");
  await there.getByTestId("home-picker").selectOption("Test Hall");
  // 1.7 km is a 28-minute walk; the bus takes 6 minutes, so the first trip of each day is by bus
  const first = there.getByTestId("trip-leg").first();
  await expect(first).toHaveAttribute("data-kind", "to-class");
  await expect(first).toHaveAttribute("data-bus", "1");
  await expect(first).toContainText("22 Illini");
  await expect(first).toContainText("Test Hall stop");
  // a trip that long on foot also says how long it is by bike (#392)
  await expect(first.getByTestId("trip-bike")).toContainText(/By bike: about \d+ min, locking up included\./);
  await expect(there).toContainText("Data provided by Champaign-Urbana Mass Transit District");
  await expect(page.locator("body")).not.toContainText(/NaN|undefined/);

  // kept in this browser, not in the share link
  expect(page.url()).not.toContain("Test");
  await page.reload();
  await page.getByRole("button", { name: "Generate schedules" }).click();
  await page.getByRole("tab", { name: "Getting there" }).click();
  await expect(page.getByTestId("home-picker")).toHaveValue("Test Hall");
  await expect(page.getByTestId("trip-leg").first()).toHaveAttribute("data-bus", "1");
  expect(errors).toEqual([]);
});

test("with no bus times or building locations, the tab says so instead of breaking", async ({ page }) => {
  await page.route("**/data/transit.json", (r) => r.fulfill({ status: 404, body: "" }));
  await page.route("**/data/buildings.json", (r) => r.fulfill({ json: { credit: "", osm_base: null, buildings: {} } }));
  await page.goto("./schedule/?c=RHET105");
  await page.getByRole("button", { name: "Generate schedules" }).click();
  await page.getByRole("tab", { name: "Getting there" }).click();
  const there = page.getByTestId("getting-there");
  await expect(there).toContainText("Bus times couldn’t be loaded");
  await expect(there).toContainText("No location yet for");
  await expect(there.getByTestId("trip-leg")).toHaveCount(0);
});

test("drop a pin for where you live: saved rounded, used for every trip, kept after a reload, not in the link (#96)", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const course = await (await page.request.get("./data/course/RHET/105.json")).json();
  const names = new Set<string>();
  for (const t of Object.values(course.terms) as { sections: { meetings: { b: string }[] }[] }[])
    for (const s of t.sections) for (const m of s.meetings) if (m.b && m.b !== "Location Pending") names.add(m.b);
  const buildings = Object.fromEntries([...names].map((b) => [b, { name: b, short: null, lat: 40.115, lon: -88.2272 }]));
  await page.route("**/data/buildings.json", (r) => r.fulfill({ json: { credit: "", osm_base: null, buildings } }));
  await page.route("**/data/transit.json", (r) => r.fulfill({ status: 404, body: "" }));
  await page.route("https://tiles.openfreemap.org/**", (r) =>
    r.fulfill({ json: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#eeeeee" } }] } }),
  );

  await page.goto("./schedule/?c=RHET105");
  await page.getByRole("button", { name: "Generate schedules" }).click();
  await page.getByRole("tab", { name: "Getting there" }).click();
  await page.getByRole("button", { name: "Drop a pin" }).click();
  const picker = page.getByTestId("pin-picker");
  await expect(picker.getByRole("button", { name: "Use this spot" })).toBeDisabled();
  const canvas = page.getByTestId("pin-map-canvas");
  await expect(canvas).toHaveAttribute("data-ready", "1");
  // the map opens on the Illini Union (40.1092, -88.2272); the keyboard way puts the pin in its middle
  await picker.getByRole("button", { name: "Put the pin in the middle of the map" }).click();
  await picker.getByRole("button", { name: "Use this spot" }).click();
  await expect(picker).toHaveCount(0);

  const home = page.getByTestId("home-picker");
  await expect(home).toHaveValue("pin:40.109,-88.227");
  await expect(home.locator("option:checked")).toHaveText("Your pin");
  expect(await page.evaluate(() => localStorage.getItem("illini-scheduler:home:v1"))).toBe("pin:40.109,-88.227");
  await expect(page.locator('[data-testid="trip-leg"][data-kind="to-class"]').first()).toContainText("walk");
  await expect(page.locator('[data-testid="trip-leg"][data-kind="home"]').first()).toContainText("Your pin");
  expect(page.url()).not.toContain("pin");

  // clicking the map moves the pin too
  await page.getByRole("button", { name: "Move your pin" }).click();
  await expect(canvas).toHaveAttribute("data-ready", "1");
  const box = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: box.width / 2 + 60, y: box.height / 2 } });
  await picker.getByRole("button", { name: "Use this spot" }).click();
  const moved = await page.evaluate(() => localStorage.getItem("illini-scheduler:home:v1"));
  expect(moved).toMatch(/^pin:40\.1\d\d,-88\.2\d\d$/);
  expect(moved).not.toBe("pin:40.109,-88.227");

  await page.reload();
  await page.getByRole("button", { name: "Generate schedules" }).click();
  await page.getByRole("tab", { name: "Getting there" }).click();
  await expect(page.getByTestId("home-picker")).toHaveValue(moved!);
  expect(errors).toEqual([]);
});

// Live buses (#97). The API is served by the test; the clock is set to a morning of a class day in the term.
const CORS = { "Access-Control-Allow-Origin": "*" };
const ANSWER = {
  stop: { id: "CAMP:1", name: "Campus stop (NW)", lat: 40.1147, lon: LON },
  read_at: "2026-12-07T16:00:00.000Z",
  departures: [
    { route: "22 Illini", color: "#5a1d5a", text_color: "#ffffff", headsign: "North to Lincoln & Killarney", minutes: 0, expected: "2026-12-07T16:00:20.000Z" },
    { route: "22 Illini", color: "#5a1d5a", text_color: "#ffffff", headsign: "North to Lincoln & Killarney", minutes: 7, expected: "2026-12-07T16:07:10.000Z" },
  ],
  credit: "Data provided by MTD. Illini Scheduler not affiliated with MTD",
  note: "",
};

async function openTravel(page: Page, onDepartures: Parameters<Page["route"]>[1]) {
  const course = await (await page.request.get("./data/course/RHET/105.json")).json();
  const names = new Set<string>();
  for (const t of Object.values(course.terms) as { sections: { meetings: { b: string }[] }[] }[])
    for (const sec of t.sections) for (const m of sec.meetings) if (m.b && m.b !== "Location Pending") names.add(m.b);
  const buildings = Object.fromEntries([...names].map((b) => [b, { name: b, short: null, lat: 40.115, lon: LON }]));
  const transit = {
    credit: "Data provided by Champaign-Urbana Mass Transit District",
    feed: { version: "test", start: "2026-08-09", end: "2026-12-19" },
    week: {},
    routes: [["22", "Illini", "5a1d5a", "ffffff"]],
    stops: [
      ["Home stop", 40.1003, LON],
      ["Campus stop", 40.1147, LON],
    ],
    patterns: [{ r: 0, h: "North", s: [0, 1], o: [0, 6], t: every5(360, 1380) }],
    homes: [{ name: "Test Hall", kind: "hall", lat: 40.1, lon: LON }],
  };
  await page.route("**/data/transit.json", (r) => r.fulfill({ json: transit }));
  await page.route("**/data/buildings.json", (r) => r.fulfill({ json: { credit: "", osm_base: null, buildings } }));
  await page.route("**/v1/departures**", onDepartures);
  await page.goto("./schedule/?c=RHET105");
  await page.getByRole("button", { name: "Generate schedules" }).click();
  await page.getByRole("tab", { name: "Getting there" }).click();
  // the first class day of the week, and a morning of that weekday two weeks into the term
  const day = (await page.getByTestId("getting-there").locator("section[aria-label]").first().getAttribute("aria-label"))!;
  const meta = await (await page.request.get("./data/meta.json")).json();
  const dates = termDates(meta.next_term, meta.term_dates)!;
  const d = new Date(`${dates.start}T07:00:00`);
  d.setDate(d.getDate() + 14);
  while (d.toLocaleDateString("en-US", { weekday: "long" }) !== day) d.setDate(d.getDate() + 1);
  await page.clock.setFixedTime(d);
  // back to the week and again to Getting there, so the tab reads the clock
  await page.getByRole("tab", { name: "Week", exact: true }).click();
  await page.getByRole("tab", { name: "Getting there" }).click();
}

test("press the button for the next buses at the stop nearest your class, and only the stop is sent (#97)", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const asked: string[] = [];
  await openTravel(page, (r) => {
    asked.push(r.request().url());
    return r.fulfill({ json: ANSWER, headers: CORS });
  });
  const card = page.getByTestId("live-buses");
  await expect(card).toContainText("The nearest stop is Campus stop");
  expect(asked).toEqual([]); // nothing is asked until the button is pressed
  await card.getByRole("button", { name: "Show the next buses there" }).click();
  const rows = card.getByTestId("live-buses-list").locator("li");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("22 Illini");
  await expect(rows.nth(0)).toContainText("Due");
  await expect(rows.nth(0)).toContainText("North to Lincoln & Killarney");
  await expect(rows.nth(1)).toContainText("7 min");
  await expect(card).toContainText("As of ");
  await expect(card).toContainText("Data provided by MTD. Illini Scheduler not affiliated with MTD");
  expect(asked).toHaveLength(1);
  const q = new URL(asked[0]).searchParams;
  expect([...q.keys()].sort()).toEqual(["lat", "lon"]); // the stop's place, nothing about the schedule or the student
  expect(q.get("lat")).toBe("40.1147");
  expect(q.get("lon")).toBe(String(LON));
  await expect(page.locator("body")).not.toContainText(/NaN|undefined/);
  expect(errors).toEqual([]);
});

test("when MTD isn't tracking a bus at the stop, the card says so and points to the timetable (#97)", async ({ page }) => {
  await openTravel(page, (r) => r.fulfill({ json: { ...ANSWER, departures: [] }, headers: CORS }));
  const card = page.getByTestId("live-buses");
  await card.getByRole("button", { name: "Show the next buses there" }).click();
  await expect(card.getByTestId("live-buses-none")).toContainText("isn’t tracking any bus due at Campus stop");
  await expect(card.getByTestId("live-buses-none")).toContainText("timetable above");
});

test("when live times fail, the tab says they're scheduled, not live, and lets you try again (#97)", async ({ page }) => {
  let n = 0;
  await openTravel(page, (r) => (++n === 1 ? r.fulfill({ status: 503, json: { error: { status: 503, message: "busy" } }, headers: CORS }) : r.fulfill({ json: ANSWER, headers: CORS })));
  const card = page.getByTestId("live-buses");
  await card.getByRole("button", { name: "Show the next buses there" }).click();
  await expect(card.getByTestId("live-buses-failed")).toContainText("scheduled, not live");
  await card.getByRole("button", { name: "Try again" }).click();
  await expect(card.getByTestId("live-buses-list").locator("li")).toHaveCount(2);
});

test("no live buses outside the term, and at 375px the card doesn't scroll sideways (#97)", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await openTravel(page, (r) => r.fulfill({ json: ANSWER, headers: CORS }));
  const card = page.getByTestId("live-buses");
  await card.getByRole("button", { name: "Show the next buses there" }).click();
  await expect(card.getByTestId("live-buses-list")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // a day in summer break: no card
  await page.clock.setFixedTime(new Date("2026-07-15T07:00:00"));
  await page.getByRole("tab", { name: "Week", exact: true }).click();
  await page.getByRole("tab", { name: "Getting there" }).click();
  await expect(page.getByTestId("getting-there")).toBeVisible();
  await expect(page.getByTestId("live-buses")).toHaveCount(0);
});
