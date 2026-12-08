"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type MouseEvent, useEffect, useRef, useState } from "react";
import CartCount from "./CartCount";
import Logo from "./Logo";
import SearchBox from "./SearchBox";
import { NAV, PLAN_MENU } from "@/lib/nav";
import { teamAccess } from "@/lib/team";
import Icon from "./ui/Icon";
import useSession from "./useSession";
import { signOut } from "@/lib/session";

function isCurrent(path: string, href: string): boolean {
  const p = path.endsWith("/") ? path : `${path}/`;
  if (href === "/") return p === "/" || p.startsWith("/course/");
  // My reviews sits under /reviews/ but belongs to the account menu, not the Reviews tab
  if (p.startsWith(MY_REVIEWS_PATH) && href !== MY_REVIEWS_PATH) return false;
  return p.startsWith(href);
}

type Panel = "menu" | "search" | "account" | "plan" | null;

/** The student's own reviews (ReviewForm's `mine` mode), linked from the account menu. */
const MY_REVIEWS_PATH = "/reviews/mine/";
/** The contributors' page (D127), linked from the account menu for contributors only. */
const CONTRIBUTORS_PATH = "/contributors/";

/** The sign-in page (#390), which comes back to the page you were on. */
const SIGN_IN_PATH = "/sign-in/";

/** Typing in a field, a select or an editable area: the "/" shortcut leaves those alone. */
const typing = (el: Element | null) => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || (el as HTMLElement).isContentEditable);

/**
 * The site header: logo, the main pages, and a search that works from every page (the header critique, Nov 2026).
 * Off the home page the Course search tab is the search: a click opens the search panel, a double click (or the logo)
 * goes to the home page, and a modified click (new tab) still follows the link.
 * It stays reachable on long pages: it slides away while you scroll down and comes back as soon as you scroll up, and
 * it publishes its visible height as `--site-header` so sticky bars below it (the course page's "On this page") sit
 * underneath instead of being covered. Escape or a tap outside closes the menu or the search and returns focus to the
 * button that opened it; "/" opens the search from anywhere that isn't a text field.
 * The degree checklist and the schedule builder share the Plan tab, a menu (D127.1); Reviews is a tab of its own.
 * Signed in with an Illinois account (#379), the header shows it: the NetID opens a row with the full address, My reviews, Your data,
 * Contributors for a contributor (D127) and Sign out (in the menu on phones). Signed out, the same spot is a Sign in
 * link to the sign-in page (#384, #390), which comes back here; it shows until the page has loaded, so the header
 * doesn't change width when signed out.
 */
export default function SiteNav({ nextTerm, winter = false }: { nextTerm: string; winter?: boolean }) {
  const path = usePathname() ?? "/";
  const router = useRouter();
  const home = path === "/";
  const [panel, setPanel] = useState<Panel>(null);
  const [hidden, setHidden] = useState(false);
  const header = useRef<HTMLElement>(null);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const deskSearchTab = useRef<HTMLAnchorElement>(null);
  const accountBtn = useRef<HTMLButtonElement>(null);
  const planBtn = useRef<HTMLButtonElement>(null);
  const session = useSession();
  const [contributor, setContributor] = useState(false);
  const token = session?.token ?? null;
  useEffect(() => {
    // asked once per sign-in; the list of contributors is only in the API (D149.2)
    let gone = false;
    setContributor(false);
    if (token) teamAccess(token).then((yes) => !gone && setContributor(yes), () => {});
    return () => {
      gone = true;
    };
  }, [token]);
  const planHere = PLAN_MENU.hrefs.some((h) => isCurrent(path, h));
  const netid = session?.email.split("@")[0] ?? "";
  const signInHere = isCurrent(path, SIGN_IN_PATH);
  const signInHref = signInHere ? SIGN_IN_PATH : `${SIGN_IN_PATH}?${new URLSearchParams({ back: path })}`;
  const leave = async () => {
    setPanel(null);
    await signOut();
  };

  useEffect(() => setPanel(null), [path]);

  const close = (refocus: boolean) => {
    const was = panel;
    setPanel(null);
    if (!refocus) return;
    // phones: the Course search row sits in the menu, which is closed now, so focus goes back to Menu
    const desk = deskSearchTab.current?.offsetParent ? deskSearchTab.current : null;
    (was === "account" && accountBtn.current?.offsetParent
      ? accountBtn.current
      : was === "plan" && planBtn.current?.offsetParent
        ? planBtn.current
        : was === "search" && desk
          ? desk
          : menuBtn.current
    )?.focus();
  };

  // Escape, a tap outside, and the "/" shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && panel) {
        e.preventDefault();
        close(true);
      } else if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !typing(document.activeElement)) {
        e.preventDefault();
        setHidden(false);
        if (home) document.getElementById("q")?.focus();
        else setPanel("search");
      }
    };
    const onDown = (e: PointerEvent) => {
      if (panel && header.current && !header.current.contains(e.target as Node)) close(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel, home]);

  // Hide while scrolling down, show on any scroll up (and near the top, and whenever a panel is open)
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (y < 120) setHidden(false);
      else if (y > last + 6) setHidden(true);
      else if (y < last - 6) setHidden(false);
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const away = hidden && !panel;

  // Tell sticky bars below how much of the screen the header covers right now
  useEffect(() => {
    const root = document.documentElement;
    const set = () => root.style.setProperty("--site-header", away || !header.current ? "0px" : `${header.current.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    if (header.current) ro.observe(header.current);
    return () => ro.disconnect();
  }, [away, panel]);

  const item = (n: (typeof NAV)[number], mobile: boolean) => {
    const searchTab = n.href === "/" && !home;
    const open = searchTab && panel === "search";
    const cur = isCurrent(path, n.href) || open;
    return (
      <Link
        href={n.href}
        ref={searchTab && !mobile ? deskSearchTab : undefined}
        aria-current={isCurrent(path, n.href) ? "page" : undefined}
        {...(searchTab && {
          "aria-expanded": open,
          "aria-controls": "site-search",
          "aria-keyshortcuts": "/",
          onClick: (e: MouseEvent) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            if (e.detail < 2) toggle("search");
          },
          onDoubleClick: () => router.push("/"),
        })}
        className={
          mobile
            ? `flex min-h-12 items-center gap-3 px-4 py-3 ${cur ? "bg-white/10 font-semibold shadow-[inset_4px_0_0_var(--color-orange)]" : "hover:bg-white/5"}`
            : `flex h-full items-center gap-2 px-3 whitespace-nowrap xl:px-4 ${cur ? "bg-white/10 font-semibold shadow-[inset_0_-4px_0_var(--color-orange)]" : "hover:bg-white/5 hover:underline"}`
        }
      >
        <Icon name={open ? "x" : n.icon} className={cur ? "text-white" : "text-white/70"} />
        {n.label}
        {n.href === "/schedule/" && <CartCount />}
      </Link>
    );
  };

  const toggle = (p: Exclude<Panel, null>) => setPanel((v) => (v === p ? null : p));
  const btn = "inline-flex min-h-11 items-center gap-2 rounded border border-white/40 px-3 font-semibold hover:bg-white/10";

  return (
    <header
      ref={header}
      className={`site-header sticky top-0 z-40 border-b-4 border-orange bg-navy text-white transition-transform duration-200 ease-out motion-reduce:transition-none ${away ? "-translate-y-full" : ""}`}
      onFocusCapture={() => setHidden(false)}
    >
      <div className="mx-auto flex max-w-6xl items-stretch justify-between gap-2 px-4">
        <Link href="/" className="flex items-center py-3 no-underline" aria-label="Illini Scheduler, home">
          <Logo />
        </Link>
        <div className="hidden items-stretch lg:flex">
          <nav aria-label="Main">
            <ul className="flex h-full divide-x divide-white/25 border-x border-white/25">
              {NAV.filter((n) => n.href === "/" || n.href === "/geneds/").map((n) => (
                <li key={n.href}>{item(n, false)}</li>
              ))}
              <li className="relative flex">
                <button
                  ref={planBtn}
                  type="button"
                  className={`flex h-full items-center gap-2 px-3 whitespace-nowrap xl:px-4 ${planHere || panel === "plan" ? "bg-white/10 font-semibold" : "hover:bg-white/5"} ${planHere ? "shadow-[inset_0_-4px_0_var(--color-orange)]" : ""}`}
                  aria-expanded={panel === "plan"}
                  aria-controls="nav-plan-panel"
                  data-testid="nav-plan"
                  onClick={() => toggle("plan")}
                >
                  <Icon name={PLAN_MENU.icon} className={planHere ? "text-white" : "text-white/70"} />
                  {PLAN_MENU.label}
                  <CartCount />
                  <Icon name={panel === "plan" ? "chevronUp" : "chevronDown"} className="text-white/70" />
                </button>
                <ul
                  id="nav-plan-panel"
                  hidden={panel !== "plan"}
                  className="absolute top-full left-0 z-50 w-64 divide-y divide-white/20 border border-white/25 border-t-0 bg-navy shadow-lg"
                  data-testid="nav-plan-panel"
                >
                  {NAV.filter((n) => PLAN_MENU.hrefs.includes(n.href)).map((n) => (
                    <li key={n.href}>
                      <Link
                        href={n.href}
                        aria-current={isCurrent(path, n.href) ? "page" : undefined}
                        className={`flex min-h-11 items-center gap-3 px-4 py-2 ${isCurrent(path, n.href) ? "bg-white/10 font-semibold" : "hover:bg-white/5 hover:underline"}`}
                      >
                        <Icon name={n.icon} className="text-white/70" />
                        {n.label}
                        {n.href === "/schedule/" && <CartCount />}
                      </Link>
                    </li>
                  ))}
                </ul>
              </li>
              {NAV.filter((n) => n.href === "/reviews/").map((n) => (
                <li key={n.href}>{item(n, false)}</li>
              ))}
            </ul>
          </nav>
          {session ? (
            <div className="relative flex items-stretch border-r border-white/25">
              <button
                ref={accountBtn}
                type="button"
                className={`flex items-center gap-2 px-3 font-semibold whitespace-nowrap xl:px-4 ${panel === "account" ? "bg-white/10" : "hover:bg-white/5"}`}
                aria-expanded={panel === "account"}
                aria-controls="account-panel"
                aria-haspopup="true"
                aria-label={`Signed in as ${session.email}`}
                title={`Signed in as ${session.email}`}
                data-testid="account-button"
                onClick={() => toggle("account")}
              >
                <Icon name={panel === "account" ? "x" : "user"} className="text-white/70" />
                {netid}
                <Icon name={panel === "account" ? "chevronUp" : "chevronDown"} className="text-white/70" />
              </button>
              <div
                id="account-panel"
                hidden={panel !== "account"}
                className="absolute top-full right-0 z-50 w-72 divide-y divide-white/20 border border-white/25 border-t-0 bg-navy shadow-lg"
                data-testid="account-panel"
              >
                <p className="px-4 py-3">
                  Signed in as <strong className="break-all">{session.email}</strong>
                </p>
                <Link
                  href={MY_REVIEWS_PATH}
                  aria-current={isCurrent(path, MY_REVIEWS_PATH) ? "page" : undefined}
                  className={`flex min-h-11 items-center gap-3 px-4 py-2 ${isCurrent(path, MY_REVIEWS_PATH) ? "bg-white/10 font-semibold" : "hover:bg-white/5 hover:underline"}`}
                  data-testid="my-reviews-link"
                >
                  <Icon name="award" className="text-white/70" />
                  My reviews
                </Link>
                <Link href="/your-data/" className="flex min-h-11 items-center gap-3 px-4 py-2 hover:bg-white/5 hover:underline">
                  <Icon name="lock" className="text-white/70" />
                  Your data
                </Link>
                {contributor && (
                  <Link
                    href={CONTRIBUTORS_PATH}
                    aria-current={isCurrent(path, CONTRIBUTORS_PATH) ? "page" : undefined}
                    className={`flex min-h-11 items-center gap-3 px-4 py-2 ${isCurrent(path, CONTRIBUTORS_PATH) ? "bg-white/10 font-semibold" : "hover:bg-white/5 hover:underline"}`}
                    data-testid="contributors-link"
                  >
                    <Icon name="sliders" className="text-white/70" />
                    Contributors
                  </Link>
                )}
                <button type="button" className="flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left font-semibold hover:bg-white/5 hover:underline" onClick={leave}>
                  <Icon name="x" className="text-white/70" />
                  Sign out
                </button>
              </div>
            </div>
          ) : (
            <Link
              href={signInHref}
              aria-current={signInHere ? "page" : undefined}
              className={`flex items-center gap-2 border-r border-white/25 px-3 whitespace-nowrap xl:px-4 ${signInHere ? "bg-white/10 font-semibold shadow-[inset_0_-4px_0_var(--color-orange)]" : "hover:bg-white/5 hover:underline"}`}
              data-testid="sign-in-link"
            >
              <Icon name="user" className={signInHere ? "text-white" : "text-white/70"} />
              Sign in
            </Link>
          )}
        </div>
        <div className="flex items-center gap-2 lg:hidden">
          <button ref={menuBtn} type="button" className={btn} aria-expanded={panel === "menu"} aria-controls="mobile-nav" onClick={() => toggle("menu")}>
            <Icon name={panel === "menu" ? "x" : "rows"} />
            Menu
            <CartCount withIcon />
          </button>
        </div>
      </div>
      <nav id="mobile-nav" aria-label="Main" hidden={panel !== "menu"} className="border-t border-white/25 lg:hidden">
        <ul className="mx-auto max-w-6xl divide-y divide-white/20">
          {NAV.map((n) => (
            <li key={n.href}>{item(n, true)}</li>
          ))}
          {session ? (
            <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3" data-testid="account-mobile">
              <span className="flex min-w-0 items-center gap-3">
                <Icon name="user" className="text-white/70" />
                <span className="break-all">Signed in as {session.email}</span>
              </span>
              <Link href={MY_REVIEWS_PATH} aria-current={isCurrent(path, MY_REVIEWS_PATH) ? "page" : undefined} className="font-semibold underline" data-testid="my-reviews-mobile">
                My reviews
              </Link>
              <Link href="/your-data/" className="font-semibold underline">
                Your data
              </Link>
              {contributor && (
                <Link href={CONTRIBUTORS_PATH} className="font-semibold underline" data-testid="contributors-mobile">
                  Contributors
                </Link>
              )}
              <button type="button" className="font-semibold underline" onClick={leave}>
                Sign out
              </button>
            </li>
          ) : (
            <li>
              <Link
                href={signInHref}
                aria-current={signInHere ? "page" : undefined}
                className={`flex min-h-12 items-center gap-3 px-4 py-3 ${signInHere ? "bg-white/10 font-semibold shadow-[inset_4px_0_0_var(--color-orange)]" : "hover:bg-white/5"}`}
                data-testid="sign-in-mobile"
              >
                <Icon name="user" className={signInHere ? "text-white" : "text-white/70"} />
                Sign in
              </Link>
            </li>
          )}
        </ul>
      </nav>
      {!home && (
        <div id="site-search" role="search" aria-label="Search the site" hidden={panel !== "search"} className="border-t border-white/25 bg-panel text-ink">
          <div className="mx-auto max-w-3xl px-4 py-3">
            {panel === "search" && <SearchBox nextTerm={nextTerm} winter={winter} id="site-search-q" compact autoFocus />}
          </div>
        </div>
      )}
    </header>
  );
}
