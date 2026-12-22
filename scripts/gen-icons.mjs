// Draws the app icons and the social card in Chromium, with the site's own font.
// PNG because neither iOS nor the social networks accept SVG here.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const at = (path) => fileURLToPath(new URL(`../public/${path}`, import.meta.url));
const font = (await readFile(at("fonts/CormorantGaramond-Regular.woff2"))).toString("base64");

// The letter stays inside the middle 80%, which Android keeps when it masks an icon.
const icon = `<p style="font-size: 74vw; line-height: 0; margin-top: 3vw">M</p>`;
const card = `<p style="font-size: 72px; letter-spacing: 0.14em; margin-right: -0.14em; padding: 56px 24px; border-block: 1px solid #B9AE98">MARTHA <span style="font-weight: 400">· AN ARCHIVE</span></p>`;

const IMAGES = [
  ["icon-180", 180, 180, icon],
  ["icon-192", 192, 192, icon],
  ["icon-512", 512, 512, icon],
  ["og-wordmark", 1200, 630, card],
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, width, height, body] of IMAGES) {
  await page.setViewportSize({ width, height });
  await page.setContent(`<style>
    @font-face { font-family: Display; font-weight: 300 700; src: url(data:font/woff2;base64,${font}) }
    body { margin: 0; height: 100vh; display: grid; place-content: center; background: #F5F0E4; color: #2E2A24; font: 600 16px Display; white-space: nowrap }
    p { margin: 0 }
  </style>${body}`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: at(`icons/${name}.png`) });
}
await browser.close();
