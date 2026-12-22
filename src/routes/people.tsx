import { Hono } from "hono";
import { Layout } from "../views/components/Layout.js";
import { PageHead } from "../views/components/Breadcrumbs.js";
import { Appearances, DirectoryCard, DirectoryRow, Neighbours, SharedList, ShowLinks, episodesText } from "../views/components/Directory.js";
import { REMOVED_PEOPLE } from "../lib/merged-entities.js";
import { fetchDirectory, span, type Person } from "../db/pages/people.js";
import { letterOf } from "../db/pages/directory-text.js";
import { fetchLastImport, fetchRowCounts } from "../db/queries.js";
import { breadcrumbsJsonLd, canonical, itemListJsonLd } from "../lib/seo.js";

export const peopleRoute = new Hono();

peopleRoute.get("/people", async (c) => {
  const [directory, lastImport, counts] = await Promise.all([fetchDirectory(), fetchLastImport(), fetchRowCounts()]);
  const onScreen = directory.people.filter((p) => p.episodes.length > 0);
  const mentioned = directory.people.filter((p) => p.episodes.length === 0);
  const frequent = onScreen
    .filter((p) => !p.tentative)
    .sort((a, b) => b.episodes.length - a.episodes.length)
    .slice(0, 8);

  const letters = new Map<string, Person[]>();
  for (const p of onScreen) letters.set(letterOf(p.name), [...(letters.get(letterOf(p.name)) ?? []), p]);

  return c.html(
    <Layout
      title="People"
      section="people"
      styles={["hubs"]}
      description={`${onScreen.length} guests, chefs, contributors and family members named in the records of Martha Stewart's television shows, each with a list of episodes.`}
      canonical={canonical("/people")}
      jsonLd={[
        breadcrumbsJsonLd([
          { name: "Archive", url: canonical("/") },
          { name: "People", url: canonical("/people") },
        ]),
        itemListJsonLd({
          url: canonical("/people"),
          name: "People",
          items: frequent.map((p) => ({ name: p.name, url: canonical(`/people/${p.slug}`) })),
        }),
      ]}
      footerMeta={{ lastImport: lastImport?.finishedAt?.toISOString(), episodeCount: counts.episodes_titled ?? 0 }}
    >
      <div class="page">
        <PageHead
          title="People"
          lede={`${onScreen.length} guests, chefs, contributors and family members, each with the episodes that name them.`}
        />

        <section>
          <h2 class="section-title">Most often credited</h2>
          <ul class="dir-cards">
            {frequent.map((p) => (
              <DirectoryCard entry={p} base="/people" />
            ))}
          </ul>
        </section>

        <section class="block" data-directory>
          <div class="block__head">
            <h2 id="all">A to Z</h2>
            <p class="block__note">By first name</p>
          </div>
          <div class="dir-tools">
            <nav class="letters" aria-label="Jump to a letter">
              {[...letters.keys()].map((l) => (
                <a href={`#${letterId(l)}`}>{l}</a>
              ))}
            </nav>
            <div class="dir-find" data-directory-find hidden>
              <label for="find-name">Find a name</label>
              <input type="search" id="find-name" autocomplete="off" spellcheck={false} />
              <p class="dir-find__status" role="status"></p>
            </div>
          </div>
          {[...letters].map(([letter, list]) => (
            <section class="dir-letter" id={letterId(letter)}>
              <h3>{letter}</h3>
              <ul class="dir-rows">
                {list.map((p) => (
                  <DirectoryRow entry={p} base="/people" />
                ))}
              </ul>
            </section>
          ))}
          {mentioned.length > 0 && (
            <section class="dir-letter dir-letter--wide" id="mentioned">
              <h3>Mentioned, no episode linked</h3>
              <p class="block__note">
                The research names these {mentioned.length} people in connection with the shows. Their episodes have not been matched yet.
              </p>
              <ul class="dir-rows">
                {mentioned.map((p) => (
                  <DirectoryRow entry={p} base="/people" />
                ))}
              </ul>
            </section>
          )}
        </section>
      </div>
      <script src="/static/scripts/directory-filter.js" defer></script>
    </Layout>,
  );
});

const letterId = (letter: string) => (letter === "0–9" ? "digits" : `letter-${letter.toLowerCase()}`);

peopleRoute.get("/people/:slug", async (c) => {
  const slug = c.req.param("slug");
  const [directory, lastImport, counts] = await Promise.all([fetchDirectory(), fetchLastImport(), fetchRowCounts()]);
  const person = directory.person(slug);
  if (!person) return REMOVED_PEOPLE.has(slug) ? c.redirect("/people", 301) : c.notFound();
  if (person.slug !== slug) return c.redirect(`/people/${person.slug}`, 301);

  const at = directory.people.indexOf(person);
  const n = person.episodes.length;
  const when = span(person.episodes);

  return c.html(
    <Layout
      title={person.name}
      section="people"
      styles={["hubs"]}
      description={[
        person.role ? `${person.name}: ${person.role}.` : `${person.name}.`,
        n ? `${episodesText(n)} in the archive${when ? `, ${when}` : ""}.` : "No episode is linked yet.",
      ].join(" ")}
      canonical={canonical(`/people/${person.slug}`)}
      jsonLd={[
        breadcrumbsJsonLd([
          { name: "Archive", url: canonical("/") },
          { name: "People", url: canonical("/people") },
          { name: person.name, url: canonical(`/people/${person.slug}`) },
        ]),
      ]}
      footerMeta={{ lastImport: lastImport?.finishedAt?.toISOString(), episodeCount: counts.episodes_titled ?? 0 }}
    >
      <div class="page">
        <PageHead crumbs={[{ label: "People", href: "/people" }, { label: person.name }]} title={person.name} meta={person.role} />
        <p class="entry-facts">
          {n > 0 ? (
            <>
              {episodesText(n)}
              {when && `, ${when}`}, on <ShowLinks shows={person.shows} />
            </>
          ) : (
            "No episode linked yet"
          )}
        </p>
        {person.bio && <p class="entry-bio">{person.bio}</p>}
        {person.playlist && (
          <p class="entry-note">
            {person.playlist.credits === n ? "All" : person.playlist.credits} of these episodes are credited to {person.name} because marthastewart.tv
            files their videos under <a href={`/collections/${person.playlist.slug}`}>{person.playlist.name}</a>.
          </p>
        )}
        {person.coHost && (
          <p class="entry-note">
            Also co-host of <a href={`/shows/${person.coHost.slug}`}>{person.coHost.name}</a>. Those episodes are listed with the show.
          </p>
        )}
        {person.tentative && n > 0 && (
          <p class="entry-note">
            These episodes were matched by their subject. The listings do not always give the name, so a match may be wrong.
          </p>
        )}

        {n > 0 ? (
          <Appearances episodes={person.episodes} title="Episodes" />
        ) : (
          <section class="block">
            <p>The research names {person.name} in connection with the shows, but no episode has been matched yet.</p>
            <p class="button-row">
              <a class="button" href={`/episodes?q=${encodeURIComponent(person.name)}`}>
                Search the episodes for this name
              </a>
            </p>
          </section>
        )}
        <SharedList items={directory.peopleWith(person)} base="/people" title="Named in the same episodes" />
        <SharedList items={directory.placesWith(person)} base="/places" title="Places named in the same episodes" />
        <Neighbours previous={directory.people[at - 1]} next={directory.people[at + 1]} base="/people">
          <a href="/people">All people</a>
        </Neighbours>
      </div>
    </Layout>,
  );
});
