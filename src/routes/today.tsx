import { Hono } from "hono";
import { Layout } from "../views/components/Layout.js";
import { PageHead } from "../views/components/Breadcrumbs.js";
import { EpisodeRow, type EpisodeCardData } from "../views/components/EpisodeCard.js";
import { episodesText } from "../views/components/Directory.js";
import { fetchDay, fetchDayCounts } from "../db/pages/calendar.js";
import { fetchLastImport, fetchRowCounts } from "../db/queries.js";
import { monthDayName, monthDaySlug, nearestDays, parseMonthDay, shiftMonthDay, todayInNewYork } from "../lib/month-day.js";
import { breadcrumbsJsonLd, canonical } from "../lib/seo.js";

export const todayRoute = new Hono();

todayRoute.get("/today", (c) => {
  // The answer changes every midnight, so nothing in between may keep it.
  c.header("Cache-Control", "no-cache");
  return c.redirect(`/today/${monthDaySlug(todayInNewYork())}`, 302);
});

todayRoute.get("/today/:md", async (c) => {
  const day = parseMonthDay(c.req.param("md"));
  if (!day) return c.notFound();
  const slug = monthDaySlug(day);
  if (slug !== c.req.param("md")) return c.redirect(`/today/${slug}`, 301);

  const [{ episodes, untitledYears }, dayCounts, lastImport, counts] = await Promise.all([
    fetchDay(day.month, day.day),
    fetchDayCounts(),
    fetchLastImport(),
    fetchRowCounts(),
  ]);
  const name = monthDayName(day);
  const years = new Map<number, EpisodeCardData[]>();
  for (const e of episodes) years.set(e.airYear!, [...(years.get(e.airYear!) ?? []), e]);
  const near = episodes.length ? [] : nearestDays(day, (s) => dayCounts.has(s));
  const [previous, next] = [shiftMonthDay(day, -1), shiftMonthDay(day, 1)];

  return c.html(
    <Layout
      title={`On this day, ${name}`}
      section="calendar"
      styles={["hubs"]}
      description={
        episodes.length
          ? `${episodesText(episodes.length)} of Martha Stewart's television shows dated ${name}, in ${[...years.keys()].reverse().join(", ")}.`
          : `No known episode in the archive is dated ${name}. The nearest days that have one are linked.`
      }
      canonical={canonical(`/today/${slug}`)}
      jsonLd={[
        breadcrumbsJsonLd([
          { name: "Archive", url: canonical("/") },
          { name: "Calendar", url: canonical("/calendar") },
          { name, url: canonical(`/today/${slug}`) },
        ]),
      ]}
      footerMeta={{ lastImport: lastImport?.finishedAt?.toISOString(), episodeCount: counts.episodes_titled ?? 0 }}
    >
      <div class="page">
        <PageHead
          crumbs={[{ label: "Calendar", href: "/calendar" }, { label: name }]}
          title={`On this day, ${name}`}
          meta={episodes.length ? `${episodesText(episodes.length)}, newest first` : undefined}
        />
        <nav class="cal-step" aria-label="Day">
          <a class="button button--quiet" href={`/today/${monthDaySlug(previous)}`} rel="prev">{monthDayName(previous)}</a>
          <a class="button button--quiet" href={`/today/${monthDaySlug(next)}`} rel="next">{monthDayName(next)}</a>
        </nav>

        {[...years].map(([year, list]) => (
          <section class="day-year" id={`y${year}`}>
            <h2>
              <a href={`/calendar/${year}`}>{year}</a>
            </h2>
            <ul class="ep-rows">
              {list.map((e) => (
                <EpisodeRow episode={e} />
              ))}
            </ul>
          </section>
        ))}

        {episodes.length === 0 && (
          <>
            <p>No known episode in the archive is dated {name}. These are the nearest days that have one.</p>
            <p class="button-row">
              {near.map((d) => (
                <a class="button" href={`/today/${monthDaySlug(d)}`}>
                  {monthDayName(d)}
                </a>
              ))}
            </p>
          </>
        )}

        {untitledYears.length > 0 && (
          <p class="entry-note entry-note--end">
            By its season calendar, The Martha Stewart Show was also broadcast on {name} in{" "}
            {new Intl.ListFormat("en-GB").format([...untitledYears].reverse().map(String))}. Those dates are inferred and the titles are
            not on record.
          </p>
        )}
        {episodes.some((e) => e.inferred) && (
          <p class="entry-note">
            A date marked as inferred is worked out from the program code, which gives the week and day of the season. No listing states it.
          </p>
        )}
        <p class="entry-note">Episodes on record only by month or by year are not on this page.</p>
      </div>
    </Layout>,
  );
});
