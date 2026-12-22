import { Hono } from "hono";
import { Layout } from "../views/components/Layout.js";
import { PageHead } from "../views/components/Breadcrumbs.js";
import { Bars } from "../views/components/Bars.js";
import { episodesText } from "../views/components/Directory.js";
import { formatDate, type EpisodeCardData } from "../views/components/EpisodeCard.js";
import { fetchFacts } from "../db/pages/info.js";
import { fetchShowSummaries, tally } from "../db/pages/browse.js";
import { fetchLastImport, fetchRowCounts } from "../db/queries.js";
import { longDate } from "../lib/honesty.js";
import { monthDayName, parseMonthDay } from "../lib/month-day.js";
import { breadcrumbsJsonLd, canonical } from "../lib/seo.js";

export const factsRoute = new Hono();

const list = new Intl.ListFormat("en-GB", { type: "conjunction" });
const n = (value: number) => value.toLocaleString("en-US");
const percent = (share: number) => `${Math.round(share * 100)}%`;
const top = <T extends { n: number }>(rows: T[]) => rows.reduce((a, b) => (b.n > a.n ? b : a));
const bottom = <T extends { n: number }>(rows: T[]) => rows.reduce((a, b) => (b.n < a.n ? b : a));
const dateOf = (e: EpisodeCardData) => formatDate(e.airDate, e.airYear, e.airPrecision);

factsRoute.get("/facts", async (c) => {
  const [f, shows, lastImport, counts] = await Promise.all([fetchFacts(), fetchShowSummaries(), fetchLastImport(), fetchRowCounts()]);
  const partly = shows.find((s) => s.untitled > 0);
  const [firstYear, lastYear] = [f.years[0]!.year, f.years[f.years.length - 1]!.year];
  const busiest = top(f.years);
  const decades = [...new Set(f.years.map((y) => Math.floor(y.year / 10) * 10))];
  // The two years before 1990 are too few for a column of their own.
  const columns = decades.filter((d) => d >= 1990).map((d) => ({ from: d === 1990 ? 0 : d, to: d + 9, label: d === 1990 ? "1980s and 1990s" : `${d}s` }));
  const [weekday, month, quiet] = [f.weekdays[0], top(f.months), bottom(f.months)];
  const [firstDay] = f.days;
  const longest = f.shows.filter((s) => s.slug !== "holiday-special").reduce((a, b) => (b.last - b.first > a.last - a.first ? b : a));

  return c.html(
    <Layout
      title="The numbers"
      styles={["info"]}
      description={`${n(f.titled)} episodes of ${f.shows.length} shows, ${firstYear} to ${lastYear}: the busiest year, the people credited most often, and what was covered when.`}
      canonical={canonical("/facts")}
      jsonLd={[
        breadcrumbsJsonLd([
          { name: "Archive", url: canonical("/") },
          { name: "The numbers", url: canonical("/facts") },
        ]),
      ]}
      footerMeta={{ lastImport: lastImport?.finishedAt?.toISOString(), episodeCount: counts.episodes_titled ?? 0 }}
    >
      <div class="page">
        <PageHead
          crumbs={[{ label: "Home", href: "/" }, { label: "The numbers" }]}
          title="The numbers"
          lede={`${n(f.titled)} episodes of ${f.shows.length} shows, ${firstYear} to ${lastYear}. Everything on this page is counted from the archive, which does not hold every episode that aired.`}
        />

        <section>
          <div class="block__head">
            <h2>Records</h2>
            <p class="block__note">Days and months count only episodes with a known broadcast day</p>
          </div>
          <dl class="records">
            {f.first && (
              <Record term="Earliest on record">
                <a href={`/episodes/${f.first.id}`}>{f.first.title}</a>, {dateOf(f.first)}
              </Record>
            )}
            {f.last && (
              <Record term="Latest on record">
                <a href={`/episodes/${f.last.id}`}>{f.last.title}</a> on {f.last.showName}, {dateOf(f.last)}
              </Record>
            )}
            <Record term="Year with the most episodes">
              <a href={`/calendar/${busiest.year}`}>{busiest.year}</a>, with {episodesText(busiest.n)}
            </Record>
            <Record term="Series spanning the most years">
              <a href={`/shows/${longest.slug}`}>{longest.name}</a>, {longest.first} to {longest.last}
            </Record>
            <Record term="Busiest month">
              {month.key}, with {episodesText(month.n)} over the years. {quiet.key} is the quietest, with {n(quiet.n)}
            </Record>
            {weekday && (
              <Record term="Most common weekday">
                {weekday.key}, with {episodesText(weekday.n)}
              </Record>
            )}
            {firstDay && (
              <Record term={f.days.length > 1 ? "Fullest days of the year" : "Fullest day of the year"}>
                {f.days.map((d, i) => (
                  <>
                    {i > 0 && (i === f.days.length - 1 ? " and " : ", ")}
                    <a href={`/today/${d.key}`}>{monthDayName(parseMonthDay(d.key)!)}</a>
                  </>
                ))}
                , {f.days.length > 1 ? "each " : ""}with {episodesText(firstDay.n)} across the years
              </Record>
            )}
            {f.releases && f.releases.n > 1 && (
              <Record term="Most in one day">
                {n(f.releases.n)} episodes of {f.releases.show}, first on {longDate(f.releases.iso)}
              </Record>
            )}
            {f.mostGuests && (
              <Record term="Most guests listed">
                <a href={`/episodes/${f.mostGuests.episode.id}`}>{f.mostGuests.episode.title}</a> on {f.mostGuests.episode.showName}, with {f.mostGuests.n}
              </Record>
            )}
            {f.mostRecipes && (
              <Record term="Most recipes listed">
                <a href={`/episodes/${f.mostRecipes.episode.id}`}>{f.mostRecipes.episode.title}</a> on {f.mostRecipes.episode.showName}, with {f.mostRecipes.n}
              </Record>
            )}
            {f.recipes.n > 1 && (
              <Record term="Recipes listed most often" wide>
                {list.format(f.recipes.names)}, each in {episodesText(f.recipes.n)}
              </Record>
            )}
          </dl>
        </section>

        <section class="block">
          <div class="block__head">
            <h2>Episodes by year</h2>
            <p class="block__note">Episodes on record</p>
          </div>
          <div class="bars-grid bars-grid--years">
            {columns.map((col) => (
              <div>
                <h3>{col.label}</h3>
                <Bars
                  caption={`Episodes on record by year, ${col.label}`}
                  labelHead="Year"
                  valueHead="Episodes"
                  max={busiest.n}
                  bars={f.years.filter((y) => y.year >= col.from && y.year <= col.to).map((y) => ({ label: String(y.year), href: `/calendar/${y.year}`, value: y.n }))}
                />
              </div>
            ))}
          </div>
          {partly && (
            <p class="info-note">
              {partly.name}: {tally(partly)}. The other {n(partly.untitled)} are not counted here, because nothing is on record for them but an
              inferred date. <a href="/gaps">What we don't know yet</a>
            </p>
          )}
        </section>

        <section class="block">
          <div class="info-pair">
            <div>
              <div class="block__head">
                <h2>Most often credited</h2>
                <a href="/people">All people</a>
              </div>
              <Bars
                caption="People by number of episodes"
                labelHead="Name"
                valueHead="Episodes"
                bars={f.people.map((p) => ({ label: p.name, href: `/people/${p.slug}`, value: p.episodes.length }))}
              />
              <p class="info-note">The shows’ own hosts are left out.</p>
            </div>
            <div>
              <div class="block__head">
                <h2>Most covered topics</h2>
                <a href="/topics">All topics</a>
              </div>
              <Bars
                caption="Topics by number of episodes"
                labelHead="Topic"
                valueHead="Episodes"
                bars={f.topics.slice(0, 10).map((t) => ({ label: t.label, href: `/topics/${t.slug}`, value: t.episodes.length }))}
              />
            </div>
          </div>
          <p class="info-note">One episode can cover several topics, so the topics add up to more than the whole.</p>
        </section>

        <section class="block">
          <div class="block__head">
            <h2>Topics through the years</h2>
            <p class="block__note">Share of the episodes with a known subject</p>
          </div>
          <div class="bars-grid">
            {f.trends.map(({ topic, periods }) => (
              <div>
                <h3>
                  <a href={`/topics/${topic.slug}`}>{topic.label}</a>
                </h3>
                <Bars
                  caption={`${topic.label}: share of episodes by period`}
                  labelHead="Period"
                  valueHead="Share of episodes"
                  max={1}
                  bars={periods.map((p) => ({ label: p.label, value: p.share, text: percent(p.share), title: `${n(p.n)} of ${n(p.of)} episodes` }))}
                />
              </div>
            ))}
          </div>
        </section>

        <section class="block">
          <div class="block__head">
            <h2>The shows</h2>
            <a href="/shows">All shows</a>
          </div>
          <table class="info-table">
            <thead>
              <tr>
                <th scope="col">Show</th>
                <th scope="col">Years</th>
                <th scope="col" class="is-number">Episodes</th>
              </tr>
            </thead>
            <tbody>
              {f.shows.map((s) => (
                <tr>
                  <th scope="row">
                    <a href={`/shows/${s.slug}`}>{s.name}</a>
                  </th>
                  <td class="is-years">{s.first === s.last ? s.first : `${s.first} to ${s.last}`}</td>
                  <td class="is-number">{n(s.titled)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </Layout>,
  );
});

const Record = ({ term, wide, children }: { term: string; wide?: boolean; children?: any }) => (
  <div class={wide ? "is-wide" : undefined}>
    <dt>{term}</dt>
    <dd>{children}</dd>
  </div>
);
