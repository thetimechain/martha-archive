import { Hono } from "hono";
import type { FC } from "hono/jsx";
import { Layout } from "../views/components/Layout.js";
import { PageHead } from "../views/components/Breadcrumbs.js";
import { EpisodeCard } from "../views/components/EpisodeCard.js";
import { Pagination } from "../views/components/Pagination.js";
import { fetchCollectionItems, fetchCollections, mergedCollection, plainTitle, plural, seasonHref, type Collection, type CollectionItem } from "../db/pages/browse.js";
import { fetchLastImport, fetchRowCounts } from "../db/queries.js";
import { breadcrumbsJsonLd, canonical, collectionPageJsonLd, siteHost } from "../lib/seo.js";
import { parsePage } from "../lib/params.js";
import { calcLastPage } from "../lib/query.js";

export const collectionsRoute = new Hono();

const PAGE_SIZE = 24;

/** The originals are several megabytes each. */
const small = (url: string) => (url.startsWith("/") ? url : `${url}?w=640&h=360&fit=crop&auto=format,compress`);

const Tile: FC<{ collection: Collection }> = ({ collection: col }) => (
  <li class={`tile${col.cover ? "" : " tile--type"}`}>
    <a href={`/collections/${col.slug}`}>
      {col.cover && <img src={small(col.cover)} alt="" width={640} height={360} loading="lazy" decoding="async" />}
      <span class="tile__name">{col.name}</span>
      <span class="tile__meta">{plural(col.items, "video")}</span>
    </a>
  </li>
);

collectionsRoute.get("/collections", async (c) => {
  const [collections, lastImport, counts] = await Promise.all([fetchCollections(), fetchLastImport(), fetchRowCounts()]);
  const seasons = collections.filter((col) => col.season !== null).sort((a, b) => a.season! - b.season!);
  const themed = collections.filter((col) => col.season === null).sort((a, b) => b.items - a.items);
  const url = canonical("/collections");
  const description = `${themed.length} playlists put together by marthastewart.tv, from field trips to Thanksgiving, with a link from each video to its episode in this archive.`;

  return c.html(
    <Layout
      title="Collections"
      section="topics"
      styles={["browse"]}
      description={description}
      canonical={url}
      jsonLd={[
        collectionPageJsonLd({ url, name: "Collections", description, itemCount: collections.length }),
        breadcrumbsJsonLd([
          { name: "Archive", url: siteHost() },
          { name: "Topics", url: canonical("/topics") },
          { name: "Collections", url },
        ]),
      ]}
      footerMeta={{ lastImport: lastImport?.finishedAt?.toISOString(), episodeCount: counts.episodes_titled ?? 0 }}
    >
      <div class="page">
        <PageHead
          crumbs={[{ label: "Topics", href: "/topics" }, { label: "Collections" }]}
          title="Collections"
          lede="Playlists put together by marthastewart.tv. A video that is an episode leads to its page here; every video can be watched there."
        />
        <ul class="tiles">
          {themed.map((col) => (
            <Tile collection={col} />
          ))}
        </ul>
        {seasons.length > 0 && (
          <section class="block">
            <div class="block__head">
              <h2>Martha Stewart Living, season by season</h2>
              <a href="/shows/martha-stewart-living">About the show</a>
            </div>
            <ul class="link-grid">
              {seasons.map((col) => (
                <li>
                  <a href={`/collections/${col.slug}`}>
                    Season {col.season} <span class="count">{plural(col.items, "video")}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Layout>,
  );
});

/** "12 minutes" */
const minutes = (seconds: number | null) => (seconds ? plural(Math.max(1, Math.round(seconds / 60)), "minute") : null);

const Video: FC<{ item: CollectionItem }> = ({ item }) => {
  const title = plainTitle((item.title ?? "Untitled video").replace(/^CC\d+ E\d+ /, ""));
  const watch = item.watch_url && (
    <a class="video__watch" href={item.watch_url} rel="noreferrer">
      Watch on marthastewart.tv
      <span class="visually-hidden">: {item.episode?.title ?? title}</span>
    </a>
  );
  if (item.episode)
    return (
      <li class="video">
        <EpisodeCard episode={item.episode} />
        {watch}
      </li>
    );
  // Videos that are not an episode: web shorts, specials cut into parts.
  const text = item.description?.trim();
  return (
    <li class="video video--only">
      {item.photo_url && <img class="ep-card__photo" src={item.photo_url} alt="" width={640} height={360} loading="lazy" decoding="async" />}
      <h3 class="ep-card__title">{title}</h3>
      <p class="ep-card__meta">Video{minutes(item.duration_seconds) ? `, ${minutes(item.duration_seconds)}` : ""}</p>
      {text && !/^\s*[-+•]/.test(text) && <p class="ep-card__note">{text.length > 130 ? `${text.slice(0, text.lastIndexOf(" ", 126))}…` : text}</p>}
      {watch}
    </li>
  );
};

collectionsRoute.get("/collections/:slug", async (c) => {
  const slug = c.req.param("slug");
  const kept = mergedCollection(slug);
  if (kept) return c.redirect(`/collections/${kept}`, 301);

  const page = parsePage(c.req.query("page"));
  const [collections, items, lastImport, counts] = await Promise.all([
    fetchCollections(),
    fetchCollectionItems(slug, PAGE_SIZE, (page - 1) * PAGE_SIZE),
    fetchLastImport(),
    fetchRowCounts(),
  ]);
  const col = collections.find((x) => x.slug === slug);
  if (!col) return c.notFound();
  const last = calcLastPage(col.items, PAGE_SIZE);
  if (page > last) return c.notFound();

  const href = (p: number) => `/collections/${slug}${p > 1 ? `?page=${p}` : ""}`;
  const url = canonical(href(page));
  const description = `${col.name}${page > 1 ? `, page ${page} of ${last}` : ""}: ${plural(col.items, "video")} chosen by marthastewart.tv, with a link to the episode each one comes from.`;

  return c.html(
    <Layout
      title={page > 1 ? `${col.name}, page ${page}` : `${col.name}, a collection`}
      section="topics"
      styles={["archive", "browse"]}
      description={description}
      canonical={url}
      og={{ title: col.name, description, url, image: col.cover ? new URL(small(col.cover), siteHost()).href : undefined }}
      jsonLd={[
        collectionPageJsonLd({ url, name: col.name, description, itemCount: col.items }),
        breadcrumbsJsonLd([
          { name: "Archive", url: siteHost() },
          { name: "Collections", url: canonical("/collections") },
          { name: col.name, url: canonical(`/collections/${slug}`) },
        ]),
      ]}
      footerMeta={{ lastImport: lastImport?.finishedAt?.toISOString(), episodeCount: counts.episodes_titled ?? 0 }}
    >
      <div class="page">
        <PageHead
          crumbs={[{ label: "Topics", href: "/topics" }, { label: "Collections", href: "/collections" }, { label: col.name }]}
          title={col.name}
          meta={`${plural(col.items, "video")} chosen by marthastewart.tv`}
        />
        {col.season !== null && (
          <p class="prose tally">
            The same season in this archive, with air dates: <a href={seasonHref("martha-stewart-living", col.season)}>season {col.season} episodes</a>.
          </p>
        )}
        <ul class="ep-grid videos">
          {items.map((item) => (
            <Video item={item} />
          ))}
        </ul>
        <Pagination page={page} last={last} href={href} />
      </div>
    </Layout>,
  );
});
