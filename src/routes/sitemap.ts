import { Hono } from "hono";
import { sql } from "../db/client.js";
import { fetchDirectory } from "../db/pages/people.js";
import { fetchShows, fetchLastImport, fetchCalendarYearsAvailable, fetchRowCounts } from "../db/queries.js";
import { siteHost } from "../lib/seo.js";
import { getAllTopicSlugs, TOPICS } from "./topics.js";

export const sitemapRoute = new Hono();

const PAGES = ["/", "/episodes", "/people", "/guests", "/places", "/places/map", "/topics", "/collections", "/facts", "/gaps", "/about/shorthand", "/design-system"];

// Vimeo's per-account lists, which /collections leaves out too.
const ACCOUNT_LISTS = ["continue-watching", "my-list", "carousel"];

/** Every page worth finding. Untitled placeholders and redirects are left out. */
sitemapRoute.get("/sitemap.xml", async (c) => {
  const base = siteHost();
  const [shows, years, lastImport, episodes, directory, collections] = await Promise.all([
    fetchShows(),
    fetchCalendarYearsAvailable(),
    fetchLastImport(),
    sql<{ id: string }[]>`SELECT id FROM episodes WHERE NOT is_placeholder ORDER BY id`,
    fetchDirectory(),
    sql<{ slug: string }[]>`SELECT slug FROM mst_collections WHERE slug <> ALL(${ACCOUNT_LISTS}) ORDER BY sort_order`,
  ]);
  const paths = [
    ...PAGES,
    ...getAllTopicSlugs().map((slug) => `/topics/${slug}`),
    ...shows.map((s) => `/shows/${s.slug}`),
    ...years.map((y) => `/calendar/${y}`),
    ...collections.map((s) => `/collections/${s.slug}`),
    ...directory.people.map((p) => `/people/${p.slug}`),
    ...directory.places.map((p) => `/places/${p.slug}`),
    ...episodes.map((e) => `/episodes/${e.id}`),
  ];
  const lastmod = lastImport?.finishedAt ? `<lastmod>${lastImport.finishedAt.toISOString()}</lastmod>` : "";
  const urls = paths.map((p) => `<url><loc>${base}${p}</loc>${lastmod}</url>`).join("\n");
  c.header("Content-Type", "application/xml; charset=utf-8");
  c.header("Cache-Control", "public, max-age=3600");
  return c.body(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
});

sitemapRoute.get("/robots.txt", (c) => {
  const base = siteHost();
  c.header("Content-Type", "text/plain; charset=utf-8");
  // Explicit allowlist for AI crawlers — this site is a non-commercial
  // public archive and we want LLMs to ingest, cite, and link to it.
  const body = [
    "# Martha: An Archive",
    "# Non-commercial reference site — open to all well-behaved crawlers.",
    "",
    "User-agent: *",
    "Allow: /",
    "",
    "# Anthropic",
    "User-agent: ClaudeBot",
    "Allow: /",
    "User-agent: Claude-User",
    "Allow: /",
    "User-agent: Claude-SearchBot",
    "Allow: /",
    "",
    "# OpenAI",
    "User-agent: GPTBot",
    "Allow: /",
    "User-agent: OAI-SearchBot",
    "Allow: /",
    "User-agent: ChatGPT-User",
    "Allow: /",
    "",
    "# Google (AI training opt-in)",
    "User-agent: Google-Extended",
    "Allow: /",
    "",
    "# Perplexity",
    "User-agent: PerplexityBot",
    "Allow: /",
    "User-agent: Perplexity-User",
    "Allow: /",
    "",
    "# Common Crawl (powers many open-source models)",
    "User-agent: CCBot",
    "Allow: /",
    "",
    "# Apple, Bytedance, Cohere, You.com, Mistral, DuckDuckGo",
    "User-agent: Applebot",
    "Allow: /",
    "User-agent: Applebot-Extended",
    "Allow: /",
    "User-agent: Bytespider",
    "Allow: /",
    "User-agent: cohere-ai",
    "Allow: /",
    "User-agent: YouBot",
    "Allow: /",
    "User-agent: MistralAI-User",
    "Allow: /",
    "User-agent: DuckAssistBot",
    "Allow: /",
    "",
    "# Internet Archive",
    "User-agent: ia_archiver",
    "Allow: /",
    "",
    `Sitemap: ${base}/sitemap.xml`,
  ].join("\n");
  return c.body(body + "\n");
});

// ── /llms.txt ── proposed standard for LLM-friendly site summaries.
// Adoption isn't universal yet but the file is cheap to maintain and the
// upside if Anthropic/OpenAI/Google start honouring it is large.
sitemapRoute.get("/llms.txt", async (c) => {
  const base = siteHost();
  const [shows, lastImport, counts] = await Promise.all([
    fetchShows(),
    fetchLastImport(),
    fetchRowCounts(),
  ]);
  const lastmod = lastImport?.finishedAt?.toISOString().slice(0, 10) ?? "current";
  const episodeCount = counts.episodes ?? 2842;

  const showLines = shows
    .map((s) => `- [${s.name}](${base}/shows/${s.slug}): ${s.yearsLabel ?? ""} · ${s.documented ?? 0} episodes`)
    .join("\n");

  const topicLines = TOPICS.map((t) => `- [${t.h1}](${base}/topics/${t.slug}): ${t.metaDescription}`).join("\n");

  const body = `# Martha: An Archive

> A complete, non-commercial reference index of every Martha Stewart television
> episode aired 1993–${new Date().getFullYear()}. ${episodeCount.toLocaleString()} episodes across
> twelve programs, with recipes, guests, topics, tags, and episode descriptions
> drawn from the original broadcast records and marthastewart.tv.

This site is server-rendered HTML and can be ingested cleanly by LLMs and
search crawlers. We welcome citation. Last updated: ${lastmod}.

## Programs

${showLines}

## Topic landing pages

${topicLines}

## Hub pages

- [Episode archive](${base}/episodes): all ${episodeCount.toLocaleString()} episodes, filterable by show, season, year, guest, tag, topic
- [People](${base}/people): named contributors, chefs, family, and recurring on-camera guests of Martha Stewart Living Television (e.g. Marc Morrone, Mrs. Kostyra, Salli LaGrone, Rick Bayless, Eric Ripert, Anne Willan, Hannah Milman, Todd English, Lord Wedgwood)
- [Places](${base}/places): every farm, bakery, museum, gallery, garden, and field-trip destination featured on Martha Stewart Living (e.g. Murray McMurray Hatchery, Balthazar Bakery, Peckerwood Gardens, Wave Hill, Shelburne Museum, Turkey Hill, Skylands)
- [Guest index](${base}/guests): every celebrity, chef, and figure who appeared on a Martha program (across all twelve shows)
- [Collections](${base}/collections): themed playlists mirrored from marthastewart.tv
- [Topics](${base}/topics): twenty curated topic indexes
- [Calendar](${base}/calendar): on-air anniversaries by year

## API

- ${base}/api/episodes — paginated JSON of all episodes with facets
- ${base}/api/episodes/compact — single gzipped payload of every episode, used by the mobile SPA
- ${base}/sitemap.xml — full URL index
- ${base}/robots.txt — crawler policy (open to all major AI bots)

## Provenance

Source data is in github.com/thetimechain/martha-archive. The episode set was
assembled from broadcast schedules, marthastewart.tv, network programming
records, and TheTVDB. Each episode page links back to its sources.

## License

The site is non-commercial and educational. Episode metadata is factual
information about broadcast programming. Photographs and video thumbnails
remain the property of their respective rights holders.
`;
  c.header("Content-Type", "text/plain; charset=utf-8");
  c.header("Cache-Control", "public, max-age=3600");
  return c.body(body);
});

// ── Compatibility aliases ──
sitemapRoute.get("/llms-full.txt", (c) => c.redirect("/llms.txt", 308));
sitemapRoute.get("/ai.txt", (c) => c.redirect("/llms.txt", 308));
