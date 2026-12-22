// Hand-curated coordinates from data/places-geo.json, for /places/map.
import { readFileSync } from "node:fs";

type GeoJson = Record<string, [number, number]>;

let cached: GeoJson | null = null;

/** Place slug to [latitude, longitude]. The path is the same from src/lib and dist/lib. */
export function allCoords(): GeoJson {
  if (!cached) {
    const { _comment, ...coords } = JSON.parse(readFileSync(new URL("../../data/places-geo.json", import.meta.url), "utf8"));
    cached = coords as GeoJson;
  }
  return cached;
}
