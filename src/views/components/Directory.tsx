import type { FC, PropsWithChildren } from "hono/jsx";
import { span, type Entry, type Shared } from "../../db/pages/people.js";
import { EpisodeCard, EpisodeRow, type EpisodeCardData } from "./EpisodeCard.js";

export const episodesText = (n: number) => `${n.toLocaleString("en-US")} episode${n === 1 ? "" : "s"}`;

const showsText = (shows: Entry["shows"]) =>
  shows.length > 2 ? `${shows[0]!.name} and ${shows.length - 1} other shows` : shows.map((s) => s.name).join(", ");

/** One compact line of a directory: name, who or what it is, on which shows, how often. */
export const DirectoryRow: FC<{ entry: Entry; base: string; showShows?: boolean }> = ({ entry: e, base, showShows = true }) => (
  <li class="dir-row" data-name={e.name.toLowerCase()}>
    <a href={`${base}/${e.slug}`}>
      <span class="dir-row__name">{e.name}</span>
      {e.episodes.length > 0 && (
        <span class="dir-row__count">
          {e.episodes.length}
          <span class="visually-hidden"> {e.episodes.length === 1 ? "episode" : "episodes"}</span>
        </span>
      )}
      {e.role && <span class="dir-row__role">{e.role}</span>}
      {showShows && e.shows.length > 0 && <span class="dir-row__shows">{showsText(e.shows)}</span>}
    </a>
  </li>
);

export const DirectoryCard: FC<{ entry: Entry; base: string }> = ({ entry: e, base }) => (
  <li class="dir-card">
    <a href={`${base}/${e.slug}`}>
      <h3>{e.name}</h3>
      {e.role && <p class="dir-card__role">{e.role}</p>}
      <p class="dir-card__meta">
        <strong>{episodesText(e.episodes.length)}</strong>
        <span>{span(e.episodes)}</span>
      </p>
    </a>
  </li>
);

/** Links to the shows whose episodes name an entry. */
export const ShowLinks: FC<{ shows: Entry["shows"] }> = ({ shows }) => (
  <>
    {shows.map((s, i) => (
      <>
        {i > 0 && ", "}
        <a href={`/shows/${s.slug}`}>{s.name}</a>
      </>
    ))}
  </>
);

/** Says so when a credit rests on the record alone, with no segment to judge it by. */
export const CreditNote: FC<{ entry: Entry }> = ({ entry: e }) =>
  e.unexplained === 0 ? null : (
    <p class="entry-note">
      {e.unexplained === e.episodes.length ? (e.unexplained === 1 ? "The record credits" : "The records credit") : `In ${episodesText(e.unexplained)} the record credits`}{" "}
      {e.name} without naming the segment.
    </p>
  );

const FIRST = 12;

/** Newest first: a dozen cards, then every other episode as rows behind one disclosure. */
export const Appearances: FC<{ episodes: EpisodeCardData[]; title: string }> = ({ episodes, title }) => {
  const rest = episodes.slice(FIRST);
  return (
    <section class="block">
      <div class="block__head">
        <h2>{title}</h2>
        {episodes.length > 1 && <p class="block__note">Newest first</p>}
      </div>
      <div class="ep-grid">
        {episodes.slice(0, FIRST).map((e) => (
          <EpisodeCard episode={e} />
        ))}
      </div>
      {rest.length > 0 && (
        <details class="more">
          <summary>{rest.length === 1 ? "Show 1 more episode" : `Show ${rest.length} more episodes`}</summary>
          <ul class="ep-rows">
            {rest.map((e) => (
              <EpisodeRow episode={e} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
};

/** Who or what else is in the same episodes. */
export const SharedList: FC<{ items: Shared[]; base: string; title: string }> = ({ items, base, title }) =>
  items.length === 0 ? null : (
    <section class="block">
      <div class="block__head">
        <h2>{title}</h2>
        <p class="block__note">Episodes in common</p>
      </div>
      <ul class="link-grid">
        {items.slice(0, 12).map(({ entry, shared }) => (
          <li>
            <a href={`${base}/${entry.slug}`}>
              {entry.name} <span class="count">{shared}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );

export const Neighbours: FC<PropsWithChildren<{ previous?: Entry; next?: Entry; base: string }>> = ({ previous, next, base, children }) => (
  <nav class="neighbours" aria-label="More in this directory">
    {previous ? (
      <a href={`${base}/${previous.slug}`} rel="prev">
        <span>Previous</span> {previous.name}
      </a>
    ) : (
      <span></span>
    )}
    <span class="neighbours__all">{children}</span>
    {next ? (
      <a href={`${base}/${next.slug}`} rel="next">
        <span>Next</span> {next.name}
      </a>
    ) : (
      <span></span>
    )}
  </nav>
);
