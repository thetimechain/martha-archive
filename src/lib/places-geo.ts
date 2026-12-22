// Coordinates from data/places-geo.json, for /places/map.
import { readFileSync } from "node:fs";

/** Latitude and longitude. "town" when the pin can only mark the town the place is in. */
type GeoJson = Record<string, [number, number, "town"?]>;

let cached: GeoJson | null = null;

/** By place slug. The path is the same from src/lib and dist/lib. */
export function allCoords(): GeoJson {
  if (!cached) {
    const { _comment, ...coords } = JSON.parse(readFileSync(new URL("../../data/places-geo.json", import.meta.url), "utf8"));
    cached = coords as GeoJson;
  }
  return cached;
}
