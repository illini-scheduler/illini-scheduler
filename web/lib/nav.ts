import type { IconName } from "@/components/ui/Icon";

/** The main pages, in two words, in the order a student uses them (site header). The gen-ed finder is a tab of its own
 * again, next to Course search (DECISIONS D73). Just opened came down with seat tracking (D114). Summer classes are in
 * the gen-ed finder, course pages and search, not a page of their own (#121). Reviews is a tab of its own again, not
 * in the Sign in menu (#128, D127.1). */
export const NAV: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Course search", icon: "search" },
  { href: "/geneds/", label: "Gen-ed finder", icon: "layers" },
  { href: "/degree/", label: "Degree checklist", icon: "cap" },
  { href: "/plan/", label: "Four-year plan", icon: "table" },
  { href: "/schedule/", label: "Schedule builder", icon: "calendar" },
  { href: "/reviews/", label: "Reviews", icon: "award" },
];

/** The header's Plan menu (D127.1): the degree checklist, the four-year plan (#526) and the schedule builder share one tab on wide screens. */
export const PLAN_MENU: { label: string; icon: IconName; hrefs: string[] } = { label: "Plan", icon: "calendar", hrefs: ["/degree/", "/plan/", "/schedule/"] };

/** The footer's link groups. External links start with https. */
export const FOOTER: { title: string; links: { href: string; label: string }[] }[] = [
  {
    title: "Plan",
    links: NAV.map(({ href, label }) => ({ href, label })),
  },
  {
    title: "More",
    links: [
      { href: "/ai/", label: "Use it from your AI app" },
      { href: "/data-sources/", label: "Data sources" },
      { href: "/versions/", label: "What's new" },
      { href: "/status/", label: "Status" },
    ],
  },
  {
    title: "Policies",
    links: [
      { href: "/privacy/", label: "Privacy" },
      { href: "/your-data/", label: "Your data" },
      { href: "/terms/", label: "Terms of use" },
      // the AI use policy is a doc in the repository (#144), so contributors and students read the same text
      { href: "https://github.com/illini-scheduler/illini-scheduler/blob/main/docs/AI-USE.md", label: "AI use policy" },
    ],
  },
];
