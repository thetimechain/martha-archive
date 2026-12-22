import type { FC } from "hono/jsx";
import { Layout } from "./components/Layout.js";
import { SearchForm, SECTIONS } from "./components/Header.js";

const ABOUT: Record<string, string> = {
  episodes: "By show, year and topic",
  shows: "Every series and special",
  topics: "Cookies, gardens, holidays and more",
  people: "Guests, chefs and family",
  places: "Farms, shops, gardens and towns",
  calendar: "What aired, day by day",
};

export const NotFoundPage: FC = () => (
  <Layout title="Not here" styles={["info"]} noindex>
    <div class="page">
      <header class="page-head">
        <h1>This page is not here.</h1>
        <p class="page-head__lede">The address may have changed. Search for what you were after, or start from one of these.</p>
      </header>
      <SearchForm id="missing" label="Search the whole archive" class="not-here__search" placeholder="A dish, a guest, a year" />
      <nav aria-label="Sections">
        <ul class="not-here">
          {SECTIONS.map((s) => (
            <li>
              <a href={s.href}>
                <strong>{s.label}</strong>
                <span>{ABOUT[s.id]}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  </Layout>
);
