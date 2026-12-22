import { Hono } from "hono";
import type { FC } from "hono/jsx";
import { Layout } from "../views/components/Layout.js";
import { Breadcrumbs, type Crumb } from "../views/components/Breadcrumbs.js";
import { EpisodeCard, EpisodeList, formatDate } from "../views/components/EpisodeCard.js";
import { fetchLastImport, fetchRowCounts } from "../db/queries.js";
import { fetchEpisodePage, type EpisodePage } from "../db/pages/episode.js";
import { plural, seasonHref, type IndexedEpisode } from "../db/pages/browse.js";
import { breadcrumbsJsonLd, canonical, siteHost, tvEpisodeJsonLd } from "../lib/seo.js";
import { GRADE_LABEL, MONTH_ONLY_TEXT, YEAR_ONLY_TEXT, gradeOf, gradeText } from "../lib/honesty.js";
import { MERGED_EPISODES } from "../lib/merged-episodes.js";

export const episodeDetailRoute = new Hono();

const SOURCE_NAMES: [RegExp, string][] = [
  [/(^|\.)imdb\.com$/, "IMDb"],
  [/(^|\.)marthastewart\.tv$/, "marthastewart.tv"],
  [/(^|\.)wikipedia\.org$/, "Wikipedia"],
  [/(^|\.)thetvdb\.com$/, "TheTVDB"],
  [/(^|\.)tvguide\.com$/, "TV Guide"],
  [/(^|\.)pbs\.org$/, "PBS"],
  [/(^|\.)metacritic\.com$/, "Metacritic"],
  [/(^|\.)roku\.com$/, "The Roku Channel"],
  [/(^|\.)hgtv\.com$/, "HGTV"],
  [/(^|\.)rottentomatoes\.com$/, "Rotten Tomatoes"],
  [/(^|\.)kpbs\.org$/, "KPBS"],
  [/(^|\.)yidio\.com$/, "Yidio"],
  [/(^|\.)primevideo\.com$/, "Prime Video"],
  [/(^|\.)themarthablog\.com$/, "The Martha Blog"],
  [/(^|\.)openvault\.wgbh\.org$/, "GBH Open Vault"],
  [/(^|\.)tcm\.com$/, "TCM"],
];

/** One link for each site, named the way the site names itself. */
function sourceLinks(urls: string[] | null): { name: string; href: string }[] {
  const out = new Map<string, string>();
  for (const href of urls ?? []) {
    let host: string;
    try {
      host = new URL(href).hostname;
    } catch {
      continue;
    }
    const name = SOURCE_NAMES.find(([re]) => re.test(host))?.[1] ?? host.replace(/^www\./, "");
    if (!out.has(name)) out.set(name, href);
  }
  return [...out].map(([name, href]) => ({ name, href }));
}

const STREAMING: Record<string, string | null> = { "Amazon Prime Video": "Prime Video", "discoveryplus.com": "Discovery+", "Streaming unavailable": null };
const streamingNames = (list: string[] | null) => [...new Set((list ?? []).flatMap((s) => (s in STREAMING ? (STREAMING[s] ?? []) : s)))];

const NETWORK: Record<string, string> = {
  "Syndicated (NBC)": "Syndicated, from NBC",
  "Syndicated / CBS": "Syndicated and CBS",
  "PBS / Hallmark Channel": "PBS and Hallmark Channel",
};

function truncate(s: string, n: number): string {
  if (s.length <= n) return s;
  const cut = s.slice(0, n - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 40)).replace(/[\s,;:]+$/, "")}…`;
}

function describe(p: EpisodePage, date: string): string {
  if (p.synopsis) return truncate(p.synopsis, 200);
  const from = `${p.ep.show_name}, ${date}`;
  if (p.segments.length) return truncate(`${from}. In this episode: ${p.segments.map((s) => s.title).join("; ")}.`, 200);
  const names = p.mentions.slice(0, 3).map((m) => m.name);
  return `“${p.title}”, an episode of ${from}${names.length ? `, with ${names.join(", ")}` : ""}. Air date, network, sources and the episodes around it.`;
}

const VIDEO_TEXT = {
  this: { button: "Watch on marthastewart.tv", caption: null },
  "same-date": {
    button: "Watch on marthastewart.tv",
    caption: "From the video marthastewart.tv files under this air date. The segments it lists are different, so it may be another program.",
  },
  related: { button: "Watch a related video on marthastewart.tv", caption: "From a related video on marthastewart.tv, not from this broadcast." },
} as const;

const Neighbour: FC<{ episode: IndexedEpisode | null; from: number | null; rel: "prev" | "next" }> = ({ episode: e, from, rel }) =>
  e ? (
    <a class={`turn turn--${rel}`} href={`/episodes/${e.id}`} rel={rel}>
      <span class="turn__way">
        {rel === "prev" ? "Previous" : "Next"}
        {e.season !== null && e.season !== from && `, season ${e.season}`}
      </span>
      <span class="turn__title">{e.card.title}</span>
      <span class="turn__date">
        {formatDate(e.card.airDate, e.card.airYear, e.card.airPrecision)}
        {e.card.inferred && ", inferred"}
      </span>
    </a>
  ) : (
    <span></span>
  );

episodeDetailRoute.get("/episodes/:id", async (c) => {
  const id = c.req.param("id");
  if (Object.hasOwn(MERGED_EPISODES, id)) return c.redirect(`/episodes/${MERGED_EPISODES[id]}`, 301);
  const [page, lastImport, counts] = await Promise.all([fetchEpisodePage(id), fetchLastImport(), fetchRowCounts()]);
  if (!page) return c.notFound();

  const { ep } = page;
  const grade = ep.grade ?? gradeOf({ confidence: ep.confidence, singleSource: ep.single_source, isPlaceholder: ep.is_placeholder });
  const inferred = grade === "inferred";
  const yearOnly = ep.air_precision === "year";
  const monthOnly = ep.air_precision === "month";
  const date = formatDate(ep.air_date, ep.air_year, ep.air_precision);
  const fromVideo = ep.provenance !== "seed";
  const numbered = ep.season !== null && ep.episode_number !== null && !ep.is_placeholder && !fromVideo;
  const inSeason = ep.season === null ? null : seasonHref(ep.show_slug, ep.season);
  const url = canonical(`/episodes/${ep.id}`);
  const image = ep.photo_url ? canonical(ep.photo_url) : null;
  const description = ep.is_placeholder
    ? `A weekday broadcast of ${ep.show_name}, placed at ${date} by the season’s calendar. Its title and contents have not been found.`
    : describe(page, inferred ? `${date} (inferred)` : date);
  const crumbs: Crumb[] = [
    { label: "Shows", href: "/shows" },
    { label: ep.show_name, href: `/shows/${ep.show_slug}` },
    ...(inSeason ? [{ label: `Season ${ep.season}`, href: inSeason }] : []),
    { label: numbered ? `Episode ${ep.episode_number}` : ep.is_placeholder ? "Untitled broadcast" : page.numberOnly ? page.title.replace(/^.*, p/, "P") : page.title },
  ];
  const layout = {
    section: "episodes" as const,
    styles: ["episode"],
    canonical: url,
    description,
    footerMeta: { lastImport: lastImport?.finishedAt?.toISOString(), episodeCount: counts.episodes_titled ?? 0 },
  };

  if (ep.is_placeholder)
    return c.html(
      <Layout {...layout} title={`${page.title}, ${ep.show_name}`} noindex>
        <div class="page episode" data-show={ep.show_slug}>
          <Breadcrumbs items={crumbs} />
          <header class="episode__head">
            <h1>{page.title}</h1>
          </header>
          <p class="episode__notice">
            <strong>{GRADE_LABEL.inferred}.</strong> {gradeText(grade, true)}{" "}
            <a href="/gaps">What is missing, and why</a>
          </p>
          {page.more.length > 0 && (
            <section class="block">
              <div class="block__head">
                <h2>Titled episodes from around this date</h2>
                <a href={`/shows/${ep.show_slug}`}>About the show</a>
              </div>
              <EpisodeList episodes={page.more.map((e) => e.card)} showName={false} />
            </section>
          )}
        </div>
      </Layout>,
    );

  const video = page.video ? VIDEO_TEXT[page.video] : null;
  // One length for each page: the video's, or the listing's when no video of this broadcast is known.
  const videoMinutes = page.video && page.video !== "related" && ep.video_seconds ? Math.max(1, Math.round(ep.video_seconds / 60)) : null;
  const listedMinutes = videoMinutes || fromVideo ? null : ep.runtime_minutes;
  const watch = video && ep.watch_url && (
    <p class="episode__watch">
      <a class={`button${page.video === "this" ? "" : " button--quiet"}`} href={ep.watch_url} rel="noreferrer">
        {video.button}
      </a>
      {videoMinutes && <span class="episode__length">{videoMinutes}-minute video</span>}
    </p>
  );
  const streaming = streamingNames(ep.streaming).filter((s) => s !== "marthastewart.tv");
  const sources = sourceLinks(ep.sources);
  const network = ep.network && (NETWORK[ep.network] ?? ep.network);
  const seen = ["this", "same-date"].includes(page.video ?? "") ? "the video" : "a related video";

  return c.html(
    <Layout
      {...layout}
      title={[truncate(page.title, 90), page.sharedTitle && (numbered ? `season ${ep.season}, episode ${ep.episode_number}` : date), ep.show_name].filter(Boolean).join(", ")}
      og={{ title: `${page.title}, ${ep.show_name}`, description, url, type: "video.episode", image: image ?? undefined }}
      jsonLd={[
        tvEpisodeJsonLd({
          id: ep.id,
          title: page.title,
          description,
          air_date: yearOnly || inferred ? null : monthOnly ? ep.air_date?.slice(0, 7) : ep.air_date,
          air_year: ep.air_year,
          season: ep.season,
          episode_number: numbered ? ep.episode_number : null,
          runtime_minutes: page.video === "this" && videoMinutes ? videoMinutes : listedMinutes,
          photo_url: page.video === "this" ? image : null,
          show_name: ep.show_name,
          show_slug: ep.show_slug,
          guests: page.mentions.filter((m) => m.href.startsWith("/people/")).map((m) => m.name),
        }),
        breadcrumbsJsonLd([
          { name: "Archive", url: siteHost() },
          ...crumbs.slice(0, -1).map((x) => ({ name: x.label, url: canonical(x.href!) })),
          { name: page.title, url },
        ]),
      ]}
    >
      <article class="page episode" data-show={ep.show_slug}>
        <Breadcrumbs items={crumbs} />
        <div class="episode__columns">
          <div class="episode__main">
            {ep.photo_url && (
              <figure class="episode__photo">
                <img src={ep.photo_url} alt={`A still from ${seen} of ${page.title}`} width={640} height={360} fetchpriority="high" decoding="async" />
                {video?.caption && <figcaption>{video.caption}</figcaption>}
              </figure>
            )}
            <header class={`episode__head${ep.photo_url ? "" : " episode__head--type"}`}>
              <h1 class={page.title.length > 70 ? "episode__title--long" : undefined}>{page.title}</h1>
              <p class="episode__date">
                {date}
                {inferred && ", inferred"}
              </p>
              {yearOnly && !fromVideo && <p class="episode__aside-note">{YEAR_ONLY_TEXT}</p>}
              {monthOnly && <p class="episode__aside-note">{MONTH_ONLY_TEXT}</p>}
              {fromVideo && (
                <p class="episode__aside-note">
                  {page.numberOnly ? "marthastewart.tv lists this program by number; its title is not on record. " : ""}
                  {yearOnly ? "The year comes from the season it belongs to; the day it aired is not on record." : "The date is inferred from its program number."}
                </p>
              )}
            </header>
            {watch}
            {page.synopsis && <p class="episode__synopsis">{page.synopsis}</p>}

            {page.segments.length > 0 && (
              <section class="episode__section">
                <h2>In this episode</h2>
                <ol class="segments">
                  {page.segments.map((s) => (
                    <li>
                      {s.title}
                      {s.label && s.label.toLowerCase() !== s.title.toLowerCase() && <span class="segments__label">{s.label}</span>}
                    </li>
                  ))}
                </ol>
                {page.segmentsFromTitle && <p class="episode__aside-note">No synopsis is on record. The segments are named in the episode’s title.</p>}
              </section>
            )}

            {page.recipes.length > 0 && (
              <section class="episode__section">
                <h2>Recipes and projects</h2>
                <ul class="plain">
                  {page.recipes.map((r) => (
                    <li>
                      {r.name}
                      {r.note && <span class="plain__note">{r.note}</span>}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {page.mentions.length > 0 && (
              <section class="episode__section">
                <h2>People and places</h2>
                <ul class="mentions">
                  {page.mentions.map((m) => (
                    <li>
                      <a href={m.href}>
                        <span class="mentions__name">{m.name}</span>
                        {m.note && <span class="mentions__note">{m.note}</span>}
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <aside class="episode__aside" aria-label="About this record">
            <dl class="facts">
              <div>
                <dt>Show</dt>
                <dd>
                  <a href={`/shows/${ep.show_slug}`}>{ep.show_name}</a>
                </dd>
              </div>
              {inSeason && (
                <div>
                  <dt>Season</dt>
                  <dd>
                    <a href={inSeason}>Season {ep.season}</a>
                    {numbered && `, episode ${ep.episode_number}`}
                  </dd>
                </div>
              )}
              {network && (
                <div>
                  <dt>Network</dt>
                  <dd>{network}</dd>
                </div>
              )}
              {listedMinutes && (
                <div>
                  <dt>Runtime</dt>
                  <dd>{plural(listedMinutes, "minute")}</dd>
                </div>
              )}
              {streaming.length > 0 && (
                <div>
                  <dt>Streaming, when recorded</dt>
                  <dd>{streaming.join(", ")}</dd>
                </div>
              )}
            </dl>

            {page.topics.length > 0 && (
              <section>
                <h2>Topics</h2>
                <ul class="chips">
                  {page.topics.map((t) => (
                    <li>
                      <a class="chip" href={t.href}>
                        {t.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {page.collections.length > 0 && (
              <section>
                <h2>In these collections</h2>
                <ul class="links">
                  {page.collections.map((col) => (
                    <li>
                      <a href={`/collections/${col.slug}`}>{col.name}</a>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section>
              <h2>The record</h2>
              <p>
                <strong>{GRADE_LABEL[grade]}.</strong>{" "}
                {gradeText(grade, false)}
              </p>
              {(ep.disputed ?? []).length > 0 && (
                <p>
                  Another record also claims Season {ep.season}, Episode {ep.episode_number}:{" "}
                  {ep.disputed!.map((d, i) => (
                    <>
                      {i > 0 && ", "}
                      <a href={`/episodes/${d.id}`}>{d.title}</a>
                    </>
                  ))}
                  . The sources disagree, and both are kept.
                </p>
              )}
              {sources.length > 0 && (
                <p>
                  {sources.length === 1 ? "Source" : "Sources"}:{" "}
                  {sources.map((s, i) => (
                    <>
                      {i > 0 && ", "}
                      <a href={s.href} rel="noreferrer">
                        {s.name}
                      </a>
                    </>
                  ))}
                </p>
              )}
            </section>
          </aside>
        </div>

        {(page.previous || page.next) && (
          <nav class="turns" aria-label="Previous and next episode">
            <Neighbour episode={page.previous} from={ep.season} rel="prev" />
            <Neighbour episode={page.next} from={ep.season} rel="next" />
          </nav>
        )}

        {page.more.length > 0 && (
          <section class="block">
            <div class="block__head">
              <h2>{ep.season === null ? `More ${ep.show_name.toLowerCase()}` : "More from this season"}</h2>
              <a href={inSeason ?? `/shows/${ep.show_slug}`}>{ep.season === null ? "All of them" : `All of season ${ep.season}`}</a>
            </div>
            <div class="ep-grid episode__more">
              {page.more.map((e) => (
                <EpisodeCard episode={e.card} showName={false} />
              ))}
            </div>
          </section>
        )}
      </article>
    </Layout>,
  );
});
