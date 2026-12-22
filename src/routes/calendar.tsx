import { Hono } from "hono";
import type { FC } from "hono/jsx";
import { Layout } from "../views/components/Layout.js";
import { PageHead } from "../views/components/Breadcrumbs.js";
import { EpisodeRow } from "../views/components/EpisodeCard.js";
import { episodesText } from "../views/components/Directory.js";
import { fetchDay, fetchDayCounts, fetchYear, fetchYears, type CalendarYear, type OnThisDay, type YearCount } from "../db/pages/calendar.js";
import { fetchLastImport, fetchRowCounts } from "../db/queries.js";
import { monthCells, MONTH_NAMES } from "../lib/calendar.js";
import { monthDayName, monthDaySlug, nearestDays, todayInNewYork, type MonthDay } from "../lib/month-day.js";
import { breadcrumbsJsonLd, canonical } from "../lib/seo.js";

export const calendarRoute = new Hono();

const WEEKDAYS = [["S", "Sunday"], ["M", "Monday"], ["T", "Tuesday"], ["W", "Wednesday"], ["T", "Thursday"], ["F", "Friday"], ["S", "Saturday"]] as const;
const list = new Intl.ListFormat("en-GB", { type: "conjunction" });

calendarRoute.get("/calendar", async (c) => {
  const today = todayInNewYork();
  const [years, onThisDay, dayCounts, lastImport, counts] = await Promise.all([
    fetchYears(),
    fetchDay(today.month, today.day),
    fetchDayCounts(),
    fetchLastImport(),
    fetchRowCounts(),
  ]);
  if (!years.length) return c.notFound();
  const { year } = years.reduce((best, y) => (y.dated > best.dated ? y : best));
  const view = await fetchYear(year);
  const [first, last] = [years[0]!.year, years[years.length - 1]!.year];

  return c.html(
    <Layout
      title="Calendar"
      section="calendar"
      styles={["hubs"]}
      description={`Broadcast days of Martha Stewart's television shows, ${first} to ${last}, year by year, with what aired on this day.`}
      canonical={canonical("/calendar")}
      jsonLd={[
        breadcrumbsJsonLd([
          { name: "Archive", url: canonical("/") },
          { name: "Calendar", url: canonical("/calendar") },
        ]),
      ]}
      footerMeta={{ lastImport: lastImport?.finishedAt?.toISOString(), episodeCount: counts.episodes_titled ?? 0 }}
    >
      <div class="page">
        <PageHead title="Calendar" lede={`When each show was broadcast, ${first} to ${last}.`} />
        <TodayPanel today={today} onThisDay={onThisDay} dayCounts={dayCounts} />
        <section class="block">
          <div class="block__head">
            <h2>Choose a year</h2>
          </div>
          <YearNav years={years} current={year} />
        </section>
        <section class="block" aria-labelledby="year">
          <div class="block__head">
            <h2 id="year">{year}</h2>
            <p class="block__note">The year with the most dated episodes</p>
          </div>
          <YearView year={year} view={view} heading="h3" />
        </section>
      </div>
    </Layout>,
  );
});

calendarRoute.get("/calendar/:year{[0-9]{4}}", async (c) => {
  const year = Number(c.req.param("year"));
  const today = todayInNewYork();
  const [years, view, onThisDay, lastImport, counts] = await Promise.all([
    fetchYears(),
    fetchYear(year),
    fetchDay(today.month, today.day),
    fetchLastImport(),
    fetchRowCounts(),
  ]);
  const at = years.findIndex((y) => y.year === year);
  if (at < 0) return c.notFound();
  const [previous, next] = [years[at - 1], years[at + 1]];
  const { titled, inferred } = years[at]!;

  return c.html(
    <Layout
      title={`Calendar for ${year}`}
      section="calendar"
      styles={["hubs"]}
      description={
        titled
          ? `${episodesText(titled)} of Martha Stewart's television shows from ${year}, by broadcast day: ${list.format(view.shows.map((s) => s.name))}.`
          : `${inferred} inferred broadcast days of The Martha Stewart Show in ${year}.`
      }
      canonical={canonical(`/calendar/${year}`)}
      jsonLd={[
        breadcrumbsJsonLd([
          { name: "Archive", url: canonical("/") },
          { name: "Calendar", url: canonical("/calendar") },
          { name: String(year), url: canonical(`/calendar/${year}`) },
        ]),
      ]}
      footerMeta={{ lastImport: lastImport?.finishedAt?.toISOString(), episodeCount: counts.episodes_titled ?? 0 }}
    >
      <div class="page">
        <PageHead crumbs={[{ label: "Calendar", href: "/calendar" }, { label: String(year) }]} title={String(year)} />
        <p class="cal-today">
          <a href={`/today/${monthDaySlug(today)}`}>On this day, {monthDayName(today)}</a>:{" "}
          {onThisDay.episodes.length ? `${episodesText(onThisDay.episodes.length)} across the years` : "no titled episode in any year"}
        </p>
        <div class="cal-step">
          {previous ? <a class="button button--quiet" href={`/calendar/${previous.year}`} rel="prev">{previous.year}</a> : <span></span>}
          <details class="more cal-choose">
            <summary>Choose another year</summary>
            <YearNav years={years} current={year} />
          </details>
          {next ? <a class="button button--quiet" href={`/calendar/${next.year}`} rel="next">{next.year}</a> : <span></span>}
        </div>
        <YearView year={year} view={view} heading="h2" />
      </div>
    </Layout>,
  );
});

const TodayPanel: FC<{ today: MonthDay; onThisDay: OnThisDay; dayCounts: Map<string, number> }> = ({ today, onThisDay, dayCounts }) => {
  const { episodes } = onThisDay;
  const near = nearestDays(today, (slug) => dayCounts.has(slug));
  return (
    <section class="cal-panel">
      <div class="block__head">
        <h2>On this day, {monthDayName(today)}</h2>
        {episodes.length > 0 && (
          <a href={`/today/${monthDaySlug(today)}`}>{episodes.length > 3 ? `All ${episodes.length} episodes` : "See the day"}</a>
        )}
      </div>
      {episodes.length > 0 ? (
        <ul class="ep-rows">
          {episodes.slice(0, 3).map((e) => (
            <EpisodeRow episode={e} />
          ))}
        </ul>
      ) : (
        <p>
          No episode with a title on record aired on {monthDayName(today)}. The nearest days are{" "}
          {near.map((d, i) => (
            <>
              {i > 0 && " and "}
              <a href={`/today/${monthDaySlug(d)}`}>{monthDayName(d)}</a>
            </>
          ))}
          .
        </p>
      )}
    </section>
  );
};

const YearNav: FC<{ years: YearCount[]; current: number }> = ({ years, current }) => {
  const decades = [...new Set(years.map((y) => Math.floor(y.year / 10) * 10))];
  return (
    <nav aria-label="Year" class="cal-years">
      {decades.map((d) => (
        <div class="cal-years__row">
          <h3>{d}s</h3>
          <ul>
            {years
              .filter((y) => y.year >= d && y.year < d + 10)
              .map((y) => (
                <li>
                  <a href={`/calendar/${y.year}`} aria-current={y.year === current ? "true" : undefined}>
                    {y.year}
                  </a>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </nav>
  );
};

const FIRST_UNDATED = 9;

const YearView: FC<{ year: number; view: CalendarYear; heading: "h2" | "h3" }> = ({ year, view, heading: H }) => {
  const { days, inferred, undated, shows } = view;
  const months = MONTH_NAMES.map((name, i) => {
    const prefix = `${year}-${String(i + 1).padStart(2, "0")}`;
    const titled = [...days].filter(([iso]) => iso.startsWith(prefix));
    return {
      name,
      month: i + 1,
      titled,
      episodes: titled.reduce((n, [, eps]) => n + eps.length, 0),
      inferred: [...inferred].filter((iso) => iso.startsWith(prefix)).length,
    };
  });
  const full = months.filter((m) => m.episodes || m.inferred);
  const empty = months.filter((m) => !m.episodes && !m.inferred);
  const dated = [...days.values()].reduce((n, eps) => n + eps.length, 0);
  const summary = [
    dated ? `${episodesText(dated)} with a title and a broadcast day` : "",
    undated.length ? `${undated.length.toLocaleString("en-US")} with only the year on record` : "",
    inferred.size ? `${inferred.size} inferred broadcast ${inferred.size === 1 ? "day" : "days"}` : "",
  ].filter(Boolean);

  return (
    <>
      <p class="cal-summary">{list.format(summary)}.</p>
      {full.length > 0 && (
        <ul class="cal-key" aria-label="Key">
          {shows
            .filter((s) => [...days.values()].some((eps) => eps.some((e) => e.showSlug === s.slug)))
            .map((s) => (
              <li data-show={s.slug}>
                <span class="cal-key__swatch" aria-hidden="true"></span>
                <a href={`/shows/${s.slug}`}>{s.name}</a>
              </li>
            ))}
          {inferred.size > 0 && (
            <li>
              <span class="cal-key__swatch cal-key__swatch--inferred" aria-hidden="true"></span>
              Inferred
            </li>
          )}
        </ul>
      )}
      {inferred.size > 0 && (
        <p class="cal-note">
          Outlined days are broadcasts of The Martha Stewart Show placed by its season calendar. The dates are inferred and the titles
          are not on record. <a href="/gaps">What we don't know yet</a>
        </p>
      )}
      <div class="cal-months">
        {full.map((m) => (
          <section class="cal-month">
            <H>{m.name}</H>
            <Month year={year} month={m.month} name={m.name} view={view} />
            {m.episodes > 0 && (
              <details class="more cal-titles">
                <summary>{m.episodes === 1 ? "1 title" : `${m.episodes} titles`}</summary>
                <ol>
                  {m.titled.map(([iso, eps]) =>
                    eps.map((e) => (
                      <li>
                        <span>{Number(iso.slice(8))}</span>
                        <a href={`/episodes/${e.id}`}>{e.title}</a>
                      </li>
                    )),
                  )}
                </ol>
              </details>
            )}
          </section>
        ))}
      </div>
      {full.length > 0 && empty.length > 0 && (
        <p class="cal-empty">No broadcast day is on record in {list.format(empty.map((m) => m.name))}.</p>
      )}
      {undated.length > 0 && (
        <section class="block">
          <div class="block__head">
            <H>Day not recorded</H>
            <p class="block__note">{episodesText(undated.length)} from {year}, with only the year on record</p>
          </div>
          <ul class="ep-rows">
            {undated.slice(0, FIRST_UNDATED).map((e) => (
              <EpisodeRow episode={e} />
            ))}
          </ul>
          {undated.length > FIRST_UNDATED && (
            <details class="more">
              <summary>Show {undated.length - FIRST_UNDATED} more</summary>
              <ul class="ep-rows">
                {undated.slice(FIRST_UNDATED).map((e) => (
                  <EpisodeRow episode={e} />
                ))}
              </ul>
            </details>
          )}
        </section>
      )}
    </>
  );
};

const Month: FC<{ year: number; month: number; name: string; view: CalendarYear }> = ({ year, month, name, view }) => {
  const cells = monthCells(year, month);
  const weeks = Array.from({ length: 6 }, (_, i) => cells.slice(i * 7, i * 7 + 7)).filter((w) => w.some((x) => x.kind === "day"));
  return (
    <table>
      <caption class="visually-hidden">
        {name} {year}
      </caption>
      <thead>
        <tr>
          {WEEKDAYS.map(([short, long]) => (
            <th scope="col" abbr={long}>
              {short}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {weeks.map((week) => (
          <tr>
            {week.map((cell) => {
              if (cell.kind === "pad") return <td></td>;
              const eps = view.days.get(cell.iso);
              if (eps?.length) {
                const label = eps.length === 1 ? eps[0]!.title : `${eps.length} episodes`;
                const href = eps.length === 1 ? `/episodes/${eps[0]!.id}` : `/today/${cell.iso.slice(5)}#y${year}`;
                return (
                  <td data-show={eps[0]!.showSlug ?? undefined} class="is-titled">
                    <a href={href} title={label} aria-label={`${name} ${cell.day}: ${label}`}>
                      {cell.day}
                      {eps.length > 1 && <small>{eps.length}</small>}
                    </a>
                  </td>
                );
              }
              return view.inferred.has(cell.iso) ? (
                <td class="is-inferred">
                  <span>
                    {cell.day}
                    <span class="visually-hidden">, inferred broadcast</span>
                  </span>
                </td>
              ) : (
                <td>{cell.day}</td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
};
