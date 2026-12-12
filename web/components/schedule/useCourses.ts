import { useEffect, useState } from "react";
import type { CartItem } from "@/lib/cart";
import type { Course } from "@/lib/types";
import { loadCourse } from "./shared";

/** The course files for the cart, by "CS 124", and the courses whose file couldn't be read. */
export function useCourses(cart: CartItem[]): { courses: Record<string, Course>; loadErrors: string[] } {
  const [courses, setCourses] = useState<Record<string, Course>>({});
  const [loadErrors, setLoadErrors] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    Promise.allSettled(cart.map((c) => loadCourse(c.s, c.n))).then((res) => {
      if (!alive) return;
      const next: Record<string, Course> = {};
      const errs: string[] = [];
      res.forEach((r, i) => {
        if (r.status === "fulfilled") next[`${cart[i].s} ${cart[i].n}`] = r.value;
        else errs.push(`${cart[i].s} ${cart[i].n}`);
      });
      setCourses(next);
      setLoadErrors(errs);
    });
    return () => {
      alive = false;
    };
  }, [cart]);
  return { courses, loadErrors };
}
