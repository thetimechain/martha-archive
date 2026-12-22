import "dotenv/config";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { inArray, sql } from "drizzle-orm";
import * as schema from "../db/schema.js";
import { env } from "../lib/env.js";
import {
  normalizeShow,
  normalizeEpisode,
  normalizeCalendarEntry,
  type RawEpisode,
} from "./normalize.js";
import { extractPalettesFromMarkdown } from "./palette.js";
import { writeReconciliationReport } from "./report.js";
import { regrade } from "./regrade.js";

const DATA_DIR = env.DATA_DIR;
const BATCH = env.IMPORT_BATCH_SIZE;
const FAIL_THRESHOLD_PCT = env.IMPORT_FAIL_THRESHOLD_PCT;
const CONN = env.DATABASE_URL_UNPOOLED ?? env.DATABASE_URL;

function chunks<T>(arr: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function main() {
  console.log(`[import] DATA_DIR=${DATA_DIR} BATCH=${BATCH} FAIL_THRESHOLD_PCT=${FAIL_THRESHOLD_PCT}`);
  const pg = postgres(CONN, { max: 1, idle_timeout: 30, prepare: false });
  try {
    await runImport(pg);
  } finally {
    await pg.end();
  }
}

/**
 * Writes the seed files in one transaction that ends with regrade and then the import_runs row.
 * Any failure rolls everything back and rejects, so pages never show rows that were not graded.
 */
export async function runImport(pg: postgres.Sql, regradeRows: typeof regrade = regrade) {
  const startedAt = new Date();
  const errors: Array<{ table: string; id?: string; message: string }> = [];
  const rowsPerTable: Record<string, number> = {};

  const episodesRaw = JSON.parse(await readFile(join(DATA_DIR, "episodes.json"), "utf8"));
  const msl14 = JSON.parse(await readFile(join(DATA_DIR, "msl_s1s4.json"), "utf8"));
  const msl59 = JSON.parse(await readFile(join(DATA_DIR, "msl_s5_s9.json"), "utf8"));
  const mssCal = JSON.parse(await readFile(join(DATA_DIR, "mss_calendar.json"), "utf8"));
  const designMd = await readFile(join(DATA_DIR, "1990s-martha-stewart-design-system.md"), "utf8");

  // ── episodes (merge sources, dedup by id) ───────────────
  const merged: RawEpisode[] = [
    ...(Array.isArray(episodesRaw.episodes) ? episodesRaw.episodes : []),
    ...(Array.isArray(msl14) ? msl14 : []),
    ...(Array.isArray(msl59) ? msl59 : []),
  ];

  const seen = new Set<string>();
  const norms: ReturnType<typeof normalizeEpisode>[] = [];
  for (const raw of merged) {
    try {
      const n = normalizeEpisode(raw);
      if (seen.has(n.episode.id)) continue;
      seen.add(n.episode.id);
      norms.push(n);
      for (const w of n.warnings) errors.push({ table: "episodes", id: n.episode.id, message: w });
    } catch (e) {
      errors.push({ table: "episodes", id: (raw as any).id ?? "?", message: message(e) });
    }
  }
  norms.sort((a, b) => (a.episode.id < b.episode.id ? -1 : a.episode.id > b.episode.id ? 1 : 0));

  // Refuse bad source files before anything is written.
  const failPct = (errors.length / Math.max(1, merged.length)) * 100;
  console.log(`[import] source problems: ${errors.length} of ${merged.length} rows (${failPct.toFixed(2)}%), threshold ${FAIL_THRESHOLD_PCT}%`);
  for (const e of errors.slice(0, 25)) console.log(`[import]   [${e.table}] ${e.id ?? ""} ${e.message}`);
  if (failPct > FAIL_THRESHOLD_PCT) throw new Error("too many source problems; nothing was written");

  const showsRaw: any[] = Array.isArray(episodesRaw.meta?.shows) ? episodesRaw.meta.shows : [];
  const showRows = showsRaw.map((s, i) => ({ ...normalizeShow(s), sortOrder: i })).filter((s) => s.slug);

  const mssArr: any[] = Array.isArray(mssCal) ? mssCal : Array.isArray(mssCal?.episodes) ? mssCal.episodes : [];
  const calendar = mssArr.map(normalizeCalendarEntry).filter((x): x is NonNullable<typeof x> => !!x);
  // One entry per day; the last one listed wins.
  const calRows = [...new Map(calendar.map((r) => [String(r.airDate), r])).values()];

  // ── palette + design-system static content ─────────────
  const palettes = extractPalettesFromMarkdown(designMd);
  // also seed with the canonical Araucana/Garden/Skylands palettes from tokens.css
  const FALLBACK_PALETTES: Array<{ paletteGroup: string; paletteName: string; name: string; hex: string; role?: string }> = [
    { paletteGroup: "araucana", paletteName: "Araucana Colors (1995)", name: "Araucana Eggshell Blue", hex: "#BFD3CE", role: "Signature 90s blue-green" },
    { paletteGroup: "araucana", paletteName: "Araucana Colors (1995)", name: "Robin's Egg", hex: "#A7C7C2" },
    { paletteGroup: "araucana", paletteName: "Araucana Colors (1995)", name: "Bedford Gray", hex: "#9CA39C" },
    { paletteGroup: "araucana", paletteName: "Araucana Colors (1995)", name: "Dove", hex: "#D8D5CC" },
    { paletteGroup: "araucana", paletteName: "Araucana Colors (1995)", name: "Buttermilk", hex: "#F1E8D2" },
    { paletteGroup: "araucana", paletteName: "Araucana Colors (1995)", name: "Pale Sage", hex: "#B4BBA1" },
    { paletteGroup: "araucana", paletteName: "Araucana Colors (1995)", name: "Wisteria", hex: "#C8BFD4" },
    { paletteGroup: "araucana", paletteName: "Araucana Colors (1995)", name: "Pale Buttercup", hex: "#EFE0A8" },
    { paletteGroup: "garden", paletteName: "Colors of the Garden (1992)", name: "Hosta", hex: "#7C8B6F" },
    { paletteGroup: "garden", paletteName: "Colors of the Garden (1992)", name: "Hydrangea", hex: "#9FB4C9" },
    { paletteGroup: "garden", paletteName: "Colors of the Garden (1992)", name: "Wedgwood", hex: "#9FB1C0" },
    { paletteGroup: "garden", paletteName: "Colors of the Garden (1992)", name: "Tomato", hex: "#B84A3E" },
    { paletteGroup: "garden", paletteName: "Colors of the Garden (1992)", name: "Crocus", hex: "#D9C7B0" },
    { paletteGroup: "garden", paletteName: "Colors of the Garden (1992)", name: "Russet", hex: "#8B5A3C" },
    { paletteGroup: "skylands", paletteName: "Colors of Skylands (1999)", name: "Skylands Blue", hex: "#6A7E89" },
    { paletteGroup: "skylands", paletteName: "Colors of Skylands (1999)", name: "Stone", hex: "#A8A39A" },
    { paletteGroup: "skylands", paletteName: "Colors of Skylands (1999)", name: "Lichen", hex: "#8C9075" },
    { paletteGroup: "skylands", paletteName: "Colors of Skylands (1999)", name: "Putty", hex: "#C8B89C" },
  ];

  const combined = new Map<string, any>();
  let pos = 0;
  for (const p of FALLBACK_PALETTES) combined.set(`${p.paletteGroup}|${p.name.toLowerCase()}`, { ...p, sortOrder: pos++, notes: null, role: p.role ?? null });
  for (const p of palettes) {
    const k = `${p.paletteGroup}|${p.name.toLowerCase()}`;
    if (!combined.has(k)) combined.set(k, { ...p, sortOrder: pos++ });
  }

  const gapList: any[] = Array.isArray(episodesRaw.meta?.gaps) ? episodesRaw.meta.gaps : [];
  const gapRows = gapList.map((g) =>
    typeof g === "string"
      ? { showSlug: null, season: null, gapReason: g, sourceNote: null }
      : { showSlug: g.show_slug ?? null, season: g.season ?? null, gapReason: g.reason ?? g.note ?? String(g), sourceNote: g.source ?? null },
  );

  const content = [
    { slug: "design-system-1990s", title: "1990s Martha Stewart Design System", bodyMd: designMd },
    { slug: "gaps", title: "What we don't know yet", bodyMd: buildGapsMarkdown(episodesRaw.meta) },
    {
      slug: "home",
      title: "Home",
      bodyMd: "A complete record of Martha Stewart television, with the recipes and small good things they contained.",
    },
  ];

  await pg.begin(async (tx) => {
    // drizzle reads `options` from its client, and postgres.js leaves it off a transaction.
    const db = drizzle(Object.assign(tx, { options: pg.options }) as unknown as postgres.Sql, { schema });

    const insertAll = async <T>(table: string, rows: T[], insert: (batch: T[]) => PromiseLike<unknown>) => {
      for (const batch of chunks(rows, BATCH)) await insert(batch);
      rowsPerTable[table] = rows.length;
    };

    await insertAll("shows", showRows, (rows) =>
      db.insert(schema.shows).values(rows).onConflictDoUpdate({
        target: schema.shows.slug,
        set: {
          name: sql`EXCLUDED.name`,
          network: sql`EXCLUDED.network`,
          yearsLabel: sql`EXCLUDED.years_label`,
          startYear: sql`EXCLUDED.start_year`,
          endYear: sql`EXCLUDED.end_year`,
          totalEpisodes: sql`EXCLUDED.total_episodes`,
          documented: sql`EXCLUDED.documented`,
          gapNote: sql`EXCLUDED.gap_note`,
          sortOrder: sql`EXCLUDED.sort_order`,
        },
      }),
    );

    const showIds = new Map((await db.select().from(schema.shows)).map((s) => [s.slug, s.id]));
    const episodeRows = norms.map((n) => ({ ...n.episode, showId: showIds.get(n.episode.showSlug) ?? null }));
    await insertAll("episodes", episodeRows, (rows) =>
      db.insert(schema.episodes).values(rows).onConflictDoUpdate({
        target: schema.episodes.id,
        set: {
          showSlug: sql`EXCLUDED.show_slug`,
          showId: sql`EXCLUDED.show_id`,
          showName: sql`EXCLUDED.show_name`,
          season: sql`EXCLUDED.season`,
          episodeNumber: sql`EXCLUDED.episode_number`,
          title: sql`EXCLUDED.title`,
          airDateRaw: sql`EXCLUDED.air_date_raw`,
          airDate: sql`EXCLUDED.air_date`,
          airYear: sql`EXCLUDED.air_year`,
          airMonth: sql`EXCLUDED.air_month`,
          airPrecision: sql`EXCLUDED.air_precision`,
          runtimeMinutes: sql`EXCLUDED.runtime_minutes`,
          network: sql`EXCLUDED.network`,
          streaming: sql`EXCLUDED.streaming`,
          description: sql`EXCLUDED.description`,
          confidence: sql`EXCLUDED.confidence`,
          singleSource: sql`EXCLUDED.single_source`,
          sources: sql`EXCLUDED.sources`,
          sourceTitle: sql`NULL`,
          sourceDescription: sql`NULL`,
          updatedAt: sql`now()`,
        },
      }),
    );

    // Lists belonging to an episode are replaced whole.
    const lists = [schema.episodeGuests, schema.episodeRecipes, schema.episodeTopics, schema.episodeThemes, schema.episodeTags];
    for (const ids of chunks(norms.map((n) => n.episode.id), BATCH)) {
      for (const table of lists) await db.delete(table).where(inArray(table.episodeId, ids));
    }
    await insertAll("episode_guests", norms.flatMap((n) => n.guests), (rows) => db.insert(schema.episodeGuests).values(rows));
    await insertAll("episode_recipes", norms.flatMap((n) => n.recipes), (rows) => db.insert(schema.episodeRecipes).values(rows));
    await insertAll("episode_topics", norms.flatMap((n) => n.topics), (rows) => db.insert(schema.episodeTopics).values(rows).onConflictDoNothing());
    await insertAll("episode_themes", norms.flatMap((n) => n.themes), (rows) => db.insert(schema.episodeThemes).values(rows).onConflictDoNothing());
    await insertAll("episode_tags", norms.flatMap((n) => n.tags), (rows) => db.insert(schema.episodeTags).values(rows).onConflictDoNothing());

    // DELETE, not TRUNCATE: its lock would hold every page's footer query until the commit.
    const episodeIds = new Set((await db.select({ id: schema.episodes.id }).from(schema.episodes)).map((r) => r.id));
    await db.delete(schema.mssCalendarEntries);
    await insertAll(
      "mss_calendar_entries",
      calRows.map((r) => ({ ...r, episodeId: r.episodeId && episodeIds.has(r.episodeId) ? r.episodeId : null })),
      (rows) => db.insert(schema.mssCalendarEntries).values(rows),
    );

    await db.delete(schema.paletteColors);
    await insertAll("palette_colors", [...combined.values()], (rows) => db.insert(schema.paletteColors).values(rows).onConflictDoNothing());

    await insertAll("static_content", content, (rows) =>
      db.insert(schema.staticContent).values(rows).onConflictDoUpdate({
        target: schema.staticContent.slug,
        set: { title: sql`EXCLUDED.title`, bodyMd: sql`EXCLUDED.body_md`, updatedAt: sql`now()` },
      }),
    );

    await db.delete(schema.importGaps);
    await insertAll("import_gaps", gapRows, (rows) => db.insert(schema.importGaps).values(rows));

    await regradeRows(tx);

    await db.insert(schema.importRuns).values({
      startedAt,
      finishedAt: new Date(),
      sourceFiles: ["episodes.json", "msl_s1s4.json", "msl_s5_s9.json", "mss_calendar.json", "1990s-martha-stewart-design-system.md"],
      rowsPerTable,
      errors,
      errorLog: errors.slice(0, 200).map((e) => `[${e.table}] ${e.id ?? ""} ${e.message}`).join("\n"),
    });
  });
  console.table(rowsPerTable);

  try {
    await writeReconciliationReport({ pg, meta: episodesRaw.meta, rowsPerTable, errors, startedAt, finishedAt: new Date() });
  } catch (e) {
    console.warn(`[import] the import is saved, but the report was not written: ${message(e)}`);
  }
}

function buildGapsMarkdown(meta: any): string {
  const lines = [
    "# What we don't know yet",
    "",
    "This archive prefers to say what it does not know.",
    "",
  ];
  if (Array.isArray(meta?.gaps)) {
    lines.push("## Documented gaps");
    lines.push("");
    for (const g of meta.gaps) lines.push(`- ${typeof g === "string" ? g : JSON.stringify(g)}`);
    lines.push("");
  }
  // Grade counts are rendered live from the database on /gaps (they change on regrade).
  return lines.join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error("[import] failed, nothing was written:", e);
    process.exit(1);
  });
}
