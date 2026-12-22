// Runs axe over every kind of page, at both widths, a few browsers at a time.
import { AxeBuilder } from "@axe-core/playwright"
import { BASE, open, run } from "./driver.ts"

const WIDTHS = [
  [1280, 900],
  [390, 844],
] as const

const PATHS = [
  "/",
  "/episodes",
  "/episodes?show=martha-bakes&q=cake",
  "/episodes/msl-s06e060",
  "/episodes/mss-s01e003",
  "/shows",
  "/shows/martha-stewart-show",
  "/topics",
  "/topics/christmas-episodes",
  "/collections",
  "/people",
  "/people/marc-morrone",
  "/places",
  "/places/turkey-hill",
  "/places/map",
  "/calendar",
  "/calendar/1999",
  "/today",
  "/facts",
  "/gaps",
  "/about/shorthand",
  "/design-system",
  "/no-such-page",
  "/m/",
  "/m/guests",
  "/m/about",
  "/m/episode/msl-s06e060",
]
const queue = WIDTHS.flatMap(([width, height]) => PATHS.map((path) => ({ path, width, height })))
const views = queue.length
let failures = 0

async function work() {
  for (let view = queue.shift(); view; view = queue.shift()) {
    const { path, width, height } = view
    const s = await open(BASE, { width, height })
    try {
      await run(s, `goto ${path}`, () => {})
      if (path.startsWith("/m/")) await s.page.waitForSelector("#view h1", { state: "attached" })
      const { violations } = await new AxeBuilder({ page: s.page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()
      failures += violations.length
      console.log(`${violations.length ? "✗" : "✓"} ${path} at ${width}`)
      for (const v of violations) console.log(`    ${v.id} (${v.nodes.length}): ${v.help}, e.g. ${v.nodes[0]?.target.join(" ")}`)
    } finally {
      await s.browser.close()
    }
  }
}

await Promise.all(Array.from({ length: 4 }, work))
console.log(failures ? `\n✗ ${failures} rules broken against ${BASE}` : `\n✓ no axe violations in ${views} views against ${BASE}`)
process.exit(failures ? 1 : 0)
