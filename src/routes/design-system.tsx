import { Hono } from "hono";
import { marked } from "marked";
import { Layout } from "../views/components/Layout.js";
import { PageHead } from "../views/components/Breadcrumbs.js";
import { sql } from "../db/client.js";
import { fetchLastImport, fetchRowCounts } from "../db/queries.js";
import { canonical, breadcrumbsJsonLd } from "../lib/seo.js";

export const designSystemRoute = new Hono();

type Color = { palette_name: string; name: string; hex: string; notes: string };

/** The table holds each palette more than once; one row per color name, the longest note kept. */
function palettes(rows: Color[]) {
  const seen = new Map<string, Color>();
  for (const r of rows) {
    if (!/^#[0-9a-f]{6}$/i.test(r.hex)) continue;
    const had = seen.get(r.name);
    if (!had) seen.set(r.name, { ...r, palette_name: r.palette_name.split(" — ")[0]! });
    else if (r.notes.length > had.notes.length) had.notes = r.notes;
  }
  const groups = new Map<string, Color[]>();
  for (const color of seen.values()) groups.set(color.palette_name, [...(groups.get(color.palette_name) ?? []), color]);
  return [...groups];
}

/** The brief carries its own h1 and wide tables; both have to fit inside this page. */
const briefHtml = (md: string) => {
  let tables = 0;
  return String(marked.parse(md.replace(/^# .*$/m, ""), { gfm: true }))
    .replace(/<(\/?)h([23])\b/g, (_, slash, level) => `<${slash}h${Number(level) + 1}`)
    .replace(/<table>/g, () => `<div class="scroll-x" tabindex="0" role="region" aria-label="Table ${++tables}"><table>`)
    .replace(/<\/table>/g, "</table></div>");
};

designSystemRoute.get("/design-system", async (c) => {
  const [colors, content, lastImport, counts] = await Promise.all([
    sql<Color[]>`SELECT palette_name, name, hex, COALESCE(NULLIF(notes, ''), role, '') AS notes FROM palette_colors ORDER BY sort_order, id`,
    sql<{ body_md: string }[]>`SELECT body_md FROM static_content WHERE slug = 'design-system-1990s' LIMIT 1`,
    fetchLastImport(),
    fetchRowCounts(),
  ]);

  return c.html(
    <Layout
      title="The design"
      styles={["info"]}
      description="The colors, typefaces and voice of this archive, drawn from Martha Stewart Living magazine in the 1990s."
      canonical={canonical("/design-system")}
      jsonLd={[
        breadcrumbsJsonLd([
          { name: "Archive", url: canonical("/") },
          { name: "The design", url: canonical("/design-system") },
        ]),
      ]}
      footerMeta={{ lastImport: lastImport?.finishedAt?.toISOString(), episodeCount: counts.episodes_titled ?? 0 }}
    >
      <div class="page">
        <PageHead
          crumbs={[{ label: "Home", href: "/" }, { label: "The design" }]}
          title="The design"
          lede="The colors, the type and the voice of this archive come from Martha Stewart Living magazine as it looked from 1990 to 1999, under the art direction of Gael Towey."
        />

        <section>
          <div class="block__head">
            <h2>Color</h2>
          </div>
          {palettes(colors).map(([name, list]) => (
            <div class="palette">
              <h3>{name}</h3>
              <ul>
                {list.map((color) => (
                  <li>
                    <svg viewBox="0 0 10 6" preserveAspectRatio="none" aria-hidden="true">
                      <rect width="10" height="6" fill={color.hex} />
                    </svg>
                    <strong>{color.name}</strong>
                    <code>{color.hex.toUpperCase()}</code>
                    {color.notes && <p>{color.notes.replace(/\bMSL\b/g, "Martha Stewart Living")}</p>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>

        <section class="block">
          <div class="block__head">
            <h2>Type</h2>
          </div>
          <div class="specimens">
            <figure>
              <p class="specimen specimen--display">Hydrangeas from the garden</p>
              <figcaption>Cormorant Garamond, for titles</figcaption>
            </figure>
            <figure>
              <p class="specimen">Begin with the best ingredients. Lay them out, measure them, and read the recipe once from start to finish.</p>
              <figcaption>Libre Caslon Text, for reading</figcaption>
            </figure>
          </div>
        </section>

        <section class="block">
          <div class="block__head">
            <h2>Voice</h2>
          </div>
          <ul class="info-list">
            <li>Calm and declarative, in sentence case.</li>
            <li>Plain words, and no superlatives.</li>
            <li>What is not known is said once, and not apologized for.</li>
          </ul>
        </section>

        {content[0]?.body_md && (
          <section class="block">
            <details class="brief">
              <summary>
                <h2>The full design brief</h2>
              </summary>
              <div class="brief__body" dangerouslySetInnerHTML={{ __html: briefHtml(content[0].body_md) }}></div>
            </details>
          </section>
        )}
      </div>
    </Layout>,
  );
});
