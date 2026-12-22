import type { FC } from "hono/jsx";
import { SECTIONS } from "./Header.js";

export const Footer: FC<{ meta?: { lastImport?: string; episodeCount?: number } }> = ({ meta }) => (
  <footer class="site-footer">
    <div class="page site-footer__grid">
      <div>
        <p class="site-footer__mark">It is a good thing.</p>
        <p>
          A fan-made index of Martha Stewart's television work, 1986 to 2024
          {meta?.episodeCount ? <>: {meta.episodeCount.toLocaleString()} titled episodes on record</> : null}. Not affiliated with
          Martha Stewart or any broadcaster.
        </p>
        {meta?.lastImport && (
          <p>
            Last updated{" "}
            {new Date(meta.lastImport).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })}.
          </p>
        )}
      </div>
      <nav aria-label="Browse">
        <h2>Browse</h2>
        <ul>
          {SECTIONS.map((s) => (
            <li>
              <a href={s.href}>{s.label}</a>
            </li>
          ))}
          <li>
            <a href="/collections">Collections</a>
          </li>
        </ul>
      </nav>
      <nav aria-label="About the archive">
        <h2>About the archive</h2>
        <ul>
          <li>
            <a href="/facts">The numbers</a>
          </li>
          <li>
            <a href="/gaps">What we don't know yet</a>
          </li>
          <li>
            <a href="/about/shorthand">Segment shorthand</a>
          </li>
          <li>
            <a href="/design-system">The design</a>
          </li>
          <li>
            <a href="/m/">Phone app</a>
          </li>
        </ul>
      </nav>
    </div>
  </footer>
);
