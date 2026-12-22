import { Hono } from "hono";
import type { FC } from "hono/jsx";
import { Layout } from "../views/components/Layout.js";
import { PageHead } from "../views/components/Breadcrumbs.js";
import { EpisodeList } from "../views/components/EpisodeCard.js";
import {
  fetchBrowse,
  fetchSeasons,
  fetchShowSummaries,
  fetchStartingPoints,
  fetchWholeShow,
  plural,
  showTopics,
  years,
  type SeasonSummary,
  type ShowSummary,
} from "../db/pages/browse.js";
import { SHOW_TEXT } from "../db/pages/show-text.js";
import { fetchDirectory } from "../db/pages/people.js";
import { fetchLastImport, fetchRowCounts } from "../db/queries.js";
import { breadcrumbsJsonLd, canonical, itemListJsonLd, siteHost, tvSeriesJsonLd } from "../lib/seo.js";

export const showRoute = new Hono();

/** A show this short is listed whole on its own page. */
const LISTED_WHOLE = 20;

const yearsOf = (s: ShowSummary) => SHOW_TEXT[s.slug]?.years ?? s.years_label?.replace(/\s*–\s*/, " to ") ?? years(s.first_year, s.last_year);
const networkOf = (s: ShowSummary) => SHOW_TEXT[s.slug]?.network ?? s.network;
const n = (x: number) => x.toLocaleString("en-US");

/** "1,217 episodes, 865 with a title", or only the first half when every one has a title. */
function tally(s: Pick<ShowSummary, "entries" | "untitled" | "numbered">): string {
  const titled = s.entries - s.untitled - s.numbered;
  return titled === s.entries ? plural(s.entries, "episode") : `${plural(s.entries, "episode")}, ${n(titled)} with a title`;
}

showRoute.get("/shows", async (c) => {
  const [shows, lastImport, counts] = await Promise.all([fetchShowSummaries(), fetchLastImport(), fetchRowCounts()]);
  const url = canonical("/shows");
  const first = Math.min(...shows.map((s) => s.first_year));
  const last = Math.max(...shows.map((s) => s.last_year));
  const total = shows.reduce((sum, s) => sum + s.entries - s.untitled, 0);
  const description = `The ${shows.length} television programs Martha Stewart made between ${first} and ${last}, with years, networks, seasons and the number of episodes on record for each.`;

  return c.html(
    <Layout
      title="Shows"
      section="shows"
      styles={["browse"]}
      description={description}
      canonical={url}
      jsonLd={[
        itemListJsonLd({ url, name: "Shows", items: shows.map((s) => ({ url: canonical(`/shows/${s.slug}`), name: s.name })) }),
        breadcrumbsJsonLd([
          { name: "Archive", url: siteHost() },
          { name: "Shows", url },
        ]),
      ]}
      footerMeta={{ lastImport: lastImport?.finishedAt?.toISOString(), episodeCount: counts.episodes_titled ?? total }}
    >
      <div class="page">
        <PageHead title="Shows" lede={`${shows.length} programs in ${last - first + 1} years, in the order they came to television.`} />
        <ol class="shows">
          {shows.map((s) => (
            <li class="show-row" data-show={s.slug}>
              <a href={`/shows/${s.slug}`}>
                <span class="show-row__years">{yearsOf(s)}</span>
                <span>
                  <h2 class="show-row__name">{s.name}</h2>
                  <p class="show-row__text">{SHOW_TEXT[s.slug]?.description[0]}</p>
                </span>
                <span class="show-row__facts">
                  {s.photo_url && <img src={s.photo_url} alt="" width={640} height={360} decoding="async" />}
                  <span>{networkOf(s)}</span>
                  {s.seasons > 0 && <span>{plural(s.seasons, "season")}</span>}
                  <span>{tally(s)}</span>
                </span>
              </a>
            </li>
          ))}
        </ol>
      </div>
    </Layout>,
  );
});

const Season: FC<{ show: string; season: SeasonSummary }> = ({ show, season: s }) => {
  const titled = s.entries - s.untitled - s.numbered;
  return (
    <li class={`season${s.photo_url ? "" : " season--type"}`}>
      <a class="season__link" href={`/episodes?show=${show}&season=${s.season}`}>
        {s.photo_url && <img src={s.photo_url} alt="" width={640} height={360} loading="lazy" decoding="async" />}
        <span class="season__name">Season {s.season}</span>
        <span class="season__meta">{years(s.first_year, s.last_year)}</span>
        <span class="season__meta">
          {plural(s.entries, "episode")}
          {titled < s.entries ? `, ${n(titled)} with a title` : ", all titled"}
        </span>
      </a>
      {s.collection && (
        <a class="season__videos" href={`/collections/${s.collection}`}>
          {plural(s.collection_items ?? 0, "video")}
          <span class="visually-hidden"> from season {s.season}</span>
        </a>
      )}
    </li>
  );
};

/** What is on record, and what is not. */
function countLine(s: ShowSummary): string {
  const titled = s.entries - s.untitled - s.numbered;
  if (s.untitled > 0)
    return `${plural(titled, "titled episode")}. Another ${n(s.untitled)} entries each stand for a weekday broadcast whose title has not been found; their dates are inferred from the season’s calendar.`;
  if (s.numbered > 0) return `${plural(s.entries, "episode")}: ${n(titled)} with a title, and ${n(s.numbered)} known only by a program number and a video on marthastewart.tv.`;
  const missing = (s.total_episodes ?? 0) - s.entries;
  if (missing > 0) return `${plural(s.entries, "episode")}, all with a title. The series is said to have run to about ${s.total_episodes}, so some ${missing} are still missing here.`;
  return s.entries <= LISTED_WHOLE ? `${plural(s.entries, "episode")}, all listed below.` : `${plural(s.entries, "episode")}, every one with a title.`;
}

showRoute.get("/shows/:slug", async (c) => {
  const slug = c.req.param("slug");
  const [shows, seasons, browse, directory, starting, whole, lastImport, counts] = await Promise.all([
    fetchShowSummaries(),
    fetchSeasons(slug),
    fetchBrowse(),
    fetchDirectory(),
    fetchStartingPoints(slug),
    fetchWholeShow(slug, LISTED_WHOLE),
    fetchLastImport(),
    fetchRowCounts(),
  ]);
  const at = shows.findIndex((s) => s.slug === slug);
  const show = shows[at];
  if (!show) return c.notFound();

  const text = SHOW_TEXT[slug]?.description.join(" ") ?? null;
  const people = directory.people
    .filter((p) => !p.tentative)
    .map((p) => ({ person: p, count: p.episodes.filter((e) => e.showSlug === slug).length }))
    .filter((x) => x.count >= (whole ? 1 : 2))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);
  const topics = showTopics(browse, slug);
  const url = canonical(`/shows/${slug}`);
  const meta = [networkOf(show), yearsOf(show)].filter(Boolean).join(" · ");
  const description = `${show.name}, ${yearsOf(show)}: ${tally(show)}. ${text ?? ""}`.trim();
  const [before, after] = [shows[at - 1], shows[at + 1]];

  return c.html(
    <Layout
      title={`${show.name}, ${yearsOf(show)}`}
      section="shows"
      styles={["browse", "hubs"]}
      description={description}
      canonical={url}
      og={{ title: show.name, description, url, type: "video.tv_show", image: show.photo_url ? canonical(show.photo_url) : undefined }}
      jsonLd={[
        tvSeriesJsonLd({ slug, name: show.name, description: text ?? undefined, numberOfEpisodes: show.entries, startYear: show.first_year, endYear: show.last_year }),
        breadcrumbsJsonLd([
          { name: "Archive", url: siteHost() },
          { name: "Shows", url: canonical("/shows") },
          { name: show.name, url },
        ]),
      ]}
      footerMeta={{ lastImport: lastImport?.finishedAt?.toISOString(), episodeCount: counts.episodes_titled ?? 0 }}
    >
      <div class="page" data-show={slug}>
        <PageHead crumbs={[{ label: "Shows", href: "/shows" }, { label: show.name }]} title={show.name} meta={meta} lede={text} />
        <p class="show-count">{countLine(show)}</p>
        <p class="button-row">
          <a class="button" href={`/episodes?show=${slug}`}>
            Browse {show.entries === 1 ? "the episode" : `all ${n(show.entries)} ${show.untitled ? "entries" : "episodes"}`}
          </a>
          {show.untitled > 0 && (
            <a class="button button--quiet" href="/gaps">
              What is missing
            </a>
          )}
        </p>

        {whole ? (
          <section class="block">
            <div class="block__head">
              <h2>Every episode</h2>
            </div>
            {seasons.length > 1 ? (
              seasons.map((s) => (
                <div class="season-list">
                  <h3>Season {s.season}</h3>
                  <EpisodeList episodes={whole.filter((e) => e.season === s.season)} showName={false} />
                </div>
              ))
            ) : (
              <EpisodeList episodes={whole} showName={false} />
            )}
          </section>
        ) : (
          <>
            <section class="block">
              <div class="block__head">
                <h2>Seasons</h2>
              </div>
              <ol class="seasons">
                {seasons.map((s) => (
                  <Season show={slug} season={s} />
                ))}
              </ol>
            </section>
            {starting.length > 0 && (
              <section class="block">
                <div class="block__head">
                  <h2>A few to begin with</h2>
                </div>
                <EpisodeList episodes={starting} showName={false} />
              </section>
            )}
          </>
        )}

        {people.length > 0 && (
          <section class="block">
            <div class="block__head">
              <h2>{whole ? "People in it" : "People who return"}</h2>
              <a href="/people">All people</a>
            </div>
            <ul class="link-grid">
              {people.map(({ person, count }) => (
                <li>
                  <a href={`/people/${person.slug}`}>
                    {person.name}{" "}
                    <span class="count">
                      {count}
                      <span class="visually-hidden"> {count === 1 ? "episode" : "episodes"}</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {topics.length > 0 && (
          <section class="block">
            <div class="block__head">
              <h2>Subjects it returns to</h2>
              <a href="/topics">All topics</a>
            </div>
            <ul class="link-grid">
              {topics.map(({ topic, count }) => (
                <li>
                  <a href={`/topics/${topic.slug}?show=${slug}`}>
                    {topic.label}{" "}
                    <span class="count">
                      {count}
                      <span class="visually-hidden"> episodes</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        <nav class="neighbours" aria-label="More shows">
          {before ? (
            <a href={`/shows/${before.slug}`} rel="prev">
              <span>Earlier</span> {before.name}
            </a>
          ) : (
            <span></span>
          )}
          <span class="neighbours__all">
            <a href="/shows">All shows</a>
          </span>
          {after ? (
            <a href={`/shows/${after.slug}`} rel="next">
              <span>Later</span> {after.name}
            </a>
          ) : (
            <span></span>
          )}
        </nav>
      </div>
    </Layout>,
  );
});
