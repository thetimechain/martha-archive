// Downloads the self-hosted fonts from Google Fonts: latin only, one file per face.
// A face with a weight range is a variable font, and its @font-face must declare the same range.
// Browsers keep fonts for a year by name, so give a changed font a new file name.
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("../public/fonts/", import.meta.url));

// Google answers with woff2 only to a browser it knows.
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
};

const FACES = {
  "CormorantGaramond-Regular": "Cormorant Garamond:wght@300..700",
  "CormorantGaramond-Italic": "Cormorant Garamond:ital@1",
  "CormorantSC-Medium": "Cormorant SC:wght@500",
  "CormorantSC-SemiBold": "Cormorant SC:wght@600",
  "LibreCaslonText-Regular": "Libre Caslon Text",
  "LibreCaslonText-Italic": "Libre Caslon Text:ital@1",
  "LibreCaslonText-Bold": "Libre Caslon Text:wght@700",
  "EBGaramond-Regular": "EB Garamond:wght@400..800",
  "EBGaramond-Italic": "EB Garamond:ital,wght@1,400..800",
  "BodoniModa-Regular": "Bodoni Moda:opsz,wght@6..96,400..900",
  "BodoniModa-ItalicRegular": "Bodoni Moda:ital,opsz@1,6..96",
};

async function get(url) {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`${res.status} from ${url}`);
  return res;
}

const force = process.argv.includes("--force");
await mkdir(OUT, { recursive: true });
for (const [name, family] of Object.entries(FACES)) {
  const file = `${OUT}${name}.woff2`;
  if (existsSync(file) && !force) continue;
  const css = await (await get(`https://fonts.googleapis.com/css2?family=${family.replaceAll(" ", "+")}`)).text();
  const url = /\/\* latin \*\/[^}]*url\((https:[^)]+\.woff2)\)/.exec(css)?.[1];
  if (!url) throw new Error(`no latin woff2 for ${name}`);
  await writeFile(file, new Uint8Array(await (await get(url)).arrayBuffer()));
  console.log(`${name}.woff2`);
}
