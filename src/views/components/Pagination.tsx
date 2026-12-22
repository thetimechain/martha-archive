import type { FC } from "hono/jsx";

/** Previous and next by name, page numbers between them, and the position in words on a phone. */
export const Pagination: FC<{ page: number; last: number; href: (page: number) => string }> = ({ page, last, href }) => {
  if (last <= 1) return null;
  return (
    <nav class="pager" aria-label="Pages">
      {page > 1 ? (
        <a class="pager__step" href={href(page - 1)} rel="prev">
          Previous
        </a>
      ) : (
        <span class="pager__step"></span>
      )}
      <p class="pager__where">
        Page {page} of {last}
      </p>
      <ol class="pager__pages">
        {pageNumbers(page, last).map((n) =>
          n === null ? (
            <li class="pager__gap" aria-hidden="true">
              …
            </li>
          ) : (
            <li>
              <a href={href(n)} aria-current={n === page ? "page" : undefined}>
                <span class="visually-hidden">Page </span>
                {n}
              </a>
            </li>
          ),
        )}
      </ol>
      {page < last ? (
        <a class="pager__step pager__step--next" href={href(page + 1)} rel="next">
          Next
        </a>
      ) : (
        <span class="pager__step"></span>
      )}
    </nav>
  );
};

function pageNumbers(cur: number, last: number): Array<number | null> {
  if (last <= 7) return Array.from({ length: last }, (_, i) => i + 1);
  const near = [...new Set([1, 2, cur - 1, cur, cur + 1, last].filter((n) => n >= 1 && n <= last))].sort((a, b) => a - b);
  return near.flatMap((n, i) => {
    const gap = n - (near[i - 1] ?? n - 1);
    return gap === 1 ? [n] : gap === 2 ? [n - 1, n] : [null, n];
  });
}
