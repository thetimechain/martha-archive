import { Hono } from "hono";
import { Layout } from "../views/components/Layout.js";
import { PageHead } from "../views/components/Breadcrumbs.js";
import { EpisodeCard, EpisodeRow, toCard } from "../views/components/EpisodeCard.js";
import { FilterSidebar } from "../views/components/FilterSidebar.js";
import { Pagination } from "../views/components/Pagination.js";
import { fetchLastImport, fetchRowCounts, fetchShows } from "../db/queries.js";
import { fetchArchiveCount, fetchArchiveFacets, fetchArchiveRows, fetchRelated, fetchRowNotes, resolveTopics, searchIds } from "../db/pages/archive.js";
import {
  ARCHIVE_SORTS,
  SORT_LABEL,
  activeFilters,
  archiveHref,
  archiveParams,
  defaultSort,
  headline,
  isFiltered,
  matchesAll,
  parseArchiveQuery,
  words,
  type ArchiveQuery,
} from "../db/pages/archive-params.js";
import { calcLastPage } from "../lib/query.js";
import { GRADE_LABEL, GRADE_TEXT } from "../lib/honesty.js";
import { canonical } from "../lib/seo.js";

export const episodesRoute = new Hono();

type Suggestion = { label: string; href: string; count: number };

/** For an empty list: the same request with one thing given up, keeping only those that find something. */
async function suggestions(p: ArchiveQuery): Promise<Suggestion[]> {
  const out: Suggestion[] = [];
  if (!p.q) return out;
  const everywhere = (await searchIds(p.q)).length;
  if (everywhere) out.push({ label: `“${p.q}” in every episode`, href: archiveHref(parseArchiveQuery({ q: p.q })), count: everywhere });
  else {
    const ws = words(p.q);
    if (ws.length > 1)
      for (const w of ws) {
        const count = (await searchIds(w)).length;
        if (count) out.push({ label: `“${w}”`, href: archiveHref(parseArchiveQuery({ q: w })), count });
      }
  }
  return out;
}

episodesRoute.get("/episodes", async (c) => {
  const { query: p, topicName } = await resolveTopics(parseArchiveQuery(c.req.queries()));
  const count = await fetchArchiveCount(p);
  const last = calcLastPage(count.total, p.pageSize);
  if (p.page > last) return c.redirect(archiveHref(p, { page: last }), 302);

  const [rows, facets, related, shows, lastImport, counts, ideas] = await Promise.all([
    fetchArchiveRows(p, count.found),
    fetchArchiveFacets(p, count.found),
    p.q ? fetchRelated(p.q) : Promise.resolve([]),
    fetchShows(),
    fetchLastImport(),
    fetchRowCounts(),
    count.total ? Promise.resolve([]) : suggestions(p),
  ]);
  const notes = await fetchRowNotes(rows, p.q);

  const names = { show: (slug: string) => shows.find((s) => s.slug === slug)?.name ?? slug, topic: topicName };
  const filtered = isFiltered(p);
  const chips = activeFilters(p, names, GRADE_LABEL);
  const heading = headline(p, count.total, names);
  const titled = count.total - count.untitled;
  const n = (x: number) => x.toLocaleString("en-US");

  let meta: string | null = null;
  if (count.untitled && titled)
    meta = `${n(titled)} have titles on record. The other ${n(count.untitled)} are broadcasts known only from the season calendar, listed last.`;
  else if (count.untitled) meta = "These broadcasts are known only from the season calendar. Their dates are inferred and their titles are not on record.";
  else if (p.confidence && count.total) meta = GRADE_TEXT[p.confidence];

  const ws = p.q ? words(p.q) : [];
  const links = [
    ...(p.q && !p.show.length ? shows.filter((s) => matchesAll(s.name, ws)).map((s) => ({ kind: "show", name: s.name, href: `/shows/${s.slug}` })) : []),
    ...related,
  ];

  // Photographs lead when most of the page has them. A search is read line by line, with the reason for each match.
  const pictured = !p.q && rows.filter((r) => r.photo_url).length > rows.length / 2;
  const plainPage = !filtered && p.sort === defaultSort(p.q);

  return c.html(
    <Layout
      title={`${filtered ? heading : "Episodes"}${p.page > 1 ? `, page ${p.page}` : ""}`}
      description={
        filtered
          ? `${heading}, from the archive of Martha Stewart television.`
          : `Every episode in the archive${p.page > 1 ? `, page ${p.page} of ${last}` : ""}: ${n(titled)} titled episodes of Martha Stewart television, by show, year and topic.`
      }
      canonical={canonical(plainPage && p.page > 1 ? `/episodes?page=${p.page}` : "/episodes")}
      noindex={!plainPage}
      section="episodes"
      q={p.q}
      styles={["archive"]}
      footerMeta={{ lastImport: lastImport?.finishedAt?.toISOString(), episodeCount: counts.episodes_titled ?? 0 }}
    >
      <div class={`page archive${count.total ? "" : " archive--empty"}`}>
        <PageHead title={heading} meta={meta} />
        {chips.length > 0 && (
          <ul class="chips archive__active" aria-label="Active filters">
            {chips.map((chip) => (
              <li>
                <a class="chip" href={chip.href} rel="nofollow">
                  <span class="visually-hidden">Remove </span>
                  {chip.label}
                  <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.25">
                    <path d="m1 1 8 8M9 1 1 9" />
                  </svg>
                </a>
              </li>
            ))}
            {chips.length > 1 && (
              <li>
                <a class="archive__clear" href="/episodes">
                  Clear all
                </a>
              </li>
            )}
          </ul>
        )}
        {links.length > 0 && (
          <p class="archive__related">
            Also in the archive:{" "}
            {links.slice(0, 5).map((l, i) => (
              <>
                {i > 0 && ", "}
                <a href={l.href}>{l.name}</a> ({l.kind})
              </>
            ))}
          </p>
        )}
        {count.total > 0 && <FilterSidebar params={p} facets={facets} active={chips.length - (p.q ? 1 : 0)} />}
        {count.total > 0 && (
          <form class="archive__sort" method="get" action="/episodes">
            {archiveParams({ ...p, page: 1, sort: defaultSort(p.q) }).map(([name, value]) => (
              <input type="hidden" name={name} value={value} />
            ))}
            <label for="sort">Sort</label>
            <select name="sort" id="sort" data-autosubmit>
              {ARCHIVE_SORTS.filter((s) => s !== "best" || p.q).map((s) => (
                <option value={s} selected={p.sort === s}>
                  {SORT_LABEL[s]}
                </option>
              ))}
            </select>
            <noscript>
              <button class="button button--quiet" type="submit">
                Sort
              </button>
            </noscript>
          </form>
        )}
        <section class="archive__results" aria-label="Episodes">
          {count.total === 0 ? (
            <div class="archive__empty">
              {ideas.length > 0 ? (
                <>
                  <h2>These do find something</h2>
                  <ul class="link-grid">
                    {ideas.map((i) => (
                      <li>
                        <a href={i.href}>
                          {i.label} <span class="count">{n(i.count)}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <h2>Another way in</h2>
              )}
              <p>
                {chips.length > 1 && "Remove a filter above, or "}
                {chips.length > 1 ? "browse" : "Browse"} <a href="/topics">topics</a>, <a href="/people">people</a>, <a href="/places">places</a> or{" "}
                <a href="/episodes">all episodes</a>.
              </p>
            </div>
          ) : pictured ? (
            <div class="ep-grid">
              {rows.map((r, i) => (
                <EpisodeCard episode={toCard(r, notes.get(r.id))} showName={p.show.length !== 1} eager={i < 3} />
              ))}
            </div>
          ) : (
            <ul class="ep-rows">
              {rows.map((r) => (
                <EpisodeRow episode={toCard(r, notes.get(r.id))} showName={p.show.length !== 1} />
              ))}
            </ul>
          )}
          <Pagination page={p.page} last={last} href={(page) => archiveHref(p, { page })} />
        </section>
      </div>
      <script src="/static/episodes-island.js" defer></script>
    </Layout>,
  );
});
