import fs from "node:fs";
import path from "node:path";
import { test } from "@playwright/test";
import { dataNotice } from "../../lib/status";

/**
 * Skips a test that needs what only the Course Explorer API gives (section notes, so restrictions, and every
 * professor) when this build's meta.json says a term came from the backup copy (DECISIONS D124.3). A late nightly
 * used to stop every deploy at these tests; now the deploy goes out, the site shows its data notice, and the status
 * check posts an incident. With the API's data the tests run as before.
 */
export function needsFullData() {
  const p = path.join(process.cwd(), "public", "data", "meta.json");
  const notice = fs.existsSync(p) ? dataNotice(JSON.parse(fs.readFileSync(p, "utf8"))) : null;
  test.skip(notice !== null, `needs the Course Explorer API's data: ${notice}`);
}
