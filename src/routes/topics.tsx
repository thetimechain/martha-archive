import { Hono } from "hono";
import { Layout } from "../views/components/Layout.js";
import { PageHead } from "../views/components/Breadcrumbs.js";
import { EpisodeList } from "../views/components/EpisodeCard.js";
import { Pagination } from "../views/components/Pagination.js";
import { fetchLastImport, fetchRowCounts } from "../db/queries.js";
import { fetchBrowse, plural, relatedTopics, topicGroups, years, type IndexedEpisode } from "../db/pages/browse.js";
import { SUBJECTS } from "../db/pages/topic-text.js";
import { breadcrumbsJsonLd, canonical, collectionPageJsonLd, itemListJsonLd, siteHost } from "../lib/seo.js";
import { parsePage } from "../lib/params.js";
import { calcLastPage } from "../lib/query.js";

export const topicsRoute = new Hono();

const PAGE_SIZE = 24;

/** The subjects with an introduction of their own. */
export const TOPICS = SUBJECTS.filter((s) => s.intro).map((s) => ({ slug: s.slug, h1: s.h1, metaDescription: s.intro! }));

export function getAllTopicSlugs(): string[] {
  return TOPICS.map((t) => t.slug);
}

/** Shown with a photograph at the top of the index, each chosen by eye. */
const PICTURED: [string, string][] = [
  ["christmas-episodes", "337795"],
  ["gardening-episodes", "333472"],
  ["cookies", "351896"],
  ["pets", "347250"],
];

const spanOf = (episodes: IndexedEpisode[]) => {
  const all = episodes.flatMap((e) => (e.year === null ? [] : [e.year]));
  return all.length ? years(Math.min(...all), Math.max(...all)) : null;
};

const slugId = (name: string) => name.toLowerCase().replace(/[^a-z]+/g, "-");

topicsRoute.get("/topics", async (c) => {
  const [browse, lastImport, counts] = await Promise.all([fetchBrowse(), fetchLastImport(), fetchRowCounts()]);
  const groups = topicGroups(browse);
  const pictured = PICTURED.flatMap(([slug, file]) => {
    const topic = browse.bySlug.get(slug);
    return topic ? [{ topic, photo: `/static/episode-images/medium/${file}.jpg` }] : [];
  });
  const url = canonical("/topics");
  const description = `${browse.topics.length} subjects in Martha Stewart's television shows, from Christmas and cookies to gardening and pets, each with a list of episodes.`;

  return c.html(
    <Layout
      title="Topics"
      section="topics"
      styles={["browse"]}
      description={description}
      canonical={url}
      jsonLd={[
        collectionPageJsonLd({ url, name: "Topics", description, itemCount: browse.topics.length }),
        breadcrumbsJsonLd([
          { name: "Archive", url: siteHost() },
          { name: "Topics", url },
        ]),
      ]}
      footerMeta={{ lastImport: lastImport?.finishedAt?.toISOString(), episodeCount: counts.episodes_titled ?? 0 }}
    >
      <div class="page">
        <PageHead title="Topics" lede={`${browse.topics.length} subjects, found in episode titles, segment lists and the archive’s own tags.`} />
        {pictured.length > 0 && (
          <ul class="tiles tiles--lead">
            {pictured.map(({ topic, photo }) => (
              <li class="tile">
                <a href={`/topics/${topic.slug}`}>
                  <img src={photo} alt="" width={640} height={360} decoding="async" />
                  <span class="tile__name">{topic.label}</span>
                  <span class="tile__meta">{plural(topic.episodes.length, "episode")}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
        <nav class="chips jump" aria-label="Groups of topics">
          {groups.map((g) => (
            <a class="chip" href={`#${slugId(g.name)}`}>
              {g.name}
            </a>
          ))}
        </nav>
        {groups.map((g) => (
          <section class="block" aria-labelledby={slugId(g.name)}>
            <div class="block__head">
              <h2 id={slugId(g.name)}>{g.name}</h2>
            </div>
            <ul class="link-grid">
              {g.topics.map((t) => (
                <li>
                  <a href={`/topics/${t.slug}`}>
                    {t.label}{" "}
                    <span class="count">
                      {t.episodes.length}
                      <span class="visually-hidden"> {t.episodes.length === 1 ? "episode" : "episodes"}</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <section class="block">
          <div class="block__head">
            <h2>Not here?</h2>
          </div>
          <p class="prose">
            A subject is listed once eight episodes share it. For anything rarer, <a href="/episodes">search the episodes</a>. The{" "}
            <a href="/collections">collections</a> hold playlists put together by marthastewart.tv.
          </p>
        </section>
      </div>
    </Layout>,
  );
});

topicsRoute.get("/topics/:slug", async (c) => {
  const slug = c.req.param("slug");
  const [browse, lastImport, counts] = await Promise.all([fetchBrowse(), fetchLastImport(), fetchRowCounts()]);
  const topic = browse.bySlug.get(slug);
  if (!topic) {
    const kept = browse.aliases.get(slug);
    return kept ? c.redirect(`/topics/${kept}`, 301) : c.notFound();
  }

  const perShow = new Map<string, number>();
  for (const e of topic.episodes) perShow.set(e.showSlug, (perShow.get(e.showSlug) ?? 0) + 1);
  const shows = [...perShow].sort((a, b) => b[1] - a[1]).map(([s, count]) => ({ slug: s, name: browse.showNames.get(s) ?? s, count }));

  const asked = c.req.query("show");
  const show = shows.find((s) => s.slug === asked) ?? null;
  const found = show ? topic.episodes.filter((e) => e.showSlug === show.slug) : topic.episodes;
  const page = parsePage(c.req.query("page"));
  const last = calcLastPage(found.length, PAGE_SIZE);
  if (page > last) return c.notFound();
  const shown = found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const href = (s: string | null, p = 1) => {
    const q = new URLSearchParams();
    if (s) q.set("show", s);
    if (p > 1) q.set("page", String(p));
    return `/topics/${topic.slug}${q.size ? `?${q}` : ""}`;
  };
  const url = canonical(href(null, show ? 1 : page));
  const related = relatedTopics(browse, topic);
  const span = spanOf(found);
  const where = show ? `of ${show.name}` : shows.length > 1 ? `from ${shows.length} shows` : `of ${shows[0]?.name}`;
  const count = `${plural(found.length, "episode")} ${where}${span ? `, ${span}` : ""}`;
  const description = `${topic.h1}${page > 1 ? `, page ${page} of ${last}` : ""}: ${count}. ${topic.intro ?? "Each links to its air date, guests, segments and video where one exists."}`;

  return c.html(
    <Layout
      title={[browse.names.has(topic.label.toLowerCase()) ? `Episodes with ${topic.h1}` : topic.h1, show?.name, page > 1 ? `page ${page}` : null].filter(Boolean).join(", ")}
      section="topics"
      styles={["archive", "browse"]}
      description={description}
      canonical={url}
      noindex={!!show}
      jsonLd={[
        collectionPageJsonLd({ url, name: topic.h1, description, itemCount: topic.episodes.length }),
        itemListJsonLd({ url, name: topic.h1, items: shown.map((e) => ({ url: canonical(`/episodes/${e.id}`), name: e.card.title })) }),
        breadcrumbsJsonLd([
          { name: "Archive", url: siteHost() },
          { name: "Topics", url: canonical("/topics") },
          { name: topic.label, url: canonical(`/topics/${topic.slug}`) },
        ]),
      ]}
      footerMeta={{ lastImport: lastImport?.finishedAt?.toISOString(), episodeCount: counts.episodes_titled ?? 0 }}
    >
      <div class="page">
        <PageHead crumbs={[{ label: "Topics", href: "/topics" }, { label: topic.label }]} title={topic.h1} lede={page === 1 ? topic.intro : null} />
        {shows.length > 1 && (
          <nav class="chips filter" aria-label="Filter by show">
            <a class="chip" href={href(null)} aria-current={show ? undefined : "true"}>
              All shows
            </a>
            {shows.map((s) => (
              <a class="chip" href={href(s.slug)} aria-current={s === show ? "true" : undefined}>
                {s.name}&nbsp;<span class="count">{s.count}</span>
              </a>
            ))}
          </nav>
        )}
        <p class="tally">
          {count}
          {found.length > 1 && ", newest first"}
        </p>
        <EpisodeList episodes={shown.map((e) => e.card)} showName={!show} />
        <Pagination page={page} last={last} href={(p) => href(show?.slug ?? null, p)} />
        {related.length > 0 && (
          <section class="block">
            <div class="block__head">
              <h2>Related topics</h2>
              <a href="/topics">All topics</a>
            </div>
            <ul class="link-grid">
              {related.map((t) => (
                <li>
                  <a href={`/topics/${t.slug}`}>
                    {t.label}{" "}
                    <span class="count">
                      {t.episodes.length}
                      <span class="visually-hidden"> episodes</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
        {topic.slug === "celebrity-guests" && (
          <p class="prose after">
            Every guest by name is in <a href="/people">People</a>.
          </p>
        )}
      </div>
    </Layout>,
  );
});
