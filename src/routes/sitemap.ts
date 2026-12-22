import { Hono } from "hono";
import { sql } from "../db/client.js";
import { fetchDirectory } from "../db/pages/people.js";
import { fetchHomeCounts } from "../db/pages/archive.js";
import { fetchBrowse, fetchCollections, fetchShowSummaries, fetchTopicSlugs } from "../db/pages/browse.js";
import { fetchCalendarYearsAvailable, fetchLastImport, fetchShows } from "../db/queries.js";
import { siteHost } from "../lib/seo.js";

export const sitemapRoute = new Hono();

const PAGES = ["/", "/episodes", "/people", "/places", "/places/map", "/shows", "/topics", "/collections", "/facts", "/gaps", "/about/shorthand", "/design-system"];

/** Every page worth finding. Untitled placeholders and redirects are left out. */
sitemapRoute.get("/sitemap.xml", async (c) => {
  const base = siteHost();
  const [shows, years, lastImport, episodes, directory, topics, collections] = await Promise.all([
    fetchShows(),
    fetchCalendarYearsAvailable(),
    fetchLastImport(),
    sql<{ id: string }[]>`SELECT id FROM episodes WHERE NOT is_placeholder ORDER BY id`,
    fetchDirectory(),
    fetchTopicSlugs(),
    fetchCollections(),
  ]);
  const paths = [
    ...PAGES,
    ...topics.map((slug) => `/topics/${slug}`),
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

// A summary for language models, after llmstxt.org.
sitemapRoute.get("/llms.txt", async (c) => {
  const base = siteHost();
  const [shows, home, browse, lastImport] = await Promise.all([fetchShowSummaries(), fetchHomeCounts(), fetchBrowse(), fetchLastImport()]);
  const n = (count: number) => count.toLocaleString("en-US");
  const updated = lastImport?.finishedAt ? ` Last updated ${lastImport.finishedAt.toISOString().slice(0, 10)}.` : "";

  const body = `# Martha: An Archive

> A non-commercial index of Martha Stewart's television work: ${n(home.titled)}
> episodes from ${home.shows} shows, ${home.first} to ${home.last}, with their guests, recipes,
> subjects and sources.

Every page is plain HTML. Citation is welcome.${updated}

Each record is graded. "Confirmed" means two or more independent sources, "One listing"
means one, "Partial" means the details may be incomplete, and "Date inferred" means the
date was worked out and no listing states it. Untitled broadcasts are kept as entries, but
nothing is known about their content. Please do not cite them as episodes.

## Shows

${shows.map((s) => `- [${s.name}](${base}/shows/${s.slug})`).join("\n")}

## Topics

${browse.topics.map((t) => `- [${t.label}](${base}/topics/${t.slug}): ${n(t.episodes.length)} episodes`).join("\n")}

## Indexes

- [Episodes](${base}/episodes): search, and filter by show, season, year, topic and grade
- [People](${base}/people): guests, contributors, chefs and family
- [Places](${base}/places): gardens, shops, museums, farms and towns
- [Collections](${base}/collections): playlists from marthastewart.tv
- [Calendar](${base}/calendar): episodes by broadcast day
- [What is missing](${base}/gaps): what the archive does not know

## Data

- ${base}/api/episodes: JSON, by page, with the same filters as the episode list
- ${base}/api/episodes/compact: every episode in one JSON file
- ${base}/sitemap.xml: every page
- https://github.com/thetimechain/martha-archive: the source

Photographs belong to their owners.
`;
  c.header("Content-Type", "text/plain; charset=utf-8");
  c.header("Cache-Control", "public, max-age=3600");
  return c.body(body);
});

// ── Compatibility aliases ──
sitemapRoute.get("/llms-full.txt", (c) => c.redirect("/llms.txt", 308));
sitemapRoute.get("/ai.txt", (c) => c.redirect("/llms.txt", 308));
