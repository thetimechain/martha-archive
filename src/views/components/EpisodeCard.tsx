import type { FC } from "hono/jsx";

export type EpisodeCardData = {
  id: string;
  showSlug?: string | null;
  showName: string | null | undefined;
  title: string;
  airDate: string | null | undefined;
  airYear: number | null | undefined;
  airPrecision: string | null | undefined;
  inferred?: boolean;
  photoUrl?: string | null;
  /** One line under the title, e.g. why this episode is listed. */
  note?: string | null;
};

/** Accepts any row carrying the snake_case episode columns. */
export function toCard(e: any, note?: string | null): EpisodeCardData {
  return {
    id: e.id ?? e.episode_id,
    showSlug: e.show_slug ?? e.showSlug ?? null,
    showName: e.show_name ?? e.showName ?? null,
    title: e.title,
    airDate: e.air_date ?? e.airDate ?? null,
    airYear: e.air_year ?? e.airYear ?? null,
    airPrecision: e.air_precision ?? e.airPrecision ?? null,
    inferred: e.grade ? e.grade === "inferred" : !!(e.is_placeholder ?? e.isPlaceholder),
    photoUrl: e.photo_url ?? e.photoUrl ?? null,
    note: note ?? null,
  };
}

export function formatDate(airDate: string | null | undefined, airYear: number | null | undefined, precision: string | null | undefined): string {
  if ((precision === "day" || precision === "month") && airDate) {
    const d = new Date(`${String(airDate).slice(0, 10)}T00:00:00Z`);
    if (!Number.isNaN(d.valueOf())) {
      return d.toLocaleDateString("en-US", { year: "numeric", month: "long", ...(precision === "day" && { day: "numeric" as const }), timeZone: "UTC" });
    }
  }
  return airYear ? String(airYear) : "Date unknown";
}

function dateLine(e: EpisodeCardData) {
  return `${formatDate(e.airDate, e.airYear, e.airPrecision)}${e.inferred ? ", inferred" : ""}`;
}

/** Card for a grid. Without a photo it is a typographic card in the show's color, never a stand-in picture. */
export const EpisodeCard: FC<{ episode: EpisodeCardData; showName?: boolean; badge?: string; eager?: boolean }> = ({
  episode: e,
  showName = true,
  badge,
  eager,
}) => (
  <article class={`ep-card${e.photoUrl ? "" : " ep-card--type"}`} data-show={e.showSlug ?? undefined}>
    <a href={`/episodes/${e.id}`}>
      {e.photoUrl && (
        <img class="ep-card__photo" src={e.photoUrl} alt="" width={640} height={360} loading={eager ? "eager" : "lazy"} decoding="async" />
      )}
      {badge && <p class="ep-card__badge">{badge}</p>}
      <h3 class="ep-card__title">{e.title}</h3>
      <p class="ep-card__meta">
        {showName && e.showName && <span>{e.showName}</span>}
        <span>{dateLine(e)}</span>
      </p>
      {e.note && <p class="ep-card__note">{e.note}</p>}
    </a>
  </article>
);

/** Compact row for long lists and phones. */
export const EpisodeRow: FC<{ episode: EpisodeCardData; showName?: boolean }> = ({ episode: e, showName = true }) => (
  <li class="ep-row" data-show={e.showSlug ?? undefined}>
    <a href={`/episodes/${e.id}`}>
      {e.photoUrl ? (
        <img class="ep-row__photo" src={e.photoUrl} alt="" width={160} height={90} loading="lazy" decoding="async" />
      ) : (
        <span class="ep-row__photo ep-row__photo--none" aria-hidden="true"></span>
      )}
      <span class="ep-row__body">
        <span class="ep-row__title">{e.title}</span>
        <span class="ep-row__meta">
          {showName && e.showName ? `${e.showName} · ` : ""}
          {dateLine(e)}
        </span>
        {e.note && <span class="ep-row__note">{e.note}</span>}
      </span>
    </a>
  </li>
);

/** Cards when the set has photos, rows when it has none. */
export const EpisodeList: FC<{ episodes: EpisodeCardData[]; showName?: boolean }> = ({ episodes, showName }) =>
  episodes.some((e) => e.photoUrl) ? (
    <div class="ep-grid">
      {episodes.map((e) => (
        <EpisodeCard episode={e} showName={showName} />
      ))}
    </div>
  ) : (
    <ul class="ep-rows">
      {episodes.map((e) => (
        <EpisodeRow episode={e} showName={showName} />
      ))}
    </ul>
  );
