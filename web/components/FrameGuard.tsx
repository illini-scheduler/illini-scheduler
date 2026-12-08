"use client";

import { useEffect, useState, type ReactNode } from "react";

/**
 * Shows its page only when it isn't inside another site's frame (#466, D150.2). GitHub Pages can't send
 * `frame-ancestors` and a meta tag can't set it, so the sign-in, Your data and contributors pages check for themselves:
 * a framed copy could be dressed up to trick a student into signing in or deleting their data.
 */
export default function FrameGuard({ children }: { children: ReactNode }) {
  const [framed, setFramed] = useState(false);
  useEffect(() => {
    let inFrame = true;
    try {
      inFrame = window.top !== window.self;
    } catch {
      // a cross-origin top can throw on access: that's a frame too
    }
    setFramed(inFrame);
  }, []);
  if (!framed) return <>{children}</>;
  return (
    <p data-testid="framed" className="max-w-prose">
      This page can&apos;t open inside another site.{" "}
      <a className="text-action underline hover:text-action-dark" href={typeof window === "undefined" ? "/" : window.location.href} target="_top" rel="noopener">
        Open it in its own tab
      </a>
      .
    </p>
  );
}
