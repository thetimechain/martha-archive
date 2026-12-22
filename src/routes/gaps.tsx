import { Hono } from "hono";
import { Layout } from "../views/components/Layout.js";
import { PageHead } from "../views/components/Breadcrumbs.js";
import { fetchCoverage, type Coverage } from "../db/pages/info.js";
import { tally } from "../db/pages/browse.js";
import { fetchLastImport, fetchRowCounts } from "../db/queries.js";
import { GRADE_LABEL, GRADES, gradeText } from "../lib/honesty.js";
import { breadcrumbsJsonLd, canonical } from "../lib/seo.js";

export const gapsRoute = new Hono();

const n = (value: number) => value.toLocaleString("en-US");
const some = (count: number, one: string, many: string) => `${n(count)} ${count === 1 ? one : many}`;

/** What is missing from one show, in a sentence or two, from the counts alone. */
function missing(s: Coverage): string {
  const parts = [
    s.untitled || s.numbered ? `${tally({ ...s, entries: s.titled + s.untitled })}.` : "",
    s.untitled ? `The other ${some(s.untitled, "is a broadcast", "are broadcasts")} with an inferred date.` : "",
    s.known ? `About ${some(s.known - s.titled - s.untitled, "episode has", "episodes have")} not been found.` : "",
    s.numbered ? `The other ${some(s.numbered, "is", "are")} known only by program number.` : "",
    s.inferredDates ? `${some(s.inferredDates, "date is", "dates are")} inferred from the program code.` : "",
    s.noDay ? `${some(s.noDay, "episode has", "episodes have")} a month or a year but no broadcast day.` : "",
  ].filter(Boolean);
  return parts.join(" ") || "Every episode on record has a title and a date.";
}

gapsRoute.get("/gaps", async (c) => {
  const [{ shows, grades, disputed }, lastImport, counts] = await Promise.all([fetchCoverage(), fetchLastImport(), fetchRowCounts()]);
  const sum = (key: "titled" | "untitled" | "numbered" | "noDay" | "photos") => shows.reduce((total, s) => total + s[key], 0);
  const total = sum("titled") + sum("untitled");
  return c.html(
    <Layout
      title="What we don't know yet"
      styles={["info"]}
      description={`What the archive is missing: ${n(sum("untitled"))} broadcasts with no known title, ${n(sum("numbered"))} episodes known only by program number, ${n(sum("noDay"))} episodes with no broadcast day, and how well each record is supported.`}
      canonical={canonical("/gaps")}
      jsonLd={[
        breadcrumbsJsonLd([
          { name: "Archive", url: canonical("/") },
          { name: "What we don't know yet", url: canonical("/gaps") },
        ]),
      ]}
      footerMeta={{ lastImport: lastImport?.finishedAt?.toISOString(), episodeCount: counts.episodes_titled ?? 0 }}
    >
      <div class="page">
        <PageHead
          crumbs={[{ label: "Home", href: "/" }, { label: "What we don't know yet" }]}
          title="What we don't know yet"
          lede={`The archive holds ${n(sum("titled"))} episodes, ${n(sum("numbered"))} of them known only by program number, and ${n(sum("untitled"))} broadcasts with no known title. It says so wherever a title is missing or a date is inferred.`}
        />

        <section>
          <div class="block__head">
            <h2>Show by show</h2>
          </div>
          <table class="info-table info-table--stack">
            <thead>
              <tr>
                <th scope="col">Show</th>
                <th scope="col" class="is-number">Episodes</th>
                <th scope="col">What is missing</th>
              </tr>
            </thead>
            <tbody>
              {shows.map((s) => (
                <tr>
                  <th scope="row">
                    <a href={`/shows/${s.slug}`}>{s.name}</a>
                  </th>
                  <td class="is-number">
                    {n(s.titled)}
                    <span class="info-table__unit"> {s.titled === 1 ? "episode" : "episodes"}</span>
                  </td>
                  <td>{missing(s)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section class="block">
          <div class="block__head">
            <h2>How well each record is supported</h2>
            <p class="block__note">{n(total)} records in all</p>
          </div>
          <dl class="grades">
            {GRADES.map((g) => ({ g, count: grades.find((x) => x.grade === g) ?? { titled: 0, untitled: 0 } })).map(({ g, count }) => (
              <div>
                <dt>
                  {GRADE_LABEL[g]}
                  <span>
                    <a href={`/episodes?confidence=${g}`}>{some(count.titled + count.untitled, "episode", "episodes")}</a>
                  </span>
                </dt>
                <dd>
                  {g === "inferred" ? (
                    <>
                      {count.untitled > 0 && (
                        <p>
                          {n(count.untitled)} without a title. {gradeText(g, true)}
                        </p>
                      )}
                      {count.titled > 0 && (
                        <p>
                          {n(count.titled)} with a program on record. {gradeText(g, false)}
                        </p>
                      )}
                    </>
                  ) : (
                    gradeText(g, false)
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section class="block">
          <div class="block__head">
            <h2>Smaller gaps</h2>
          </div>
          <ul class="info-list">
            <li>
              {n(sum("photos"))} episodes have a photograph, all from {new Intl.ListFormat("en-GB").format(shows.filter((s) => s.photos).map((s) => s.name))}.
            </li>
            {disputed > 0 && (
              <li>
                {some(disputed, "episode carries", "episodes carry")} the same season and episode number as another. Which one is right is not settled.
              </li>
            )}
            <li>Guests, recipes and topics are listed when a source names them. An episode without them may still have had them.</li>
          </ul>
        </section>
      </div>
    </Layout>,
  );
});
