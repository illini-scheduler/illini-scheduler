import type { Metadata } from "next";
import Link from "next/link";
import FrameGuard from "@/components/FrameGuard";
import SignIn from "@/components/SignIn";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in with your Illinois account to keep your plans and courses on every device, post or report course reviews, and see your data. No account to make, and no name shown.",
};

const LINK = "text-action underline hover:text-action-dark";

/** The sign-in page (#390): what signing in is for and what's kept, then the notice about what an account keeps
 * (D154.2) and a button per provider that's on, all centred on the page (D125.3). */
export default function SignInPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6 py-4 text-center">
      <header>
        <h1 className="font-display text-2xl font-bold text-heading">Sign in</h1>
        <p className="mt-2">
          You don&apos;t need to sign in to plan courses: signed out, everything stays in your browser. Signing in with your Illinois account saves
          your plans, My courses and settings to your account so they come back on your other devices, and lets you post and report{" "}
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
      <div className="mx-auto w-full max-w-xl text-left">
        <FrameGuard>
          <SignIn />
        </FrameGuard>
      </div>
    </div>
  );
}
