"use client";
// "Ask your AI" (#103): shows exactly the text that will be copied, so the student can paste it into any AI app.
// Nothing is sent anywhere by the site.

import Link from "next/link";
import { useId, useState } from "react";
import CopyButton from "./CopyButton";
import Icon from "./ui/Icon";

/** `drop`: the summary opens as a panel under the button, over the page, for a button in a row of others (the course
 * page puts it next to Add to schedule). */
export default function AskAi({ text, what, drop = false }: { text: string; what: string; drop?: boolean }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div data-testid="ask-ai" className={drop ? "relative" : undefined}>
      <button
        type="button"
        className="inline-flex items-center gap-1.5 rounded border border-line bg-white px-3 font-semibold leading-9 hover:border-action hover:text-action"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name={open ? "chevronUp" : "chevronDown"} />
        Ask your AI
      </button>
      {open && (
        <div
          id={id}
          className={`mt-2 max-w-3xl space-y-2 rounded border border-line p-3 ${drop ? "absolute right-0 z-30 w-[min(44rem,calc(100vw-2rem))] bg-white shadow-lg" : ""}`}
        >
          <p className="text-sm">
            Copy this summary of {what} and paste it into ChatGPT, Claude or any AI app. This is exactly what gets copied; the site doesn&rsquo;t send it
            anywhere.
          </p>
          <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded bg-panel p-2 text-sm" data-testid="ask-ai-text">
            {text}
          </pre>
          <div className="flex flex-wrap items-center gap-3">
            <CopyButton text={text} label="summary" className="!px-3 !leading-9" />
            <span className="text-sm text-muted">
              Want your AI to look things up itself?{" "}
              <Link href="/ai/" className="text-action underline">
                Connect it to Illini Scheduler
              </Link>
              .
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
