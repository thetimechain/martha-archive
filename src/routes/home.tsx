import { Hono } from "hono";
import type { FC } from "hono/jsx";
import { Layout } from "../views/components/Layout.js";
import { SearchForm } from "../views/components/Header.js";
import { EpisodeRow, formatDate, toCard } from "../views/components/EpisodeCard.js";
import { fetchLastImport, fetchShowCoverage, fetchShows } from "../db/queries.js";
import {
  fetchHomeCounts,
  fetchHomeEpisode,
  fetchHomeTopics,
  fetchOnThisDate,
  fetchOpeningEpisode,
  fetchTopPeople,
  fetchTopPlaces,
  type HomeName,
} from "../db/pages/archive.js";
import { canonical, websiteJsonLd } from "../lib/seo.js";

export const homeRoute = new Hono();

// Stands for Martha Stewart Living in the list of shows; the second is used on the day the first one leads.
const LIVING_EPISODES = ["martha-stewart-living-s02e04", "martha-stewart-living-s02e22"] as const;
const OPENING_TOPICS = ["christmas-episodes", "gardening-episodes", "cookies", "bread-recipes", "italian-cooking"];

const n = (x: number) => x.toLocaleString("en-US");
const plural = (x: number, one: string) => `${n(x)} ${x === 1 ? one : `${one}s`}`;

function today() {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date());
  const get = (type: string) => Number(parts.find((x) => x.type === type)!.value);
  const month = get("month");
  const day = get("day");
  return {
    month,
    day,
    year: get("year"),
    label: new Date(Date.UTC(2000, month - 1, day)).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" }),
    path: `/today/${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
  };
}

const Names: FC<{ names: HomeName[]; base: string }> = ({ names, base }) => (
  <ul class="link-grid">
    {names.map((x) => (
      <li>
        <a href={`${base}/${x.slug}`}>
          {x.name} <span class="count">{x.count}</span>
        </a>
      </li>
    ))}
  </ul>
);

homeRoute.get("/", async (c) => {
  const date = today();
  const [counts, onThisDate, lead, roses, garden, shows, coverage, topics, people, places, lastImport] = await Promise.all([
    fetchHomeCounts(),
    fetchOnThisDate(date.month, date.day),
    fetchOpeningEpisode(date.month, date.day, date.year),
    fetchHomeEpisode(LIVING_EPISODES[0]),
    fetchHomeEpisode(LIVING_EPISODES[1]),
    fetchShows(),
    fetchShowCoverage(),
    fetchHomeTopics(12, OPENING_TOPICS),
    fetchTopPeople(8),
    fetchTopPlaces(8),
    fetchLastImport(),
  ]);

  const anniversary = onThisDate.some((e) => e.id === lead?.id);
  const others = onThisDate.filter((e) => e.id !== lead?.id).slice(0, 4);
  const living = roses?.id === lead?.id ? garden : roses;
  const byEpisodes = shows
    .map((s) => ({ ...s, titled: coverage.get(s.slug)?.titled ?? 0 }))
    .sort((a, b) => b.titled - a.titled);
  const summary = `${n(counts.titled)} titled episodes from ${counts.shows} shows, ${counts.first} to ${counts.last}`;

  return c.html(
    <Layout
      title="Martha: An Archive"
      description={`${summary}: a fan-made archive of Martha Stewart on television, with air dates, guests and places.`}
      canonical={canonical("/")}
      jsonLd={[websiteJsonLd()]}
      styles={["home"]}
      footerMeta={{ lastImport: lastImport?.finishedAt?.toISOString(), episodeCount: counts.titled }}
    >
      <div class="page home">
        <section class="opening" aria-labelledby="opening">
          <div class="opening__text">
            <h1 id="opening">Martha Stewart on television, episode by episode</h1>
            <p class="opening__lede">{summary}. Look by guest, by place or by dish.</p>
            <SearchForm id="home-q" class="opening__search" placeholder="A dish, a guest, a place" />
            <ul class="chips" aria-label="Topics to begin with">
              {topics.chosen.map((t) => (
                <li>
                  <a class="chip" href={`/topics/${t.slug}`}>
                    {t.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
          {lead && (
            <figure class="opening__photo">
              <a href={`/episodes/${lead.id}`}>
                <img src={lead.photo_url!} alt="" width={640} height={360} fetchpriority="high" />
                <figcaption>
                  <span class="opening__title">{lead.title}</span>
                  <span>
                    {anniversary ? `On this day in ${lead.air_year}` : formatDate(lead.air_date, lead.air_year, lead.air_precision)}, {lead.show_name}
                  </span>
                </figcaption>
              </a>
            </figure>
          )}
        </section>

        {others.length > 0 && (
          <section class="block" aria-labelledby="on-this-day">
            <div class="block__head">
              <h2 id="on-this-day">
                {anniversary ? "Also on" : "On"} {date.label}
              </h2>
              <a href={date.path}>All episodes from {date.label}</a>
            </div>
            <ul class="ep-rows home-today">
              {others.map((e) => (
                <EpisodeRow episode={toCard(e)} />
              ))}
            </ul>
          </section>
        )}

        <section class="block" aria-labelledby="shows">
          <div class="block__head">
            <h2 id="shows">The shows</h2>
            <a href="/shows">All shows</a>
          </div>
          <ul class="home-shows">
            {byEpisodes.map((s) => {
              const photo = s.slug === "martha-stewart-living" ? living?.photo_url : null;
              return (
                <li data-show={s.slug} class={photo ? "home-shows__lead" : undefined}>
                  <a href={`/shows/${s.slug}`}>
                    {photo && <img src={photo} alt="" width={640} height={360} loading="lazy" decoding="async" />}
                    <span class="home-shows__text">
                      <span class="home-shows__name">{s.name}</span>
                      <span class="home-shows__meta">{s.yearsLabel}</span>
                      <span class="home-shows__meta">{plural(s.titled, "titled episode")}</span>
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </section>

        <section class="block" aria-labelledby="topics">
          <div class="block__head">
            <h2 id="topics">Topics</h2>
            <a href="/topics">All topics</a>
          </div>
          <ul class="link-grid home-topics">
            {topics.top.map((t) => (
              <li>
                <a href={`/topics/${t.slug}`}>
                  {t.label} <span class="count">{plural(t.episodes.length, "episode")}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>

        <div class="home-names">
          <section class="block" aria-labelledby="people">
            <div class="block__head">
              <h2 id="people">People</h2>
              <a href="/people">All people</a>
            </div>
            <Names names={people} base="/people" />
          </section>
          <section class="block" aria-labelledby="places">
            <div class="block__head">
              <h2 id="places">Places</h2>
              <a href="/places">All places</a>
            </div>
            <Names names={places} base="/places" />
          </section>
        </div>
      </div>
    </Layout>,
  );
});
