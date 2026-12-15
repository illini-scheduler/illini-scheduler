"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AccountNotice from "./AccountNotice";
import Icon from "./ui/Icon";
import useSession from "./useSession";
import { PROVIDERS, safeReturn, signInProviders, signInUrl, takeSignIn, type Provider } from "@/lib/reviews";
import { noticeHidden } from "@/lib/saved";
import { saveSession, signOut } from "@/lib/session";

const BTN = "inline-flex min-h-11 items-center gap-2 rounded bg-action px-4 font-semibold text-white hover:bg-action-dark";

/**
 * The sign-in page (#390, D108): a button per provider that's turned on. Two ways in:
 * - `?next=` a full address on this site (Post review, Report, Your data when more than one provider is on): the
 *   provider sends the student straight back there, and that page takes the sign-in as before.
 * - `?back=` a path (the header's Sign in): the provider sends them back here, this page keeps the sign-in for the tab
 *   and returns to that path. With neither, it goes to the home page (#532).
 * Signed in already, it says so, with Your data and Sign out.
 */
export default function SignIn() {
  const router = useRouter();
  const session = useSession();
  const [providers, setProviders] = useState<Provider[] | null | undefined>(undefined);
  const [msg, setMsg] = useState<string | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [back, setBack] = useState<string | null>(null);
  // the notice about what an account keeps comes first, until it's hidden for good (D154.2); unknown until the page
  // runs, so neither shows (or takes a click) before then
  const [agreed, setAgreed] = useState<boolean | undefined>(undefined);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const n = safeReturn(q.get("next"), window.location.origin);
    const b = safeReturn(q.get("back"), window.location.origin);
    setNext(n && !n.startsWith("/") ? n : null);
    setBack(b && b.startsWith("/") ? b : null);
    setAgreed(noticeHidden());
    // back from the provider: keep it for the tab and go back where the student was, or home when they opened this
    // page itself; replace, so Back doesn't land on the sign-in page again (#532)
    const got = takeSignIn(window.location, window.history);
    if (got && "error" in got) setMsg(`Signing in didn't work: ${got.error}.`);
    if (got && "token" in got && saveSession(got.token)) router.replace(b?.startsWith("/") ? b : "/");
    signInProviders().then(setProviders);
  }, [router]);

  // where the provider sends the student back to: the page that asked, or this page with the path to return to
  const target = () => next ?? `${window.location.origin}${window.location.pathname}${back ? `?${new URLSearchParams({ back })}` : ""}`;

  if (session)
    return (
      <div className="space-y-3" data-testid="signed-in">
        <p>
          Signed in as <strong>{session.email}</strong>. Your plans, My courses and settings are saved to your account while you&apos;re
          signed in. The sign-in ends when you sign out, or after two hours at most; sign in again to pick up where you left off.
        </p>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {back && (
            <Link href={back} className="font-semibold text-action underline">
              Back to where you were
            </Link>
          )}
          <Link href="/your-data/" className="font-semibold text-action underline">
            Your data
          </Link>
          <button type="button" className="rounded border border-action px-3 py-1.5 font-semibold text-action hover:bg-action-tint" onClick={() => void signOut()}>
            Sign out
          </button>
        </p>
      </div>
    );

  if (agreed === undefined) return <p className="text-sm text-muted">Checking which sign-ins are on...</p>;
  if (!agreed) return <AccountNotice onAgree={() => setAgreed(true)} cancelHref={back ?? ((next && safeReturn(new URL(next).pathname, window.location.origin)) || "/")} />;

  return (
    <div className="mx-auto max-w-sm space-y-4 rounded border border-line bg-panel p-5" data-testid="sign-in">
      <h2 className="font-display text-lg font-bold text-heading">Sign in with your Illinois account</h2>
      {msg && <p role="alert">{msg}</p>}
      {providers === null && <p role="alert">The sign-in server couldn&apos;t be reached. Try again in a minute.</p>}
      <ul className="flex flex-col gap-2" aria-label="Sign in with">
        {PROVIDERS.map((p) => {
          // a provider that isn't turned on in Supabase yet shows as coming soon, so students know it's planned
          const on = !!providers?.includes(p.id);
          const soon = providers !== undefined && providers !== null && !on;
          return (
            <li key={p.id}>
              <button
                type="button"
                disabled={!on}
                className={`${BTN} w-full justify-center whitespace-nowrap text-sm sm:text-base disabled:cursor-not-allowed disabled:bg-white disabled:text-muted disabled:ring-1 disabled:ring-line`}
                onClick={() => window.location.assign(signInUrl(target(), undefined, p.id))}
              >
                <Icon name="user" />
                Sign in with {p.label}
                {soon && (
                  <>
                    {" "}
                    <span className="rounded-full border border-line px-2 text-xs font-semibold whitespace-nowrap">Coming soon</span>
                  </>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {providers === undefined && <p className="text-sm text-muted">Checking which sign-ins are on...</p>}
      <p className="text-sm text-muted">Use your @illinois.edu address. Other addresses can&apos;t post or report, and their sign-in is deleted at once.</p>
    </div>
  );
}
