import type { Metadata } from "next";
import Link from "next/link";
import FrameGuard from "@/components/FrameGuard";
import SignIn from "@/components/SignIn";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in with your Illinois account to post or report course reviews and see your data. No account to make, and no name shown.",
};

const LINK = "text-action underline hover:text-action-dark";

/** The sign-in page (#390): what signing in is for and what's kept, then a button per provider that's on, both
 * centred on the page (D125.3). */
export default function SignInPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6 py-4 text-center">
      <header>
        <h1 className="font-display text-2xl font-bold text-heading">Sign in</h1>
        <p className="mt-2">
          You don&apos;t need to sign in to plan courses: everything else on Illini Scheduler stays in your browser. Signing in with your Illinois
          account lets you post and report{" "}
          <Link className={LINK} href="/reviews/">
            course reviews
          </Link>{" "}
          and see{" "}
          <Link className={LINK} href="/your-data/">
            your data
          </Link>
          . It shows you&apos;re a student; your reviews never show your name or address, and only a keyed hash of the address is kept with
          them (
          <Link className={LINK} href="/privacy/">
            privacy page
          </Link>
          ).
        </p>
      </header>
      <div className="mx-auto w-full max-w-sm text-left">
        <FrameGuard>
          <SignIn />
        </FrameGuard>
      </div>
    </div>
  );
}
