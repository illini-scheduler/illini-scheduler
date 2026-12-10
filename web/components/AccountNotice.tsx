"use client";
import Link from "next/link";
import { useId, useState } from "react";
import { hideNotice, KEPT_IN_WORDS } from "@/lib/saved";

const LINK = "text-action underline hover:text-action-dark";

/**
 * What an account keeps, where, and what's never done with it, shown before every sign-in until the student ticks
 * "Don't show this again" (#151, DECISIONS D154.2). Signing in is agreeing to it: Cancel leaves without signing in.
 */
export default function AccountNotice({ onAgree, cancelHref }: { onAgree: () => void; cancelHref: string }) {
  const [hide, setHide] = useState(false);
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="space-y-3 rounded border border-line bg-panel p-5 text-left" data-testid="account-notice">
      <h2 id={titleId} className="font-display text-lg font-bold text-heading">
        Before you sign in
      </h2>
      <p>Signing in saves these to your account, so they come back on any device where you sign in:</p>
      <ul className="list-disc space-y-1 pl-5">
        {KEPT_IN_WORDS.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
      <p>
        <strong>Where it&apos;s kept:</strong> a private database that only Illini Scheduler&apos;s server reads. It isn&apos;t public, and
        other students and contributors can&apos;t see it. It&apos;s filed under a coded ID made from your address, never your name or
        address.
      </p>
      <p>
        <strong>What we never do:</strong> sell it, share it, show it to anyone, or use it for ads or AI. Where you live and your review
        drafts never leave this browser.
      </p>
      <p>
        You can download or delete it any time on{" "}
        <Link className={LINK} href="/your-data/">
          Your data
        </Link>
        . Signed out, the site works as before and keeps everything in this browser only (
        <Link className={LINK} href="/privacy/">
          privacy page
        </Link>
        ).
      </p>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} data-testid="notice-hide" />
        Don&apos;t show this again
      </label>
      <p className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="inline-flex min-h-11 items-center rounded bg-action px-4 font-semibold text-white hover:bg-action-dark"
          onClick={() => {
            if (hide) hideNotice();
            onAgree();
          }}
          data-testid="notice-agree"
        >
          I agree
        </button>
        <Link href={cancelHref} className="font-semibold text-action underline">
          Cancel
        </Link>
      </p>
    </section>
  );
}
