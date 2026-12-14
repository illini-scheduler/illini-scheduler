// The API's OpenAPI description, built from the same argument schemas the API checks requests against
// (mcp/src/schemas.ts), so the description can't drift from what the API accepts.
import { BUILD_ARGS, COURSE_OPTIONS, GENED_ARGS, jsonSchema, SEARCH_ARGS } from "../../mcp/src/schemas";
import { CHECK_NOTE } from "../../mcp/src/tools";
import { REPORT_REASONS } from "../../web/lib/reviews";

type Shape = Parameters<typeof jsonSchema>[0];

/** Each argument of `shape` as a query parameter; lists are comma-separated (repeating the parameter works too). */
function queryParams(shape: Shape, rename: Record<string, string> = {}) {
  return Object.entries(jsonSchema(shape).properties).map(([name, { description, ...schema }]) => ({
    name: rename[name] ?? name,
    in: "query",
    required: false,
    ...(description ? { description } : {}),
    schema,
    ...(schema.type === "array" ? { style: "form", explode: false } : {}),
  }));
}

const answer = (description: string) => ({
  description,
  content: { "application/json": { schema: { type: "object", description: "Every answer has `data`: when the data was built (`built_at`), the term where one applies, and a note to confirm in Course Explorer." } } },
});
const errors = { "400": { $ref: "#/components/responses/BadRequest" }, "429": { $ref: "#/components/responses/TooMany" }, "502": { $ref: "#/components/responses/DataDown" } };

export function openApi(version: string, origin: string) {
  return {
    openapi: "3.1.0",
    info: {
      title: "Illini Scheduler API",
      version,
      description:
        "Read-only answers over Illini Scheduler's public data for the University of Illinois Urbana-Champaign: course search, one course's sections and professors, the gen-ed finder, and the schedule builder. " +
        "The same answers as the site and its MCP server. No key is needed; each address gets 60 requests a minute. For bulk use, download the JSON files instead (https://github.com/illini-scheduler/illini-scheduler/blob/main/docs/API.md). " +
        CHECK_NOTE,
      license: { name: "Data credits and terms", url: "https://illini-scheduler.github.io/illini-scheduler/terms/" },
    },
    servers: [{ url: origin }],
    paths: {
      "/v1/terms": {
        get: {
          operationId: "termInfo",
          summary: "The current and next term, their dates, and how fresh the data is",
          responses: { "200": answer("Terms, instruction dates and breaks, when sections and seats were last read, and the GPA data's window"), ...errors },
        },
      },
      "/v1/courses": {
        get: {
          operationId: "searchCourses",
          summary: "Search courses by code, nickname, title words, subject, gen-ed, credit hours, GPA and when they're offered",
          parameters: queryParams(SEARCH_ARGS, { query: "q" }),
          responses: { "200": answer("Matching courses, and professors when the text names one"), ...errors },
        },
      },
      "/v1/courses/{subject}/{number}": {
        get: {
          operationId: "getCourse",
          summary: "One course: description, GPA, professors, and every section of a term with CRNs, times, rooms, seats and restrictions",
          parameters: [
            { name: "subject", in: "path", required: true, schema: { type: "string" }, example: "CS" },
            { name: "number", in: "path", required: true, schema: { type: "string" }, example: "124" },
            ...queryParams(COURSE_OPTIONS),
          ],
          responses: { "200": answer("The course; `renumbered` says when an old number led to it"), "404": { $ref: "#/components/responses/NotFound" }, ...errors },
        },
      },
      "/v1/geneds": {
        get: {
          operationId: "findGeneds",
          summary: "The gen-ed finder: next term's courses that count for every gen-ed asked for, ranked like the site",
          parameters: queryParams(GENED_ARGS),
          responses: { "200": answer("Ranked gen-ed courses"), ...errors },
        },
      },
      "/v1/seats/{term}/{subject}/{number}": {
        get: {
          operationId: "checkSeats",
          summary: "One course's seats, read from its Course Explorer page now; the same course is answered from a 2-minute cache",
          description:
            "Only for a course a student asked about: Illini Scheduler doesn't track seats, and Course Explorer's owners asked apps not to check many courses (#408). Each section's CRN, code and availability as Course Explorer prints it. 503 with Retry-After when Course Explorer is busy.",
          parameters: [
            { name: "term", in: "path", required: true, schema: { type: "string" }, example: "2027-sp" },
            { name: "subject", in: "path", required: true, schema: { type: "string" }, example: "MATH" },
            { name: "number", in: "path", required: true, schema: { type: "string" }, example: "220" },
          ],
          responses: {
            "200": answer("Each section's availability, when it was read and the course's Course Explorer link"),
            "404": { $ref: "#/components/responses/NotFound" },
            "503": { description: "Course Explorer is busy, or checking seats isn't set up on this server: try again in a minute" },
            ...errors,
          },
        },
      },
      "/v1/departures": {
        get: {
          operationId: "nextBuses",
          summary: "The next MTD buses at the stop at a place, from MTD's realtime feed, which is read at most every 15 seconds",
          description:
            "For the schedule builder's Getting there tab (#97): pass the lat and lon of a stop in MTD's timetable (transit.json `stops`); any other place is a 404. Only buses MTD is tracking are listed. The credit line has to be shown with the times.",
          parameters: [
            { name: "lat", in: "query", required: true, schema: { type: "number" }, example: 40.1097 },
            { name: "lon", in: "query", required: true, schema: { type: "number" }, example: -88.2272 },
          ],
          responses: {
            "200": answer("The stop, when it was read, up to 6 departures in the next hour, and MTD's credit line"),
            "404": { description: "That place isn't one of the timetable's stops, or MTD has no stop within 150 m of it" },
            "503": { description: "MTD's feed is busy, stale or didn't answer: try again in a minute" },
            ...errors,
          },
        },
      },
      "/v1/stops": {
        get: {
          operationId: "busStops",
          summary: "MTD's timetable stops near class buildings and places to live: the places GET /v1/departures answers for",
          description: "From MTD's published timetable (transit.json). `source` names MTD, links its terms, and gives the timetable's version and the days it covers. The credit line has to be shown with the stops.",
          responses: { "200": answer("Each stop's name, lat and lon, and the source"), ...errors },
        },
      },
      "/v1/buildings": {
        get: {
          operationId: "buildings",
          summary: "Where each building in the section data is, from OpenStreetMap",
          description: "From buildings.json: `building` is the name as a section's meetings have it. `source` names OpenStreetMap, links its licence and says when its data was current. The credit line has to be shown with the places.",
          responses: { "200": answer("Each building's name, short name, lat and lon, and the source"), ...errors },
        },
      },
      "/v1/schedules": {
        post: {
          operationId: "buildSchedules",
          summary: "The schedule builder: the best conflict-free schedules of up to 10 courses, with must-haves and priorities",
          requestBody: { required: true, content: { "application/json": { schema: jsonSchema(BUILD_ARGS) } } },
          responses: { "200": answer("The top schedules, each with its CRNs, sections, warnings and a link that opens it on the site"), ...errors },
        },
      },
      "/v1/reviews": {
        post: {
          operationId: "postReview",
          summary:
            "Post a course review, as the site's Reviews page does, with the access token of a Supabase sign-in with an @illinois.edu Google account (Authorization: Bearer). Reviews are read from Supabase's course_reviews view",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["subject", "number", "term", "hours", "major", "attendance", "difficulty", "again", "quality", "tags", "comment"],
                  properties: {
                    subject: { type: "string", pattern: "^[A-Z]{2,5}$" },
                    number: { type: "string", pattern: "^[0-9]{3}$" },
                    term: { type: "string", pattern: "^[0-9]{4}-(sp|su|fa|wi)$", description: "The term the student took it" },
                    professor: { type: ["string", "null"], description: "The professor's key in the course file, like challen|geoffrey; null when ta is true" },
                    ta: { type: "boolean", description: "Taken with a teaching assistant instead of a professor. Leave professor null. Optional, false when left out" },
                    hours: { type: "integer", minimum: 0, maximum: 40, description: "Hours a week on the class, lectures included" },
                    major: { type: "boolean" },
                    attendance: { enum: ["required", "optional"] },
                    difficulty: { type: "integer", minimum: 1, maximum: 5 },
                    again: { type: "boolean", description: "Would take it again" },
                    quality: { type: "integer", minimum: 1, maximum: 5, description: "How good the class was overall, 1 poor to 5 excellent" },
                    grade: {
                      enum: ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "D-", "F", "P", "W", null],
                      description: "The grade the student got (P pass or credit, W withdrew), or null. Never shown on the review, only in course_review_grades' totals",
                    },
                    course_tags: { type: "array", items: { type: "string" }, maxItems: 5, description: "About the course, from the Reviews page's list" },
                    final_format: {
                      enum: ["in_person", "online", "project", "presentation", "none", "other", null],
                      description: "How the final was given, or null when not answered",
                    },
                    final_other: { type: ["string", "null"], maxLength: 40, description: "The final as typed, only when final_format is other (#535); no contact details" },
                    midterms: { type: ["integer", "null"], minimum: 0, maximum: 4, description: "How many midterms, 4 meaning 4 or more (#535), or null" },
                    midterm_where: { enum: ["in_class", "evening", "cbtf", "online", "take_home", null], description: "Where the midterms were given, only when there were some (#535)" },
                    platforms: {
                      type: "array",
                      items: { type: "string", minLength: 1, maxLength: 40 },
                      maxItems: 3,
                      description: "The assignment platform: names from the Reviews page's list (Canvas, PrairieLearn, Gradescope, WebAssign, Blackboard) or a typed one, with no contact details",
                    },
                    textbook: { enum: ["required", "optional", "none", null], description: "Whether the textbook was needed, or null when not answered" },
                    syllabus: {
                      type: ["object", "null"],
                      description:
                        "What the syllabus said (#529), or null: `weights` ([{part, pct, drop?}], whole percents adding up to 100), `cutoffs` (fixed, curved), `a_cutoff` (50 to 100, fixed only), `attendance` (graded, required, not_required), `late` (none, penalty, grace), `late_n`, `extra_credit`, `group_work` and `link` (a public https address, never Canvas, Box, Google Drive or another sign-in page). Never syllabus text. Shown only once a contributor approves it or another student's weights match",
                    },
                    tags: { type: "array", items: { type: "string" }, maxItems: 5, description: "About the professor, from the Reviews page's list" },
                    comment: { type: "string", maxLength: 1000 },
                  },
                },
              },
            },
          },
          responses: {
            "201": { description: "Posted" },
            "400": { $ref: "#/components/responses/BadRequest" },
            "401": { description: "No sign-in, or it has expired" },
            "403": { description: "The sign-in isn't an @illinois.edu account" },
            "409": { description: "This student already posted a review of that course for that term" },
            "429": { $ref: "#/components/responses/TooMany" },
            "503": { description: "Reviews can't be saved right now" },
          },
        },
      },
      "/v1/reviews/{id}/report": {
        post: {
          operationId: "reportReview",
          summary: "Report a review (its id from course_reviews), with the same @illinois.edu sign-in as posting; reports from three students hide it until a maintainer looks",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
          requestBody: {
            required: true,
            content: { "application/json": { schema: { type: "object", required: ["reason"], properties: { reason: { enum: [...REPORT_REASONS] } } } } },
          },
          responses: {
            "200": { description: "Reported; `status` is hidden when this was the third report" },
            "400": { $ref: "#/components/responses/BadRequest" },
            "404": { description: "No such review, or it's already hidden" },
            "429": { $ref: "#/components/responses/TooMany" },
          },
        },
      },
      "/v1/reviews/waiting": {
        get: {
          operationId: "reviewsWaiting",
          summary: "How many reviews have a report nobody has checked yet: only the number (#476)",
          responses: { "200": { description: "`waiting`, a whole number" }, "503": { description: "Reviews aren't set up on this server" } },
        },
      },
      "/v1/me": {
        get: {
          operationId: "myData",
          summary:
            "Your data (#378): every row the database holds under your reviewer ID (the keyed hash of your address), as stored, and both tables' column names. Needs an @illinois.edu sign-in (Authorization: Bearer), which is kept until you sign out or for two hours",
          responses: {
            "200": { description: "`email`, `reviewer`, `reviews`, `reports`, `account`, `saved` (your account's saved data, or null), `columns`" },
            "401": { description: "No sign-in, or it expired" },
            "403": { description: "Not an @illinois.edu account" },
          },
        },
        delete: {
          operationId: "deleteMyData",
          summary: "Delete every review and report under your reviewer ID, and your account's saved data; answers `deleted`, the number of rows",
          responses: { "200": { description: "`{\"deleted\": n}`" }, "401": { description: "No sign-in, or it expired" } },
        },
      },
      "/v1/me/reviews/{id}": {
        delete: {
          operationId: "deleteMyReview",
          summary: "Delete one of your reviews by its id (`public_id`, the id course_reviews shows)",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
          responses: { "200": { description: "`{\"deleted\": 1}`" }, "404": { description: "You have no review with that id" } },
        },
      },
      "/v1/me/saved": {
        get: {
          operationId: "mySaved",
          summary:
            "Your account's saved plans, My courses, About you and best-pick weights (#153), as the site stores them in the browser, key by key, and when they last changed. Both null when nothing is saved. Needs an @illinois.edu sign-in (Authorization: Bearer)",
          responses: { "200": { description: "`data` (the values by key) and `updated_at`" }, "401": { description: "No sign-in, or it expired" }, "403": { description: "Not an @illinois.edu account" } },
        },
        put: {
          operationId: "saveMine",
          summary: "Replace your account's saved data with the body `{\"packed\": base64}` (the gzip of the values' JSON, as the site sends it) or `{\"data\": {key: value}}`: only the keys the site syncs, each a string, 50 KB compressed and 500 KB unpacked at most",
          responses: { "200": { description: "`updated_at`" }, "400": { description: "A key the site doesn't sync, a value that isn't a string, `packed` that isn't gzip or unpacks past 500 KB" }, "413": { description: "Over 50 KB compressed" }, "401": { description: "No sign-in, or it expired" } },
        },
        delete: {
          operationId: "deleteSaved",
          summary: "Delete your account's saved data; what's in your browser stays",
          responses: { "200": { description: "`{\"deleted\": 1}`, or 0 when nothing was saved" }, "401": { description: "No sign-in, or it expired" } },
        },
      },
      "/v1/me/signout": {
        post: {
          operationId: "signOut",
          summary: "Sign out: deletes the sign-in (Supabase Auth's user) at once. Answers signed_out even when it's already gone",
          responses: { "200": { description: "`{\"status\": \"signed_out\"}`" } },
        },
      },
      "/v1/team/access": {
        get: {
          operationId: "teamAccess",
          summary: "Whether the signed-in @illinois.edu student is a contributor, so the site knows to show the contributors' page link (Authorization: Bearer)",
          responses: {
            "200": { description: "`contributor`, true or false" },
            "401": { description: "No sign-in, or it expired" },
            "403": { description: "Not an @illinois.edu address" },
          },
        },
      },
      "/v1/team": {
        get: {
          operationId: "teamOverview",
          summary:
            "The contributors' page (D127): how many reviews show, on how many courses and how many wait, the health checks, and for a maintainer or owner the queue of reported reviews and the last 50 decisions (never who wrote or reported them). Needs a contributor's sign-in (Authorization: Bearer)",
          responses: {
            "200": { description: "`email`, `handle`, `role` (owner, maintainer or viewer), `version`, `reviews` (`approved`, `courses`, `waiting`, `queue`, `decisions`, `facts_waiting`, `facts`; a viewer's `queue`, `decisions` and `facts` are empty), `health` (`starts`, `old_sign_ins`)" },
            "401": { description: "No sign-in, or it expired" },
            "403": { description: "Not a contributor's address" },
          },
        },
      },
      "/v1/team/reviews/{id}/decision": {
        post: {
          operationId: "decideReview",
          summary:
            "A maintainer's or owner's decision on a reported review (#458): approve shows it again, hide hides it with the reason, delete deletes it. The moderator kept with it is the contributor's handle. 30 an hour per address",
          parameters: [{ name: "id", in: "path", required: true, description: "The review's id, as the queue gives it", schema: { type: "string", format: "uuid" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["decision", "reason"],
                  properties: { decision: { type: "string", enum: ["approve", "hide", "delete"] }, reason: { type: "string", minLength: 1, maxLength: 500 } },
                },
              },
            },
          },
          responses: {
            "200": { description: "`result`: approved, hidden or deleted" },
            "400": { description: "No decision, or a reason that's empty or over 500 characters" },
            "401": { description: "No sign-in, or it expired" },
            "403": { description: "Not a contributor's address, or a viewer's" },
            "404": { description: "No such review" },
            "429": { description: "More than 30 decisions in an hour from this address" },
          },
        },
      },
      "/v1/team/reviews/{id}/facts": {
        post: {
          operationId: "decideSyllabusFacts",
          summary:
            "A maintainer's or owner's decision on a review's syllabus facts (#529): approve shows them on the course page, reject keeps them hidden with the reason. The review itself stays. 30 decisions an hour per address, shared with decideReview",
          parameters: [{ name: "id", in: "path", required: true, description: "The review's id, as `reviews.facts` gives it", schema: { type: "string", format: "uuid" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["decision", "reason"],
                  properties: { decision: { type: "string", enum: ["approve", "reject"] }, reason: { type: "string", minLength: 1, maxLength: 500 } },
                },
              },
            },
          },
          responses: {
            "200": { description: "`result`: approved or rejected" },
            "400": { description: "No decision, or a reason that's empty or over 500 characters" },
            "401": { description: "No sign-in, or it expired" },
            "403": { description: "Not a contributor's address, or a viewer's" },
            "404": { description: "No such review, or it has no syllabus facts" },
            "429": { description: "More than 30 decisions in an hour from this address" },
          },
        },
      },
    },
    components: {
      schemas: {
        Error: {
          type: "object",
          required: ["error"],
          properties: { error: { type: "object", required: ["status", "message"], properties: { status: { type: "integer" }, message: { type: "string" } } } },
        },
      },
      responses: {
        BadRequest: { description: "A parameter is unknown, missing or out of range; the message names it", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
        NotFound: { description: "No such course in the data", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
        TooMany: { description: "More than 60 requests in a minute from this address", headers: { "Retry-After": { schema: { type: "integer" } } }, content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
        DataDown: { description: "The site's data couldn't be read; try again later", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
      },
    },
  };
}
