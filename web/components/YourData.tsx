"use client";
import { useEffect, useId, useState } from "react";
import ClearData from "./ClearData";
import CopyButton from "./CopyButton";
import Icon from "./ui/Icon";
import useSession from "./useSession";
import { deletionMailto } from "@/lib/contact";
import { fmtDate, termLabel } from "@/lib/format";
import { RETIRED, STORED, storageFor, type Stored } from "@/lib/privacy";
import { beginSignIn, forgetPublicReviews, takeSignIn } from "@/lib/reviews";
import { bringBackOverflow, deleteSaved, forgetOverflow, localOnlyAtSync, readOverflow } from "@/lib/account";
import { decodeCart } from "@/lib/cart";
import type { Plan } from "@/lib/plans";
import { MAX_SAVED_BYTES } from "@/lib/saved";
import {
  deleteAllMine,
  deleteMyReview,
  loadMyData,
  loadPublicRows,
  PERSONAL_COLUMN,
  saveSession,
  SESSION_KEY,
  signOut,
  type MyData,
  type Row,
} from "@/lib/session";

const H2 = "font-display text-xl font-bold text-heading";
const BTN = "rounded border border-action bg-white px-3 py-1.5 font-semibold text-action hover:bg-action-tint disabled:opacity-60";
const DANGER = "rounded bg-action px-3 py-1.5 font-semibold text-white hover:bg-action-dark";

/**
 * Each review's own keyed hash (`reviewer`), for a deletion request by email (#380, #531). Only a signed-in student sees
 * it, so it proves the request is theirs; the public id doesn't, since course_reviews shows it to everyone.
 */
const reviewKeys = (data: MyData) => data.reviews.map((r) => String(r.reviewer));
/** A stored value as it is in the database: text as is, null as null, lists and objects as JSON. */
const shown = (v: unknown) => (v === null || v === undefined ? "null" : typeof v === "string" ? v : JSON.stringify(v));

/** One row, every column in the table's order, as stored. */
function RowTable({ row, columns, testid }: { row: Row; columns: string[]; testid?: string }) {
  const cols = columns.length ? columns : Object.keys(row);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm" data-testid={testid}>
        <tbody>
          {cols.map((c) => (
            <tr key={c} className="border-b border-line align-top">
              <th scope="row" className="w-40 py-1 pr-3 font-mono text-xs font-normal text-muted">
                {c}
              </th>
              <td className="py-1 font-mono text-xs break-all">{shown(row[c])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Past 5 rows a list scrolls inside a box of 20rem with its header fixed, so the rest of the page stays close (#533). */
// relative, so the Show buttons' screen-reader text is clipped with the rest and can't widen the page
const boxFor = (n: number) => `relative overflow-x-auto${n > 5 ? " max-h-80 overflow-y-auto" : ""}`;
const TH = "sticky top-0 bg-white px-2 py-1 text-left font-semibold";

/** Many rows of one table, one per line with every column in the table's order, as stored (reports, deletion notes). */
function RowsTable({ rows, columns, testid }: { rows: Row[]; columns: string[]; testid: string }) {
  if (!rows.length) return null;
  const cols = columns.length ? columns : Object.keys(rows[0]);
  return (
    <div className={boxFor(rows.length)} data-testid={testid}>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line">
            {cols.map((c) => (
              <th key={c} scope="col" className={`${TH} font-mono text-xs font-normal text-muted`}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={String(r.id ?? i)} className="border-b border-line align-top">
              {cols.map((c) => (
                <td key={c} className="px-2 py-1 font-mono text-xs break-all">
                  {shown(r[c])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Two presses, so one stray click can't delete: the first asks, the second does it. */
function TwoStep({ label, confirm, onConfirm }: { label: string; confirm: string; onConfirm: () => Promise<void> }) {
  const [step, setStep] = useState<"idle" | "ask" | "busy">("idle");
  if (step === "idle")
    return (
      <button type="button" className={BTN} onClick={() => setStep("ask")}>
        {label}
      </button>
    );
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="font-semibold">{confirm}</span>
      <button
        type="button"
        className={DANGER}
        disabled={step === "busy"}
        onClick={async () => {
          setStep("busy");
          await onConfirm();
          setStep("idle");
        }}
      >
        Yes, delete
      </button>
      <button type="button" className="font-semibold text-action underline" onClick={() => setStep("idle")}>
        Keep it
      </button>
    </span>
  );
}

/** Delete everything on the server (#154): type "delete" first, then it's gone and you're signed out everywhere. */
function DeleteAll({ onConfirm }: { onConfirm: () => Promise<void> }) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-2 rounded border border-down/40 p-4" data-testid="delete-all">
      <h3 className="font-semibold text-heading">Delete everything and sign out</h3>
      <p className="text-sm">
        Deletes your saved plans and settings, your reviews and your reports from the server, and your sign-in, which signs you out on every device.
        What&apos;s in this browser stays: delete it below if you want.
      </p>
      <label htmlFor={id} className="block text-sm font-semibold">
        Type <code className="font-mono">delete</code> to confirm
      </label>
      <p className="flex flex-wrap items-center gap-2">
        <input id={id} value={typed} onChange={(e) => setTyped(e.target.value)} className="rounded border border-line px-2 py-1" autoComplete="off" data-testid="delete-all-input" />
        <button
          type="button"
          className={`${DANGER} disabled:opacity-60`}
          disabled={typed.trim().toLowerCase() !== "delete" || busy}
          onClick={async () => {
            setBusy(true);
            await onConfirm();
            setBusy(false);
          }}
          data-testid="delete-all-button"
        >
          Delete everything
        </button>
      </p>
    </div>
  );
}

/**
 * This browser's plans that didn't fit when it was merged with the account (more than 10 together, lib/account.ts
 * OVERFLOW_KEY): kept here instead of lost, each with Bring back (when there's room) and Delete.
 */
function Overflow() {
  const [plans, setPlans] = useState<Plan[]>(() => readOverflow(window.localStorage));
  const [note, setNote] = useState<string | null>(null);
  if (!plans.length) return null;
  const courses = (p: Plan) => decodeCart(p.cart).map((c) => `${c.s} ${c.n}`).join(", ") || "no courses";
  return (
    <div className="space-y-2 text-sm" data-testid="overflow-plans">
      <p role="note">
        These plans from this browser didn&apos;t fit when it was merged with your account, which keeps 10 plans at most. They&apos;re kept here,
        not in your account. Bring one back once you have room.
      </p>
      <ul>
        {plans.map((p, i) => (
          <li key={`${p.id}-${i}`} className="flex flex-wrap items-center gap-2 border-b border-line py-1">
            <span>
              <strong>{p.name}</strong>: {courses(p)}
            </span>
            <button
              type="button"
              className={BTN}
              onClick={() => {
                if (!bringBackOverflow(window.localStorage, i)) return setNote("You already have 10 plans. Delete one in the schedule builder first.");
                setNote(`Brought back ${p.name}.`);
                setPlans(readOverflow(window.localStorage));
              }}
            >
              Bring back
            </button>
            <button
              type="button"
              className={DANGER}
              onClick={() => {
                forgetOverflow(window.localStorage, i);
                setPlans(readOverflow(window.localStorage));
              }}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
      {note && <p role="status">{note}</p>}
    </div>
  );
}

/** Download what GET /v1/me answered, as one JSON file. */
function download(data: MyData) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "illini-scheduler-your-data.json";
  a.click();
  URL.revokeObjectURL(url);
}

function SignIn({ why }: { why: string }) {
  const [state, setState] = useState<"idle" | "off" | "failed">("idle");
  return (
    <div className="space-y-2">
      <p>{why}</p>
      <button
        type="button"
        className="inline-flex min-h-10 items-center gap-2 rounded bg-action px-4 font-semibold text-white hover:bg-action-dark"
        onClick={async () => {
          const r = await beginSignIn(`${window.location.origin}${window.location.pathname}`);
          if (r !== "left") setState(r);
        }}
      >
        <Icon name="user" />
        Sign in with your Illinois account
      </button>
      {state === "off" && <p role="status">Sign-in isn&apos;t turned on yet, so nothing has been posted under any account.</p>}
      {state === "failed" && <p role="alert">The sign-in server couldn&apos;t be reached. Try again in a minute.</p>}
    </div>
  );
}

/** The review database's rows for the signed-in student (GET /v1/me), beside what everyone sees of each review. */
function ServerData() {
  const id = useId();
  const session = useSession();
  const [data, setData] = useState<MyData | null>(null);
  const [publicRows, setPublicRows] = useState<Row[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  // the one review whose two tables are open
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    // back from signing in: keep it for this tab
    const back = takeSignIn(window.location, window.history);
    if (back && "token" in back) saveSession(back.token);
    if (back && "error" in back) setMsg(`Signing in didn't work: ${back.error}.`);
    setLoaded(true);
  }, []);

  const token = session?.token;
  const load = async (t: string) => {
    const r = await loadMyData(t);
    if (!r.ok) {
      setData(null);
      return setMsg(r.message);
    }
    setData(r.value);
    setPublicRows(await loadPublicRows(r.value.reviews.map((x) => String(x.public_id))));
  };
  useEffect(() => {
    if (token) void load(token);
    else setData(null);
  }, [token]);

  if (!loaded) return null;
  if (!session)
    return (
      <>
        {msg && <p role="alert">{msg}</p>}
        <SignIn why="Your saved plans and settings, reviews and reports are stored under keyed hashes of your Illinois address, not the address itself, so the only way to find yours is to sign in with the same account. Nothing is posted when you sign in here." />
      </>
    );

  const del = async (run: () => ReturnType<typeof deleteAllMine>, what: string) => {
    const r = await run();
    if (r.ok) forgetPublicReviews(); // so the course page opened next doesn't show the review that was just deleted
    setMsg(r.ok ? `Deleted ${what}.` : `Couldn't delete it: ${r.message}`);
    if (session) await load(session.token);
  };
  const personal = data
    ? [...data.columns.reviews, ...data.columns.review_reports, ...data.columns.review_deletions, ...(data.columns.saved_data ?? [])].filter((c) => PERSONAL_COLUMN.test(c))
    : [];
  const localOnly = localOnlyAtSync(window.sessionStorage);

  return (
    <div className="space-y-5">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span>
          Signed in as <strong>{session.email}</strong>. Signing in keeps your address in Supabase&apos;s sign-in list, not with your rows, until you
          sign out, or for two hours at most. While you&apos;re signed in, your plans and settings are saved to your account.
        </span>
        <button type="button" className={BTN} onClick={() => void signOut()}>
          Sign out
        </button>
      </p>
      {msg && (
        <p className="rounded border border-line bg-panel p-3" role="status" data-testid="your-data-msg">
          {msg}
        </p>
      )}
      {data && (
        <>
          <div className="rounded border border-line p-4" data-testid="review-ids">
            <h3 className="font-semibold text-heading">How your rows are found</h3>
            <p className="mt-1 text-sm">
              Each review, report and note below has its own keyed hashes of your address (HMAC-SHA256, with a key only the review server has), so no
              two of them share a value and none can be turned back into the address. Signing in with the same account is the only way to find them.
            </p>
            {data.reviews.length > 0 && (
              <>
                <p className="mt-2 flex flex-wrap items-center gap-2">
                  Your review keys:
                  <code className="rounded bg-panel px-1 font-mono text-xs break-all">{reviewKeys(data).join(" ")}</code>
                  <CopyButton text={reviewKeys(data).join(" ")} label="keys" />
                </p>
                <p className="mt-2 flex gap-2 rounded border border-down/40 bg-down/10 p-3 text-sm" role="note" data-testid="review-keys-warning">
                  <Icon name="alert" className="mt-0.5 shrink-0" />
                  <span>
                    <strong>Don&apos;t show these to anyone else.</strong> Anyone with a review&apos;s key can ask for it to be deleted.
                  </span>
                </p>
              </>
            )}
            <p className="mt-2 text-sm" data-testid="delete-for-you">
              Can&apos;t sign in any more, or would rather not? Email{" "}
              <a className="font-semibold text-action underline" href={deletionMailto(reviewKeys(data))}>
                the project address
              </a>{" "}
              with your review keys and a maintainer deletes those reviews within 2 days. Keep a copy of the keys now: without them, name the course, the
              term and what each review said. Requests are never posted in public.
            </p>
          </div>

          <section className="space-y-2 rounded border border-line p-4" data-testid="saved-data">
            <h3 className="font-semibold text-heading">Saved to your account</h3>
            {data.saved ? (
              <>
                <p className="text-sm">
                  Last saved {new Date(data.saved.updated_at).toLocaleString()}, under your account ID{" "}
                  <code className="font-mono text-xs break-all">{data.saved.account}</code>: a keyed hash made differently from your reviews&apos; hashes, so the
                  two can&apos;t be matched. It&apos;s stored compressed and takes{" "}
                  <strong data-testid="saved-bytes">
                    {((data.saved.bytes ?? 0) / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} KB of {MAX_SAVED_BYTES / 1000} KB
                  </strong>
                  . Unpacked, as your browser keeps it:
                </p>
                <ul className="text-sm">
                  {Object.entries(data.saved.data).map(([k, v]) => (
                    <li key={k} className="border-b border-line py-1">
                      <details>
                        <summary className="cursor-pointer">
                          <code className="font-mono text-xs">{k}</code> ({v.length.toLocaleString()} characters)
                        </summary>
                        <pre className="mt-1 max-h-48 overflow-auto rounded bg-panel p-2 text-xs">{v}</pre>
                      </details>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-sm">Nothing is saved to your account yet.</p>
            )}
            {localOnly > 0 && (
              <p className="text-sm" role="note" data-testid="local-only">
                Your account is full, so {localOnly} plan{localOnly === 1 ? " is" : "s are"} kept in this browser only. Delete or shrink a plan to make
                room; your current plan, My courses and settings always fit.
              </p>
            )}
            <Overflow />
            <p className="flex flex-wrap items-center gap-2">
              <button type="button" className={BTN} onClick={() => download(data)} data-testid="download-data">
                Download everything (JSON)
              </button>
              {data.saved && (
                <TwoStep
                  label="Delete saved data and sign out"
                  confirm="Your account's copy goes; this browser keeps its own."
                  onConfirm={async () => {
                    const r = await deleteSaved(session.token);
                    if (!r.ok) return setMsg(`Couldn't delete it: ${r.message}`);
                    await signOut();
                    setMsg("Deleted your saved plans and settings, and signed you out. This browser keeps its own copy.");
                  }}
                />
              )}
            </p>
          </section>

          <div className="rounded border border-line p-4" data-testid="columns-check">
            <h3 className="font-semibold text-heading">Every column the database has</h3>
            {(
              [
                ["private.reviews", data.columns.reviews],
                ["private.review_reports", data.columns.review_reports],
                ["private.review_deletions", data.columns.review_deletions],
                ["private.saved_data", data.columns.saved_data ?? []],
              ] as const
            ).map(([t, cols]) => (
              <p key={t} className="mt-1 text-sm">
                <code className="font-mono text-xs">{t}</code>: {cols.join(", ")}
              </p>
            ))}
            <p className="mt-2 text-sm font-semibold" data-testid="personal-columns">
              {personal.length ? `These could hold who you are: ${personal.join(", ")}.` : "None of these is a name, an email address, a NetID or an IP address."}
            </p>
          </div>

          <section aria-labelledby={`${id}-reviews`} className="space-y-2">
            <h3 id={`${id}-reviews`} className="font-semibold text-heading">
              Your reviews ({data.reviews.length})
            </h3>
            {!data.reviews.length && <p>No reviews are stored for you.</p>}
            {data.reviews.length > 0 && (
              <div className={boxFor(data.reviews.length)} data-testid="my-reviews-table">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line">
                      {["Course", "Term", "Professor", "Quality", "Posted", "Status", ""].map((h, i) => (
                        <th key={i} scope="col" className={TH}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  {data.reviews.map((r) => {
                    const key = String(r.public_id);
                    const pub = publicRows?.find((p) => p.id === r.public_id) ?? null;
                    const hiddenCols = pub ? data.columns.reviews.filter((c) => !(c in pub) && c !== "public_id") : [];
                    const course = `${String(r.subject)} ${String(r.number)}`;
                    return (
                      <tbody key={key} data-testid="my-review" className="border-b border-line">
                        <tr className="align-top">
                          <th scope="row" className="px-2 py-1 text-left font-semibold whitespace-nowrap">
                            {course}
                          </th>
                          <td className="px-2 py-1 whitespace-nowrap">{termLabel(String(r.term))}</td>
                          <td className="px-2 py-1 font-mono text-xs break-all">{r.ta ? "TA" : shown(r.professor)}</td>
                          <td className="px-2 py-1">{shown(r.quality)}</td>
                          <td className="px-2 py-1 whitespace-nowrap">{r.created_at ? new Date(String(r.created_at)).toLocaleDateString() : ""}</td>
                          <td className="px-2 py-1">{shown(r.status)}</td>
                          <td className="px-2 py-1">
                            <span className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                className="font-semibold text-action underline"
                                aria-expanded={open === key}
                                onClick={() => setOpen(open === key ? null : key)}
                              >
                                {open === key ? "Hide" : "Show"}
                                <span className="sr-only"> your review of {course} as stored</span>
                              </button>
                              <TwoStep
                                label="Delete this review"
                                confirm="It's gone for good."
                                onConfirm={() => del(() => deleteMyReview(session.token, key), `your review of ${course}`)}
                              />
                            </span>
                          </td>
                        </tr>
                        {open === key && (
                          <tr>
                            <td colSpan={7} className="px-2 pb-3">
                              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-1">
                                <div>
                                  <p className="text-sm font-semibold">What the database holds</p>
                                  <RowTable row={r} columns={data.columns.reviews} testid="stored-row" />
                                </div>
                                <div>
                                  <p className="text-sm font-semibold">What everyone sees (course_reviews)</p>
                                  {publicRows === null ? (
                                    <p className="text-sm">The public view couldn&apos;t be reached.</p>
                                  ) : pub ? (
                                    <>
                                      <RowTable row={pub} columns={Object.keys(pub)} testid="public-row" />
                                      <p className="mt-2 text-sm" data-testid="not-public">
                                        Not shown to anyone: {hiddenCols.join(", ")}.
                                      </p>
                                    </>
                                  ) : (
                                    <p className="text-sm">Nobody sees it: its status is {shown(r.status)}.</p>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    );
                  })}
                </table>
              </div>
            )}
          </section>

          <section aria-labelledby={`${id}-reports`} className="space-y-2">
            <h3 id={`${id}-reports`} className="font-semibold text-heading">
              Reviews you reported ({data.reports.length})
            </h3>
            <RowsTable rows={data.reports} columns={data.columns.review_reports} testid="my-reports" />
          </section>

          <section aria-labelledby={`${id}-deleted`} className="space-y-2">
            <h3 id={`${id}-deleted`} className="font-semibold text-heading">
              Notes of reviews you deleted ({data.deletions.length})
            </h3>
            <p className="text-sm">
              A deleted review leaves its course, term and whether reports had hidden it, never what it said, so deleting can&apos;t get around the 10
              reviews a day or bring back a hidden review. Notes go after a day, except for hidden reviews.
            </p>
            <RowsTable rows={data.deletions} columns={data.columns.review_deletions} testid="my-deletions" />
          </section>

          {(data.reviews.length > 0 || data.reports.length > 0 || !!data.saved) && (
            <DeleteAll
              onConfirm={async () => {
                const r = await deleteAllMine(session.token);
                if (!r.ok) return setMsg(`Couldn't delete it: ${r.message}`);
                forgetPublicReviews();
                await signOut();
                setMsg("Deleted everything the server had under your account and signed you out on every device. What's in this browser stays.");
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

/** One thing this site saved in the browser, as a table row: what it is, its key, its size, Show and Delete (#533). */
function BrowserItem({ s, value, onDelete }: { s: Stored; value: string | null; onDelete: () => void }) {
  const [show, setShow] = useState(false);
  let pretty = value;
  try {
    if (value) pretty = JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    /* not JSON: show as is */
  }
  return (
    <tbody className="border-b border-line" data-testid="browser-item" data-key={s.key}>
      <tr className="align-top">
        <th scope="row" className="px-2 py-1 text-left font-normal">
          <span className="font-semibold">{s.what}</span>
          <span className="block text-xs text-muted">
            {s.where}
            {s.tab && " (this tab only)"}
          </span>
        </th>
        <td className="px-2 py-1 font-mono text-xs break-all">{s.key}</td>
        <td className="px-2 py-1 whitespace-nowrap">{value !== null ? `${value.length.toLocaleString()} characters` : "Nothing saved"}</td>
        <td className="px-2 py-1">
          {value !== null && (
            <span className="flex flex-wrap items-center gap-2">
              <button type="button" className="font-semibold text-action underline" aria-expanded={show} onClick={() => setShow(!show)}>
                {show ? "Hide what's saved" : "Show what's saved"}
              </button>
              <button type="button" className={BTN} onClick={onDelete}>
                Delete
              </button>
            </span>
          )}
        </td>
      </tr>
      {show && value !== null && (
        <tr>
          <td colSpan={4} className="px-2 pb-3">
            <pre className="max-h-64 overflow-auto rounded bg-panel p-2 text-xs">{pretty}</pre>
          </td>
        </tr>
      )}
    </tbody>
  );
}

function BrowserData() {
  const [values, setValues] = useState<Record<string, string | null> | null>(null);
  const read = () => setValues(Object.fromEntries(STORED.map((s) => [s.key, storageFor(s)?.getItem(s.key) ?? null])));
  useEffect(read, []);
  if (!values) return null;
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm" data-testid="browser-table">
          <thead>
            <tr className="border-b border-line">
              {["What", "Key", "Size", ""].map((h, i) => (
                <th key={i} scope="col" className={TH}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          {STORED.map((s) => (
            <BrowserItem
              key={s.key}
              s={s}
              value={values[s.key]}
              onDelete={() => {
                if (s.key === SESSION_KEY) void signOut();
                else storageFor(s)?.removeItem(s.key);
                read();
              }}
            />
          ))}
        </table>
      </div>
      <p className="mt-3 text-sm text-muted" data-testid="retired-keys">
        No longer saved, and deleted from this browser when you open the site: {RETIRED.map((s) => s.what.toLowerCase()).join("; ")}. They went with Just
        opened on {fmtDate(RETIRED[0].removed)}.
      </p>
      <div className="mt-4">
        <ClearData />
      </div>
    </>
  );
}

export default function YourData() {
  // side by side at 1280px, where both fit; stacked below (#533)
  return (
    <div className="grid gap-8 xl:grid-cols-2 xl:items-start">
      <section aria-labelledby="server-h" className="min-w-0 space-y-3" data-testid="server-data">
        <h2 id="server-h" className={H2}>
          On the server
        </h2>
        <ServerData />
      </section>
      <section aria-labelledby="browser-h" className="min-w-0 space-y-3" data-testid="browser-data">
        <h2 id="browser-h" className={H2}>
          In this browser
        </h2>
        <p>Saved on this device. Signed out, the site has no copy; signed in, your plans and settings are also saved to your account (above).</p>
        <BrowserData />
      </section>
    </div>
  );
}

