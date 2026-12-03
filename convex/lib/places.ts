import { STANFORD_VENUES } from "./stanfordVenues";

/**
 * Names that students and departments use for buildings in Stanford's venue catalog. Each one points at
 * an exact STANFORD_VENUES name, so every coordinate still comes from events.stanford.edu.
 */
const ALIASES: [alias: string, venue: string][] = [
  ["Landau", "Landau Economics Building"],
  ["Lane History Corner", "Building 200, History Corner"],
  ["History Corner", "Building 200, History Corner"],
  ["Roble Arts Gym", "Roble Gym"],
  ["Tresidder", "Tresidder Union"],
  ["CoHo", "Tresidder Union"],
  ["Oak Lounge", "Tresidder Union"],
  ["Freidenrich Family Gallery", "Cantor Arts Center"],
  ["Physics and Astrophysics Building", "Physics / Astrophysics"],
  ["PAB", "Physics / Astrophysics"],
  ["CoDa", "Simonyi Conference Center, CoDa"],
  ["Sarafan ChEM-H", "Stanford ChEM-H Building"],
  ["Huang Engineering Center", "Jen-Hsun Huang Building (School of Engineering)"],
  ["Green Library", "Green Library, Bing Wing"],
  ["MemAud", "Memorial Auditorium"],
  ["MemChu", "Memorial Church"],
  ["Cubberley", "Education (Cubberley Bldg)"],
  ["STLC", "Sapp Center for Science Teaching and Learning"],
  ["Li Ka Shing", "Li Ka Shing Center"],
  ["Y2E2", "Y2E2 Building"],
  ["Shriram", "Shriram Center"],
  ["McMurtry", "McMurtry Building"],
  ["Gates Computer Science", "Gates Computer Science Building"],
  ["CEMEX Auditorium", "GSB Knight - Arbuckle / Cemex"],
  ["Gunn SIEPR", "Gunn Building (SIEPR)"],
  ["Huang Bldg", "Jen-Hsun Huang Building (School of Engineering)"],
  ["SLAC", "SLAC National Accelerator Laboratory"],
];

/** Stanford room numbers like "380-380F" or "320-105" start with the building number. */
const BUILDING_ROOM = /^\s*(\d{2,3})-[0-9a-z]+\b/i;

const norm = (s: string) =>
  ` ${s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;

type Candidate = { key: string; anywhere: boolean; name: string; lat: number; lng: number };

const CANDIDATES: Candidate[] = (() => {
  const byName = new Map(STANFORD_VENUES.map(([name, lat, lng]) => [name, { lat, lng }]));
  const out: Candidate[] = STANFORD_VENUES.map(([name, lat, lng]) => {
    const key = norm(name);
    // One-word catalog names (house names like "Rogers", "Storey") only count at the start of the venue text.
    return { key, anywhere: key.trim().includes(" "), name, lat, lng };
  });
  for (const [alias, venue] of ALIASES) {
    const at = byName.get(venue);
    if (!at) throw new Error(`alias ${alias} points at unknown venue ${venue}`);
    out.push({ key: norm(alias), anywhere: true, name: venue, ...at });
  }
  return out.sort((a, b) => b.key.length - a.key.length);
})();

/** "Building 380, Math Corner" etc., by number. */
const BUILDINGS = new Map(
  STANFORD_VENUES.flatMap(([name, lat, lng]) => {
    const m = /^Building (\d+)(,|$)/.exec(name);
    return m ? [[m[1], { name, lat, lng }] as const] : [];
  }),
);

/**
 * Coordinates for an event's venue text when it names a building in Stanford's venue catalog, e.g.
 * "Landau 351" or "Encina Commons, Room 119". Off-campus or unrecognized venues return undefined:
 * nothing is guessed.
 */
export function placeCoords(venue: string | undefined | null): { name: string; lat: number; lng: number } | undefined {
  if (!venue) return undefined;
  if (/\boff[- ]campus\b/i.test(venue)) return undefined;
  const room = BUILDING_ROOM.exec(venue);
  if (room) {
    const building = BUILDINGS.get(room[1]);
    if (building) return building;
  }
  const v = norm(venue);
  for (const c of CANDIDATES) {
    if (c.anywhere ? v.includes(c.key) : v.startsWith(c.key)) return { name: c.name, lat: c.lat, lng: c.lng };
  }
  return undefined;
}
