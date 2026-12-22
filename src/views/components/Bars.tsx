import type { FC } from "hono/jsx";

export type Bar = { label: string; href?: string; value: number; /** Printed beside the bar; the value itself when absent. */ text?: string; title?: string };

/** A bar chart that is also a table: one color, every bar labelled, no axis to read across to. */
export const Bars: FC<{ caption: string; labelHead: string; valueHead: string; bars: Bar[]; max?: number }> = ({ caption, labelHead, valueHead, bars, max }) => {
  const top = max ?? Math.max(1, ...bars.map((b) => b.value));
  return (
    <table class="bars">
      <caption class="visually-hidden">{caption}</caption>
      <thead class="visually-hidden">
        <tr>
          <th scope="col">{labelHead}</th>
          <th scope="col">{valueHead}</th>
        </tr>
      </thead>
      <tbody>
        {bars.map((b) => (
          <tr title={b.title}>
            <th scope="row">{b.href ? <a href={b.href}>{b.label}</a> : b.label}</th>
            <td>
              <svg class="bars__bar" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
                <rect width={Math.max(b.value ? 0.5 : 0, (b.value / top) * 100).toFixed(1)} height="10" />
              </svg>
              <span>{b.text ?? b.value.toLocaleString("en-US")}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};
