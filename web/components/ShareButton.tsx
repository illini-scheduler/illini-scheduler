"use client";
import { useEffect, useState } from "react";
import CopyButton from "./CopyButton";
import Icon from "./ui/Icon";

/**
 * Send this page to a friend (#582). On a phone it opens the phone's own share menu (Messages and the like); on a
 * computer, or a browser without one, it copies the link. The link is read when pressed, so it has what's on screen now.
 */
export default function ShareButton({ label = "Copy share link", className = "!px-3 !leading-9" }: { label?: string; className?: string }) {
  const [menu, setMenu] = useState(false);
  useEffect(() => setMenu(typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches), []);
  if (!menu) return <CopyButton text={() => window.location.href} label={label} className={className} />;
  return (
    <button
      type="button"
      className={`inline-flex items-center gap-1 rounded border border-line bg-white px-1.5 leading-7 font-semibold text-ink hover:border-action hover:text-action ${className}`}
      // closing the share menu without sending rejects; there's nothing to report
      onClick={() => void navigator.share({ title: document.title, url: window.location.href }).catch(() => {})}
    >
      Share
      <Icon name="share" className="text-muted" />
    </button>
  );
}
