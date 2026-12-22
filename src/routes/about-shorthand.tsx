import { Hono } from "hono";
import { Layout } from "../views/components/Layout.js";
import { PageHead } from "../views/components/Breadcrumbs.js";
import { SHORTHAND, UNCONFIRMED_SHORTHAND } from "../lib/shorthand.js";
import { canonical, breadcrumbsJsonLd } from "../lib/seo.js";
import { fetchCodeExamples } from "../db/pages/info.js";
import { fetchLastImport, fetchRowCounts } from "../db/queries.js";

export const aboutShorthandRoute = new Hono();

aboutShorthandRoute.get("/about/shorthand", async (c) => {
  const unknown = Object.keys(UNCONFIRMED_SHORTHAND);
  const [examples, lastImport, counts] = await Promise.all([
    fetchCodeExamples([...Object.keys(SHORTHAND), ...unknown]),
    fetchLastImport(),
    fetchRowCounts(),
  ]);
  const Example = ({ code }: { code: string }) => {
    const example = examples.get(code);
    return example ? <p>As in “{example.title}”</p> : null;
  };
  return c.html(
    <Layout
      title="Segment shorthand"
      styles={["info"]}
      description={`What ${Object.keys(SHORTHAND).join(", ")} mean in the segment lists of Martha Stewart Living.`}
      canonical={canonical("/about/shorthand")}
      jsonLd={[
        breadcrumbsJsonLd([
          { name: "Archive", url: canonical("/") },
          { name: "Segment shorthand", url: canonical("/about/shorthand") },
        ]),
      ]}
      footerMeta={{ lastImport: lastImport?.finishedAt?.toISOString(), episodeCount: counts.episodes_titled ?? 0 }}
    >
      <div class="page">
        <PageHead
          crumbs={[{ label: "Home", href: "/" }, { label: "Segment shorthand" }]}
          title="Segment shorthand"
          lede="The segment lists of Martha Stewart Living mark regular features with a few letters. This is what they stand for."
        />
        <dl class="codes">
          {Object.entries(SHORTHAND).map(([code, expansion]) => (
            <div>
              <dt>{code}</dt>
              <dd>
                <strong>{expansion}</strong>
                <Example code={code} />
              </dd>
            </div>
          ))}
        </dl>
        <section class="block">
          <div class="block__head">
            <h2>Codes we have not worked out</h2>
          </div>
          <dl class="codes">
            {unknown.map((code) => (
              <div>
                <dt>{code}</dt>
                <dd>
                  <Example code={code} />
                </dd>
              </div>
            ))}
          </dl>
          <p class="info-note">
            <a href="/shows/martha-stewart-living">Go to Martha Stewart Living</a>
          </p>
        </section>
      </div>
    </Layout>,
  );
});
