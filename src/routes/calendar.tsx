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
  const { titled, untitled } = years[at]!;

  return c.html(
    <Layout
      title={`Calendar for ${year}`}
      section="calendar"
      styles={["hubs"]}
      description={
        titled
          ? `${episodesText(titled)} of Martha Stewart's television shows from ${year}, by broadcast day: ${list.format(view.shows.map((s) => s.name))}.`
          : `${untitled} broadcast days of The Martha Stewart Show in ${year}, placed by its season calendar.`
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
          {onThisDay.episodes.length ? `${episodesText(onThisDay.episodes.length)} across the years` : "no known episode in any year"}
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
          No known episode in the archive is dated {monthDayName(today)}. The nearest days are{" "}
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
          <p>{d}s</p>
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

export const YearView: FC<{ year: number; view: CalendarYear; heading: "h2" | "h3" }> = ({ year, view, heading: H }) => {
  const { days, untitled, monthOnly, undated, shows } = view;
  const months = MONTH_NAMES.map((name, i) => {
    const prefix = `${year}-${String(i + 1).padStart(2, "0")}`;
    const titled = [...days].filter(([iso]) => iso.startsWith(prefix));
    return {
      name,
      month: i + 1,
      titled,
      episodes: titled.reduce((n, [, eps]) => n + eps.length, 0),
      untitled: [...untitled].filter((iso) => iso.startsWith(prefix)).length,
      noDay: monthOnly.get(i + 1) ?? [],
    };
  });
  const full = months.filter((m) => m.episodes || m.untitled || m.noDay.length);
  const empty = months.filter((m) => !m.episodes && !m.untitled && !m.noDay.length);
  const placed = [...days.values()].flat();
  const guessed = placed.filter((e) => e.inferred).length;
  const summary = [
    placed.length > guessed ? `${episodesText(placed.length - guessed)} with a known broadcast day` : "",
    guessed ? `${guessed} with an inferred day` : "",
    monthOnly.size ? `${[...monthOnly.values()].flat().length} with only the month on record` : "",
    undated.length ? `${undated.length.toLocaleString("en-US")} with only the year on record` : "",
    untitled.size ? `${untitled.size} ${untitled.size === 1 ? "broadcast" : "broadcasts"} without a title` : "",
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
          {(guessed > 0 || untitled.size > 0) && (
            <li>
              <span class="cal-key__swatch cal-key__swatch--inferred" aria-hidden="true"></span>
              Date inferred
            </li>
          )}
        </ul>
      )}
      {untitled.size > 0 && (
        <p class="cal-note">
          Outlined days are broadcasts of The Martha Stewart Show placed by its season calendar. The dates are inferred and the titles
          are not on record. <a href="/gaps">What we don't know yet</a>
        </p>
      )}
      {guessed > 0 && (
        <p class="cal-note">
          Days outlined in a show's color link to a program whose date is inferred from its program code. No listing states the day.
        </p>
      )}
      <div class="cal-months">
        {full.map((m) => (
          <section class="cal-month">
            <H>{m.name}</H>
            {(m.episodes > 0 || m.untitled > 0) && <Month year={year} month={m.month} name={m.name} view={view} />}
            {m.episodes > 0 && (
              <details class="more cal-titles">
                <summary>{episodesText(m.episodes)}</summary>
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
            {m.noDay.length > 0 && (
              <div class="cal-noday">
                <p>Day not recorded</p>
                <ul>
                  {m.noDay.map((e) => (
                    <li>
                      <a href={`/episodes/${e.id}`}>{e.title}</a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        ))}
      </div>
      {full.length > 0 && empty.length > 0 && (
        <p class="cal-empty">No broadcast is on record in {list.format(empty.map((m) => m.name))}.</p>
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
                const guess = eps.every((e) => e.inferred);
                const label = `${eps.length === 1 ? eps[0]!.title : `${eps.length} episodes`}${guess ? ", date inferred" : ""}`;
                const href = eps.length === 1 ? `/episodes/${eps[0]!.id}` : `/today/${cell.iso.slice(5)}#y${year}`;
                return (
                  <td data-show={eps[0]!.showSlug ?? undefined} class={guess ? "is-titled is-guess" : "is-titled"}>
                    <a href={href} title={label} aria-label={`${name} ${cell.day}: ${label}`} data-count={eps.length > 1 ? String(eps.length) : undefined}>
                      {cell.day}
                    </a>
                  </td>
                );
              }
              return view.untitled.has(cell.iso) ? (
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
