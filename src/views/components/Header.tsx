import type { FC } from "hono/jsx";

export type Section = "episodes" | "shows" | "topics" | "people" | "places" | "calendar";

export const SECTIONS: { id: Section; href: string; label: string }[] = [
  { id: "episodes", href: "/episodes", label: "Episodes" },
  { id: "shows", href: "/shows", label: "Shows" },
  { id: "topics", href: "/topics", label: "Topics" },
  { id: "people", href: "/people", label: "People" },
  { id: "places", href: "/places", label: "Places" },
  { id: "calendar", href: "/calendar", label: "Calendar" },
];

export const SearchForm: FC<{ id: string; q?: string; class?: string; placeholder?: string; label?: string }> = ({ id, q, class: cls, placeholder, label }) => (
  <form class={`search ${cls ?? ""}`} action="/episodes" method="get" role="search" aria-label={label ?? "Site"}>
    <label class="visually-hidden" for={id}>
      Search the archive
    </label>
    <input type="search" name="q" id={id} value={q} placeholder={placeholder ?? "Search the archive"} autocomplete="off" spellcheck={false} />
    <button type="submit" aria-label="Search">
      <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5">
        <circle cx="8.5" cy="8.5" r="5.5" />
        <path d="M12.8 12.8 17.5 17.5" stroke-linecap="round" />
      </svg>
    </button>
  </form>
);

const NavList: FC<{ section?: Section }> = ({ section }) => (
  <ul>
    {SECTIONS.map((s) => (
      <li>
        <a href={s.href} aria-current={s.id === section ? "true" : undefined}>
          {s.label}
        </a>
      </li>
    ))}
  </ul>
);

export const Header: FC<{ section?: Section; q?: string }> = ({ section, q }) => (
  <header class="site-header">
    <div class="page site-header__row">
      <a href="/" class="wordmark">
        Martha <span aria-hidden="true">·</span> <span class="wordmark__tail">An Archive</span>
      </a>
      <nav class="site-nav site-nav--wide" aria-label="Primary">
        <NavList section={section} />
      </nav>
      <details class="site-nav site-nav--menu">
        <summary>Menu</summary>
        <nav aria-label="Primary">
          <NavList section={section} />
        </nav>
      </details>
      <SearchForm id="q" q={q} class="site-search" />
    </div>
  </header>
);
