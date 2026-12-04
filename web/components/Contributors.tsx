import { CONTRIBUTORS, CONTRIBUTORS_URL } from "@/lib/contributors";
import { basePath } from "@/lib/format";

/**
 * The footer's thank-you: every contributor's avatar, like the Contributors box on a GitHub repository's home page.
 * Hover or focus one for their name and @login; each opens their GitHub profile. CSS only, so it works without
 * JavaScript. Cards on the right half open leftwards so none runs off a 375px screen.
 */
export default function Contributors() {
  const half = Math.ceil(CONTRIBUTORS.length / 2);
  return (
    <div className="mt-4" data-testid="contributors">
      <p className="text-xs font-semibold tracking-wide text-white/70 uppercase">
        Thanks to our contributors{" "}
        <a
          className="font-normal tracking-normal normal-case underline-offset-2 hover:text-orange hover:underline"
          href={CONTRIBUTORS_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          ({CONTRIBUTORS.length})
        </a>
      </p>
      <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Contributors">
        {CONTRIBUTORS.map((c, i) => (
          <li key={c.login} className="group relative">
            <a
              href={`https://github.com/${c.login}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${c.name} (@${c.login}) on GitHub`}
              className="block rounded-full ring-2 ring-white/20 transition hover:-translate-y-0.5 hover:ring-orange focus-visible:ring-orange focus-visible:outline-none"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- static export, a 96px file saved in public/ */}
              <img src={`${basePath()}/contributors/${c.login.toLowerCase()}.png`} alt="" width={32} height={32} loading="lazy" className="size-8 rounded-full bg-white/10" />
            </a>
            <span
              role="tooltip"
              className={`pointer-events-none absolute bottom-full z-10 mb-2 hidden w-max max-w-48 rounded-md bg-white px-2.5 py-1.5 text-left text-navy shadow-lg group-focus-within:block group-hover:block ${
                i < half ? "left-0" : "right-0"
              }`}
            >
              {c.name !== c.login && <span className="block text-sm leading-tight font-semibold">{c.name}</span>}
              <span className={c.name !== c.login ? "block text-xs leading-tight text-muted" : "block text-sm leading-tight font-semibold"}>@{c.login}</span>
              <span className={`absolute top-full size-0 border-x-[6px] border-t-[6px] border-x-transparent border-t-white ${i < half ? "left-2.5" : "right-2.5"}`} aria-hidden />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
