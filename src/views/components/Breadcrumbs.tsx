import type { FC } from "hono/jsx";

export type Crumb = { label: string; href?: string };

/** Every page below a section hub starts with these. The last crumb is the current page. */
export const Breadcrumbs: FC<{ items: Crumb[] }> = ({ items }) => (
  <nav class="breadcrumbs" aria-label="Breadcrumb">
    <ol>
      {items.map((c, i) => (
        <li>{c.href && i < items.length - 1 ? <a href={c.href}>{c.label}</a> : <span aria-current="page">{c.label}</span>}</li>
      ))}
    </ol>
  </nav>
);

/** Page opening: breadcrumbs, one h1, an optional one-sentence lede. */
export const PageHead: FC<{ crumbs?: Crumb[]; title: any; lede?: any; meta?: any }> = ({ crumbs, title, lede, meta }) => (
  <header class="page-head">
    {crumbs && <Breadcrumbs items={crumbs} />}
    <h1>{title}</h1>
    {meta && <p class="page-head__meta">{meta}</p>}
    {lede && <p class="page-head__lede">{lede}</p>}
  </header>
);
