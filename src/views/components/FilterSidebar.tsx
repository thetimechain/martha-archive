import type { FC } from "hono/jsx";
import type { ArchiveFacets, Facet } from "../../db/pages/archive.js";
import { archiveHref, toggle, type ArchiveQuery } from "../../db/pages/archive-params.js";
import { GRADE_LABEL, type Grade } from "../../lib/honesty.js";

const TOPICS_SHOWN = 10;

type Option = Facet & { href: string; active: boolean };

const FilterList: FC<{ options: Option[] }> = ({ options }) => (
  <ul class="filters__list">
    {options.map((o) => (
      <li>
        <a href={o.href} rel="nofollow" aria-current={o.active ? "true" : undefined}>
          <span>{o.label}</span> <span class="count">{o.count.toLocaleString("en-US")}</span>
        </a>
      </li>
    ))}
  </ul>
);

const NumberGrid: FC<{ options: Option[] }> = ({ options }) => (
  <ul class="filters__numbers">
    {options.map((o) => (
      <li>
        <a href={o.href} rel="nofollow" aria-current={o.active ? "true" : undefined}>
          {o.label}
          <span class="visually-hidden">
            , {o.count} {o.count === 1 ? "episode" : "episodes"}
          </span>
        </a>
      </li>
    ))}
  </ul>
);

/** One element at every width: a closed disclosure on a phone, held open beside the list on a wide screen. */
export const FilterSidebar: FC<{ params: ArchiveQuery; facets: ArchiveFacets; active: number }> = ({ params: p, facets, active }) => {
  const shows = facets.shows.map((f) => ({ ...f, href: archiveHref(p, { show: toggle(p.show, f.value), season: undefined }), active: p.show.includes(f.value) }));
  const seasons = facets.seasons.map((f) => {
    const on = p.season === Number(f.value);
    return { ...f, href: archiveHref(p, { season: on ? undefined : Number(f.value) }), active: on };
  });
  const decades = new Map<string, Option[]>();
  for (const f of facets.years) {
    const on = p.year === Number(f.value);
    const decade = `${f.value.slice(0, 3)}0s`;
    decades.set(decade, [...(decades.get(decade) ?? []), { ...f, href: archiveHref(p, { year: on ? undefined : Number(f.value) }), active: on }]);
  }
  const topics = facets.topics.map((f) => ({
    ...f,
    href: archiveHref(p, { topic: toggle(p.topic, f.value) }),
    active: p.topic.some((t) => t.toLowerCase() === f.value),
  }));
  // Chosen topics stay in sight wherever they rank.
  topics.sort((a, b) => Number(b.active) - Number(a.active));
  const grades = facets.grades.map((f) => ({
    ...f,
    label: GRADE_LABEL[f.value as Grade] ?? f.label,
    href: archiveHref(p, { confidence: p.confidence === f.value ? undefined : (f.value as Grade) }),
    active: p.confidence === f.value,
  }));
  const rest = topics.slice(TOPICS_SHOWN);

  return (
    <details class="filters">
      <summary>Filters{active > 0 && ` (${active})`}</summary>
      <div class="filters__body">
        {shows.length > 0 && (
          <section>
            <h2>Show</h2>
            <FilterList options={shows} />
          </section>
        )}
        {seasons.length > 1 && (
          <section>
            <h2>Season</h2>
            <NumberGrid options={seasons} />
          </section>
        )}
        {decades.size > 0 && (
          <section>
            <h2>Year</h2>
            {[...decades].map(([decade, options]) => (
              <div class="filters__decade">
                <h3>{decade}</h3>
                <NumberGrid options={options} />
              </div>
            ))}
          </section>
        )}
        {topics.length > 0 && (
          <section>
            <h2>Topic</h2>
            <FilterList options={topics.slice(0, TOPICS_SHOWN)} />
            {rest.length > 0 && (
              <details class="filters__more">
                <summary>{rest.length} more topics</summary>
                <FilterList options={rest} />
              </details>
            )}
          </section>
        )}
        {grades.length > 0 && (
          <section>
            <h2>How well recorded</h2>
            <FilterList options={grades} />
            <p class="filters__help">
              <a href="/gaps">What these mean</a>
            </p>
          </section>
        )}
      </div>
    </details>
  );
};
