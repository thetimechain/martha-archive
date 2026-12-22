import { Hono } from "hono";
import { Layout } from "../views/components/Layout.js";
import { PageHead } from "../views/components/Breadcrumbs.js";
import { Appearances, DirectoryRow, Neighbours, SharedList, ShowLinks, episodesText } from "../views/components/Directory.js";
import { MERGED_PLACES, REMOVED_PLACES } from "../lib/merged-entities.js";
import { fetchDirectory, span, type Place } from "../db/pages/people.js";
import type { PlaceGroup } from "../db/pages/directory-text.js";
import { formatDate } from "../views/components/EpisodeCard.js";
import { fetchLastImport, fetchRowCounts } from "../db/queries.js";
import { breadcrumbsJsonLd, canonical } from "../lib/seo.js";
import { allCoords } from "../lib/places-geo.js";
import { env } from "../lib/env.js";
import { safeJsonForScriptTag } from "../lib/safe-json.js";

export const placesRoute = new Hono();

type ListedGroup = Exclude<PlaceGroup, "segments">;

const GROUPS: { key: ListedGroup; label: string; one: string }[] = [
  { key: "homes", label: "Homes", one: "Home" },
  { key: "farms", label: "Farms and nurseries", one: "Farm or nursery" },
  { key: "gardens", label: "Gardens, parks and zoos", one: "Garden or park" },
  { key: "museums", label: "Museums and historic houses", one: "Museum or historic house" },
  { key: "businesses", label: "Shops, restaurants and makers", one: "Shop, restaurant or maker" },
  { key: "towns", label: "Towns and landmarks", one: "Town or landmark" },
  { key: "events", label: "Events and organizations", one: "Event or organization" },
  { key: "other", label: "Other places", one: "Place" },
];

const isGroup = (value: string | undefined): value is ListedGroup => GROUPS.some((g) => g.key === value);

const Views = ({ current, kind }: { current: "list" | "map"; kind?: string }) => (
  <nav aria-label="View">
    <ul class="views">
      <li>
        <a href={kind ? `/places?kind=${kind}` : "/places"} aria-current={current === "list" ? "page" : undefined}>
          List
        </a>
      </li>
      <li>
        <a href={kind ? `/places/map?kind=${kind}` : "/places/map"} aria-current={current === "map" ? "page" : undefined}>
          Map
        </a>
      </li>
    </ul>
  </nav>
);

placesRoute.get("/places", async (c) => {
  const kind = c.req.query("kind");
  if (kind !== undefined && !isGroup(kind)) return c.redirect("/places", 302);
  const [directory, lastImport, counts] = await Promise.all([fetchDirectory(), fetchLastImport(), fetchRowCounts()]);
  const listed = directory.places.filter((p) => p.listed);
  const linked = listed.filter((p) => p.episodes.length > 0);
  const mentioned = listed.filter((p) => p.episodes.length === 0 && (!kind || p.group === kind));
  const countOf = (group: ListedGroup) => listed.filter((p) => p.group === group).length;
  const groups = GROUPS.map((g) => ({ ...g, places: linked.filter((p) => p.group === g.key) })).filter((g) => g.places.length > 0);
  const shown = kind ? groups.filter((g) => g.key === kind) : groups;
  const label = GROUPS.find((g) => g.key === kind)?.label;

  return c.html(
    <Layout
      title={label ? `Places: ${label}` : "Places"}
      section="places"
      styles={["hubs"]}
      description={`${listed.length} farms, gardens, museums, shops and towns connected with Martha Stewart's television shows, ${linked.length} of them with a list of episodes.`}
      canonical={canonical("/places")}
      jsonLd={[
        breadcrumbsJsonLd([
          { name: "Archive", url: canonical("/") },
          { name: "Places", url: canonical("/places") },
        ]),
      ]}
      footerMeta={{ lastImport: lastImport?.finishedAt?.toISOString(), episodeCount: counts.episodes_titled ?? 0 }}
    >
      <div class="page" data-directory>
        <PageHead
          title="Places"
          lede={`${listed.length} farms, gardens, museums, shops and towns, ${linked.length} of them with the episodes that name them.`}
        />
        <div class="dir-switch">
          <Views current="list" kind={kind} />
          <div class="dir-find" data-directory-find hidden>
            <label for="find-name">Find a place</label>
            <input type="search" id="find-name" autocomplete="off" spellcheck={false} />
            <p class="dir-find__status" role="status"></p>
          </div>
        </div>
        <nav aria-label="Kind of place">
          <ul class="chips chips--scroll">
            <li>
              <a class="chip" href="/places" aria-current={kind ? undefined : "true"}>
                All <span class="count">{listed.length}</span>
              </a>
            </li>
            {groups.map((g) => (
              <li>
                <a class="chip" href={`/places?kind=${g.key}`} aria-current={g.key === kind ? "true" : undefined}>
                  {g.label} <span class="count">{countOf(g.key)}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>

        {shown.map((g, i) => (
          <details class="fold" open={!!kind || i < 2} id={g.key}>
            <summary>
              {g.label} <span class="count">{g.places.length}</span>
            </summary>
            <ul class="dir-rows">
              {g.places.map((p) => (
                <DirectoryRow entry={p} base="/places" showShows={false} />
              ))}
            </ul>
          </details>
        ))}
        {mentioned.length > 0 && (
          <details class="fold" id="mentioned" open={shown.length === 0}>
            <summary>
              Mentioned, no episode linked <span class="count">{mentioned.length}</span>
            </summary>
            <p class="block__note">The research connects these places with the shows. Their episodes have not been matched yet.</p>
            <ul class="dir-rows">
              {mentioned.map((p) => (
                <DirectoryRow entry={p} base="/places" />
              ))}
            </ul>
          </details>
        )}
        <p class="entry-note entry-note--end">
          The list leaves out field trips known only by a segment title. <a href="/episodes?q=field+trip">Search the episodes for field trips</a>.
        </p>
      </div>
      <script src="/static/scripts/directory-filter.js" defer></script>
    </Layout>,
  );
});

placesRoute.get("/places/map", async (c) => {
  const kind = c.req.query("kind");
  const [directory, lastImport, counts] = await Promise.all([fetchDirectory(), fetchLastImport(), fetchRowCounts()]);
  const coords = new Map<Place, [number, number, "town"?]>();
  for (const [slug, at] of Object.entries(allCoords())) {
    const place = directory.place(slug);
    if (place?.listed && !coords.has(place)) coords.set(place, at);
  }
  const points = [...coords].map(([p, [lat, lng, near]]) => ({
    slug: p.slug,
    name: p.name,
    group: p.group,
    kind: GROUPS.find((g) => g.key === p.group)?.one ?? "Place",
    role: p.role,
    count: p.episodes.length,
    episodes: p.episodes.slice(0, 3).map((e) => ({
      id: e.id,
      title: e.title,
      meta: `${e.showName ?? ""} · ${formatDate(e.airDate, e.airYear, e.airPrecision)}`,
    })),
    lat,
    lng,
    town: near === "town",
  }));
  const listed = directory.places.filter((p) => p.listed);
  const groups = GROUPS.map((g) => ({
    ...g,
    n: listed.filter((p) => p.group === g.key).length,
    mapped: points.filter((p) => p.group === g.key).length,
  })).filter((g) => g.mapped > 0);
  const active = groups.some((g) => g.key === kind) ? kind : "all";
  const onMap = (label: string, n: number, mapped: number) => `${label}: ${mapped === n ? `all ${n}` : `${mapped} of ${n}`} on the map.`;

  return c.html(
    <Layout
      title="Map of places"
      section="places"
      styles={["hubs", "places-map"]}
      description={`A map of ${points.length} of the ${listed.length} farms, gardens, shops, museums and towns connected with Martha Stewart's television shows.`}
      canonical={canonical("/places/map")}
      jsonLd={[
        breadcrumbsJsonLd([
          { name: "Archive", url: canonical("/") },
          { name: "Places", url: canonical("/places") },
          { name: "Map", url: canonical("/places/map") },
        ]),
      ]}
      footerMeta={{ lastImport: lastImport?.finishedAt?.toISOString(), episodeCount: counts.episodes_titled ?? 0 }}
      head={
        <link rel="stylesheet" href="/static/vendor/leaflet/leaflet.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" />
      }
    >
      <div class="page atlas">
        <PageHead crumbs={[{ label: "Places", href: "/places" }, { label: "Map" }]} title="Map of places" />
        <div class="dir-switch">
          <Views current="map" kind={isGroup(kind) ? kind : undefined} />
          <div class="chips chips--scroll atlas-chips" role="group" aria-label="Kind of place" hidden>
            <button type="button" class="chip" data-group="all" aria-pressed={active === "all" ? "true" : "false"} data-status={onMap("All places", listed.length, points.length)}>
              All <span class="count">{listed.length}</span>
            </button>
            {groups.map((g) => (
              <button type="button" class="chip" data-group={g.key} aria-pressed={active === g.key ? "true" : "false"} data-status={onMap(g.label, g.n, g.mapped)}>
                {g.label} <span class="count">{g.n}</span>
              </button>
            ))}
          </div>
        </div>
        <noscript>
          <p>
            The map needs JavaScript. The same places are in the <a href="/places">list</a>.
          </p>
        </noscript>
        <p class="atlas-status" role="status" hidden></p>
        <div class="atlas-frame" hidden>
          <div
            id="atlas-map"
            role="region"
            aria-label="Map"
            data-tile-url={env.MAP_TILE_URL}
            data-tile-attribution={env.MAP_TILE_ATTRIBUTION}
            data-tile-max-zoom={String(env.MAP_TILE_MAX_ZOOM)}
          ></div>
          <section id="atlas-panel" class="atlas-panel" aria-live="polite" aria-label="Chosen place">
            <p>
              Choose a pin to see the place and its episodes. The <a href="/places">list</a> has every place, on the map or not.
            </p>
          </section>
        </div>
        <script id="atlas-data" type="application/json" dangerouslySetInnerHTML={{ __html: safeJsonForScriptTag(points) }}></script>
        <script src="/static/vendor/leaflet/leaflet.js" integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" defer></script>
        <script src="/static/scripts/places-map.js" defer></script>
      </div>
    </Layout>,
  );
});

placesRoute.get("/places/:slug", async (c) => {
  const slug = c.req.param("slug");
  const [directory, lastImport, counts] = await Promise.all([fetchDirectory(), fetchLastImport(), fetchRowCounts()]);
  const place = directory.place(slug);
  if (!place) {
    const kept = Object.hasOwn(MERGED_PLACES, slug) ? directory.place(MERGED_PLACES[slug]!) : null;
    if (kept) return c.redirect(`/places/${kept.slug}`, 301);
    return REMOVED_PLACES.has(slug) ? c.redirect("/places", 301) : c.notFound();
  }
  if (place.slug !== slug) return c.redirect(`/places/${place.slug}`, 301);

  const listed = directory.places.filter((p) => p.listed);
  const at = listed.indexOf(place);
  const n = place.episodes.length;
  const when = span(place.episodes);
  const group = GROUPS.find((g) => g.key === place.group);

  return c.html(
    <Layout
      title={place.name}
      section="places"
      styles={["hubs"]}
      description={[
        place.role ? `${place.name}: ${place.role.replace(/…$/, "")}.` : `${place.name}.`,
        n ? `${episodesText(n)} in the archive${when ? `, ${when}` : ""}.` : "No episode is linked yet.",
      ].join(" ")}
      canonical={canonical(`/places/${place.slug}`)}
      noindex={!place.listed}
      jsonLd={[
        breadcrumbsJsonLd([
          { name: "Archive", url: canonical("/") },
          { name: "Places", url: canonical("/places") },
          { name: place.name, url: canonical(`/places/${place.slug}`) },
        ]),
      ]}
      footerMeta={{ lastImport: lastImport?.finishedAt?.toISOString(), episodeCount: counts.episodes_titled ?? 0 }}
    >
      <div class="page">
        <PageHead
          crumbs={[
            { label: "Places", href: "/places" },
            ...(group && place.listed ? [{ label: group.label, href: `/places?kind=${group.key}` }] : []),
            { label: place.name },
          ]}
          title={place.name}
          meta={place.bio ? undefined : (place.role ?? group?.one ?? "Field trip segment")}
        />
        <p class="entry-facts">
          {n > 0 ? (
            <>
              {episodesText(n)}
              {when && `, ${when}`}, on <ShowLinks shows={place.shows} />
            </>
          ) : (
            "No episode linked yet"
          )}
        </p>
        {place.bio && <p class="entry-bio">{place.bio}</p>}
        {n > 0 ? (
          <Appearances episodes={place.episodes} title="Episodes" />
        ) : (
          <section class="block">
            {place.derivedFrom ? (
              <>
                <p>The episode listings do not name {place.name}.</p>
                <p class="button-row">
                  <a class="button" href={`/people/${place.derivedFrom.slug}`}>
                    See episodes with {place.derivedFrom.name}
                  </a>
                </p>
              </>
            ) : (
              <>
                <p>The research connects {place.name} with the shows, but no episode has been matched yet.</p>
                <p class="button-row">
                  <a class="button" href={`/episodes?q=${encodeURIComponent(place.name)}`}>
                    Search the episodes for this name
                  </a>
                </p>
              </>
            )}
          </section>
        )}
        <SharedList items={directory.peopleWith(place)} base="/people" title="People named in the same episodes" />
        <SharedList items={directory.placesWith(place)} base="/places" title="Other places named in the same episodes" />
        <Neighbours previous={at < 0 ? undefined : listed[at - 1]} next={at < 0 ? undefined : listed[at + 1]} base="/places">
          <a href="/places">All places</a>
        </Neighbours>
      </div>
    </Layout>,
  );
});
