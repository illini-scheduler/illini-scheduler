"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { courseHref } from "@/lib/format";
import { courseOptions, parseCode } from "@/lib/reviews";
import type { SearchCourse, SearchIndex } from "@/lib/types";

/** The course box: type a subject ("CS") for all its courses, a code ("CS 124") or words from a title, then pick one. */
export default function CoursePicker({
  id,
  index,
  value,
  onChange,
  label = "Course",
  closeOnExact = false,
}: {
  id: string;
  index: SearchIndex | null;
  value: string;
  onChange: (code: string) => void;
  label?: string;
  /** Close the list as soon as the box holds a whole course code, so Enter submits the form around it (the degree
   * checklist's Add, #393). Otherwise it closes only when that course is the one option left. */
  closeOnExact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const options = useMemo(() => (index ? courseOptions(index, value) : []), [index, value]);
  const code = parseCode(value);
  const exact = code && index ? index.courses.find((c) => c.s === code[0] && c.n === code[1]) : null;
  // the list closes once the box holds exactly the one course it offers
  const shown = open && options.length > 0 && !(exact && (closeOnExact || options.length === 1));
  const pick = (c: SearchCourse) => {
    onChange(`${c.s} ${c.n}`);
    setOpen(false);
  };
  useEffect(() => {
    list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <div className="relative">
      <label htmlFor={`${id}-code`} className="block text-sm font-semibold">
        {label}
      </label>
      <input
        id={`${id}-code`}
        type="text"
        role="combobox"
        aria-expanded={shown}
        aria-controls={`${id}-courses`}
        aria-autocomplete="list"
        aria-activedescendant={shown ? `${id}-opt-${active}` : undefined}
        aria-describedby={`${id}-course`}
        autoComplete="off"
        spellCheck={false}
        className="mt-1 w-full rounded border border-line bg-white px-3 py-1.5 placeholder:text-muted focus:border-action focus:outline-none"
        placeholder="Type a subject or code: CS, CS 124"
        value={value}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          onChange(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            setActive((a) => (e.key === "ArrowDown" ? Math.min(a + 1, options.length - 1) : Math.max(a - 1, 0)));
          } else if (e.key === "Enter" && shown && options[active]) {
            e.preventDefault();
            pick(options[active]);
          } else if (e.key === "Escape" && shown) {
            e.preventDefault();
            setOpen(false);
          }
        }}
      />
      {shown && (
        <ul
          ref={list}
          id={`${id}-courses`}
          role="listbox"
          aria-label="Courses"
          className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto overscroll-contain rounded border border-line bg-white py-1 shadow-lg"
          data-testid="course-options"
        >
          {options.map((c, i) => (
            <li
              key={`${c.s}${c.n}`}
              id={`${id}-opt-${i}`}
              data-i={i}
              role="option"
              aria-selected={i === active}
              className={`cursor-pointer px-3 py-1 ${i === active ? "bg-action-tint" : "hover:bg-panel"}`}
              onMouseDown={(e) => e.preventDefault()} // keep focus in the box
              onMouseMove={() => setActive(i)}
              onClick={() => pick(c)}
            >
              <span className="font-semibold">
                {c.s} {c.n}
              </span>{" "}
              {c.t}
            </li>
          ))}
        </ul>
      )}
      <p id={`${id}-course`} className="mt-0.5 min-h-5 truncate text-sm text-muted" data-testid="review-course">
        {exact ? (
          <>
            <Link href={courseHref(exact.s, exact.n)} className="font-semibold text-action underline">
              {exact.s} {exact.n}
            </Link>{" "}
            {exact.t}
          </>
        ) : code && index && !options.length ? (
          "Not in the course data this site has."
        ) : null}
      </p>
    </div>
  );
}
