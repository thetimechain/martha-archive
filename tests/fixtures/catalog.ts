// Stands in for the marthastewart.tv catalog, which this repository does not hold.
// CI runs it on a fresh import so that photographs, collections, and links to people and places
// have something to show. Every text and address here was written for the tests.
import "dotenv/config";
import postgres from "postgres";
import { regrade } from "../../src/import/regrade.js";
import { MERGED_PLACES, REMOVED_PEOPLE, REMOVED_PLACES } from "../../src/lib/merged-entities.js";
import { MATCH } from "../../src/lib/rundown.js";

const url = new URL(process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL ?? "postgres://unset");
if (process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1"].includes(url.hostname)) {
  throw new Error(`The fixture runs only outside production, on a local database. This is ${url.hostname}.`);
}

const PHOTO = "/static/icons/icon-512.png";
const FIRST_VIDEO = 900_000_000; // far above any real video number

// The ids are real, and are matched in the full catalog in the same way, so one script can check both.
const VIDEOS = [
  { episode: "msl-s06e060", match: MATCH.airDate, rundown: "- Flowers for a tall vase\n- Wrapping a bouquet GT\n- Ask Martha" },
  { episode: "msl-s05e004", match: MATCH.airDate, rundown: "- Chocolate chips by hand\n- Drying hydrangeas Pt. 1\n- Drying hydrangeas Pt. 2" },
  { episode: "msl-s07e139", match: MATCH.airDateUnmatched, rundown: "- A rundown of some other program\n- Its second segment" },
  { episode: "msl-s07e020", match: MATCH.airDate, rundown: "- Okra for stamping\n- What parrots eat" },
  { episode: "msl-s07e122", match: MATCH.airDate, rundown: "- Plant of the Week - Soybeans\n- Folding a paper box\n- A visit to a pottery" },
];

// Programs known only from a video: ten weeks of them. "384V" is week 38, day 4, which gives an inferred date.
const VIDEO_ONLY = Array.from({ length: 50 }, (_, i) => {
  const [week, day] = [29 + Math.floor(i / 5), (i % 5) + 1];
  const airs = new Date(Date.UTC(2002, 4, 23 + (week - 38) * 7 + (day - 4)));
  return {
    id: `mst-msl9${week}${day}v`,
    title: `MSL Season 9 Episode ${week}${day}V`,
    episode_number: week * 10 + day,
    air_date: airs.toISOString().slice(0, 10),
    air_month: airs.getUTCMonth() + 1,
  };
});

// The front page opens with one of these, chosen by season.
const PICTURED = ["s01e04", "s02e12", "s03e07", "s03e24", "s04e01", "s04e18"].map((code) => `martha-stewart-living-${code}`);

const PETS = ["s05e209", "s06e123", "s06e135", "s06e186", "s06e208", "s06e215", "s07e002", "s07e004", "s07e010", "s07e014", "s07e017", "s07e019", "s07e020", "s07e023"].map(
  (code) => `msl-${code}`,
);

// People and places themselves come from data/marthastewart-tv/entities.json, by way of mst-persist-entities.
const LINKS: Record<string, string[]> = {
  "marc-morrone": PETS,
  "parrots-of-the-world": PETS.slice(0, 2),
  "mrs-kostyra": ["msl-s07e004", "msl-s07e010", "msl-s07e014"],
  "wave-hill": ["msl-s06e060", "msl-s05e004"],
  "peckerwood-gardens": ["msl-s07e020"],
  "turkey-hill": ["msl-s05e004", "martha-stewart-living-s01e04"],
  skylands: ["msl-s07e017"],
  "best-cellars": ["msl-s07e010"],
  "jonathan-adler": ["msl-s07e122"],
};

const PETKEEPING = "Petkeeping with Marc Morrone";
const CREDIT: Record<string, { source: string; context: string }> = {
  "marc-morrone": { source: "playlist-named", context: PETKEEPING },
};

const COLLECTIONS = [
  { slug: "fixture-flowers", name: "Flowers, a test list", videos: [0, 1] },
  { slug: "fixture-mixed", name: "Everything, a test list", videos: [0, 1, 2, 3, 4] },
  // Named for a person, so its name is the reason given for that person's credits.
  { slug: "petkeeping-with-marc-morrone", name: PETKEEPING, videos: [3] },
];

const sql = postgres(url.href, { max: 1 });
try {
  await sql.begin(async (tx) => {
    const real = await tx`SELECT id FROM episodes WHERE mst_vhx_id < ${FIRST_VIDEO} LIMIT 1`;
    if (real.length) throw new Error("This database holds the real catalog. Nothing was changed.");

    const update = async (id: string, columns: Record<string, string | number>) => {
      const { count } = await tx`UPDATE episodes SET ${tx(columns)} WHERE id = ${id}`;
      if (count !== 1) throw new Error(`No episode ${id}`);
    };
    const programs = VIDEO_ONLY.map((v, i) => ({
      ...v,
      show_slug: "martha-stewart-living",
      show_name: "Martha Stewart Living",
      season: 9,
      air_year: 2002,
      air_precision: "day",
      confidence: "inferred",
      single_source: true,
      provenance: "marthastewart-tv",
      photo_url: PHOTO,
      mst_vhx_id: FIRST_VIDEO + 100 + i,
      mst_match_score: `1.000:${MATCH.ownVideo}`,
      mst_canonical_url: `https://example.com/videos/${100 + i}`,
    }));
    await tx`INSERT INTO episodes ${tx(programs)} ON CONFLICT DO NOTHING`;
    for (const id of [...PICTURED, ...PETS]) await update(id, { photo_url: PHOTO });
    for (const [i, v] of VIDEOS.entries()) {
      await update(v.episode, {
        photo_url: PHOTO,
        mst_vhx_id: FIRST_VIDEO + i,
        mst_match_score: `1.000:${v.match}`,
        mst_canonical_url: `https://example.com/videos/${i}`,
        mst_duration_seconds: 42 * 60,
      });
    }

    const lists = COLLECTIONS.map(({ slug, name, videos }, i) => ({ slug, name, items_count: videos.length, sort_order: i }));
    await tx`INSERT INTO mst_collections ${tx(lists)} ON CONFLICT DO NOTHING`;
    const items = COLLECTIONS.flatMap(({ slug, videos }) =>
      videos.map((v, position) => ({
        collection_slug: slug,
        vhx_id: FIRST_VIDEO + v,
        episode_id: VIDEOS[v]!.episode,
        position,
        title: `Test video ${v + 1}`,
        description: VIDEOS[v]!.rundown,
        photo_url: PHOTO,
        duration_seconds: 42 * 60,
        canonical_url: `https://example.com/videos/${v}`,
      })),
    );
    await tx`INSERT INTO mst_collection_items ${tx(items)} ON CONFLICT DO NOTHING`;
    const links = Object.entries(LINKS).flatMap(([entity_slug, episodes]) =>
      episodes.map((episode_id) => ({ episode_id, entity_slug, ...CREDIT[entity_slug] ?? { source: "fixture", context: null } })),
    );
    await tx`INSERT INTO mst_episode_entities ${tx(links)} ON CONFLICT DO NOTHING`;
    // rematch takes these out of the directory; entities.json still lists them.
    const gone = [...Object.keys(MERGED_PLACES), ...REMOVED_PLACES, ...REMOVED_PEOPLE];
    await tx`DELETE FROM mst_episode_entities WHERE entity_slug = ANY(${gone})`;
    await tx`DELETE FROM mst_entities WHERE slug = ANY(${gone})`;
    await regrade(tx);
    console.log(`fixture: ${VIDEOS.length} videos, ${COLLECTIONS.length} collections, ${links.length} links`);
  });
} finally {
  await sql.end();
}
