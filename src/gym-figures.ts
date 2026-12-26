// Tile maps for /gym-cancellation-laws-by-state (2026-12-26). Drawn from GYM_STATE_ROWS, so they follow the dataset
// when gym-laws.ts is regenerated. One square per state in its rough place on the map: every state is the same size
// and has room for its name, which a true map can't give Rhode Island or DC.
// Colours: the dataviz default palette. Method map = the first three categorical slots (validated all-pairs for
// colour-blind readers) plus greys; window map = one blue ramp, light to dark. Each tile carries the state's
// letters, and the legend names every colour, so nothing depends on colour alone.
import { GYM_STATE_ROWS } from "./gym-laws.ts";

const CODE: Record<string, string> = {
  Alabama: "AL", Alaska: "AK", Arizona: "AZ", Arkansas: "AR", California: "CA", Colorado: "CO", Connecticut: "CT", Delaware: "DE", "District of Columbia": "DC",
  Florida: "FL", Georgia: "GA", Hawaii: "HI", Idaho: "ID", Illinois: "IL", Indiana: "IN", Iowa: "IA", Kansas: "KS", Kentucky: "KY", Louisiana: "LA", Maine: "ME",
  Maryland: "MD", Massachusetts: "MA", Michigan: "MI", Minnesota: "MN", Mississippi: "MS", Missouri: "MO", Montana: "MT", Nebraska: "NE", Nevada: "NV",
  "New Hampshire": "NH", "New Jersey": "NJ", "New Mexico": "NM", "New York": "NY", "North Carolina": "NC", "North Dakota": "ND", Ohio: "OH", Oklahoma: "OK",
  Oregon: "OR", Pennsylvania: "PA", "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD", Tennessee: "TN", Texas: "TX", Utah: "UT", Vermont: "VT",
  Virginia: "VA", Washington: "WA", "West Virginia": "WV", Wisconsin: "WI", Wyoming: "WY",
};
// [column, row] on an 11 × 8 grid.
const GRID: Record<string, [number, number]> = {
  AK: [0, 0], ME: [10, 0],
  VT: [9, 1], NH: [10, 1],
  WA: [0, 2], ID: [1, 2], MT: [2, 2], ND: [3, 2], MN: [4, 2], IL: [5, 2], WI: [6, 2], MI: [7, 2], NY: [8, 2], RI: [9, 2], MA: [10, 2],
  OR: [0, 3], NV: [1, 3], WY: [2, 3], SD: [3, 3], IA: [4, 3], IN: [5, 3], OH: [6, 3], PA: [7, 3], NJ: [8, 3], CT: [9, 3],
  CA: [0, 4], UT: [1, 4], CO: [2, 4], NE: [3, 4], MO: [4, 4], KY: [5, 4], WV: [6, 4], VA: [7, 4], MD: [8, 4], DE: [9, 4],
  AZ: [1, 5], NM: [2, 5], KS: [3, 5], AR: [4, 5], TN: [5, 5], NC: [6, 5], SC: [7, 5], DC: [8, 5],
  OK: [3, 6], LA: [4, 6], MS: [5, 6], AL: [6, 6], GA: [7, 6],
  HI: [0, 7], TX: [3, 7], FL: [8, 7],
};

// The article's own counts ("What we found"), which rest on the statute text. Keep these two lists in step with it.
const CERTIFIED_OR_IN_PERSON = new Set(["DE", "DC", "IN", "IA", "LA", "MD", "MA", "MO", "OK", "PA", "SC", "TN", "TX", "VA"]);
const EMAIL_OR_ONLINE = new Set(["AZ", "CA", "IL", "MN", "NJ", "NY", "OH", "RI", "UT"]);

type Cat = { key: string; label: string; fill: string; text: string; dashed?: boolean };
const NO_LAW: Cat = { key: "nolaw", label: "No gym law", fill: "#e4e4e4", text: "#191919" };
const NO_WINDOW: Cat = { key: "nowindow", label: "Law, but no cooling-off window", fill: "#ffffff", text: "#191919", dashed: true };
const METHOD_CATS: Cat[] = [
  { key: "certified", label: "Certified or registered mail, or in person", fill: "#257de0", text: "#ffffff" },
  { key: "online", label: "Email or online allowed", fill: "#f47230", text: "#191919" },
  { key: "written", label: "Mail, in person or other written notice", fill: "#00b894", text: "#191919" },
  NO_WINDOW,
  NO_LAW,
];
const WINDOW_CATS: Cat[] = [
  { key: "3", label: "3 days", fill: "#84b9f3", text: "#191919" },
  { key: "5", label: "5 days", fill: "#519ced", text: "#191919" },
  { key: "7", label: "7 days", fill: "#2370cd", text: "#ffffff" },
  { key: "10", label: "10 days", fill: "#1757ac", text: "#ffffff" },
  { key: "15", label: "15 days", fill: "#0e3d7e", text: "#ffffff" },
  NO_WINDOW,
  NO_LAW,
];

export type GymTile = { code: string; state: string; method: string; days: number | null; window: string };
export const GYM_TILES: GymTile[] = GYM_STATE_ROWS.map((r) => {
  const state = r[0]!, code = CODE[state], win = r[2]!;
  if (!code || !GRID[code]) throw new Error(`gym map: no tile for ${state}`);
  const days = /^\d+/.test(win) ? parseInt(win, 10) : null;
  const window = win === "—" ? "nolaw" : days === null ? "nowindow" : String(days);
  const method = window === "nolaw" || window === "nowindow" ? window : CERTIFIED_OR_IN_PERSON.has(code) ? "certified" : EMAIL_OR_ONLINE.has(code) ? "online" : "written";
  return { code, state, method, days, window };
});
export const gymCount = (field: "method" | "window", key: string) => GYM_TILES.filter((t) => t[field] === key).length;

const T = 54, GAP = 4, X0 = 23, Y0 = 52;
function tileMap(id: string, title: string, field: "method" | "window", cats: Cat[], note: string): string {
  const byKey = new Map(cats.map((c) => [c.key, c]));
  const tiles = GYM_TILES.map((t) => {
    const [cx, cy] = GRID[t.code]!, c = byKey.get(t[field]);
    if (!c) throw new Error(`gym map: no colour for ${t.state} (${t[field]})`);
    const x = X0 + cx * (T + GAP), y = Y0 + cy * (T + GAP);
    const sub = field === "window" && t.days !== null;
    return `<rect x="${x}" y="${y}" width="${T}" height="${T}" rx="5" fill="${c.fill}"${c.dashed ? ' stroke="#8a8a8a" stroke-width="1.5" stroke-dasharray="4 3"' : ""}/>
<text x="${x + T / 2}" y="${y + (sub ? 25 : 33)}" text-anchor="middle" font-size="16" font-weight="600" fill="${c.text}">${t.code}</text>${sub ? `<text x="${x + T / 2}" y="${y + 43}" text-anchor="middle" font-size="12" fill="${c.text}">${t.days}</text>` : ""}`;
  }).join("\n");
  const top = Y0 + 8 * (T + GAP) + 14, colW = 318;
  const legend = cats.map((c, i) => {
    const x = X0 + (i % 2) * colW, y = top + Math.floor(i / 2) * 26;
    return `<rect x="${x}" y="${y}" width="16" height="16" rx="3" fill="${c.fill}"${c.dashed ? ' stroke="#8a8a8a" stroke-width="1.2" stroke-dasharray="3 2"' : ""}/>
<text x="${x + 24}" y="${y + 13}" font-size="13" fill="#191919">${c.label} (${gymCount(field, c.key)})</text>`;
  }).join("\n");
  const h = top + Math.ceil(cats.length / 2) * 26 + 34;
  return `<svg viewBox="0 0 680 ${h}" xmlns="http://www.w3.org/2000/svg" font-family="Inter, 'Helvetica Neue', Arial, sans-serif" role="img" aria-labelledby="${id}-t">
<title id="${id}-t">${title}</title>
<rect width="680" height="${h}" fill="#ffffff"/>
<text x="${X0}" y="30" font-size="17" font-weight="600" fill="#191919">${title}</text>
${tiles}
${legend}
<text x="${X0}" y="${h - 14}" font-size="11.5" fill="#666666">${note}</text>
</svg>`;
}

const NOTE = "Source: Sendpaper's reading of each state's law, checked November 3, 2026. sendmypaper.com";
export const GYM_METHOD_MAP_SVG = tileMap("gymm", "How the law lets you cancel a gym contract in the cooling-off window", "method", METHOD_CATS, NOTE);
export const GYM_WINDOW_MAP_SVG = tileMap("gymw", "Gym contract cooling-off window by state, in days", "window", WINDOW_CATS, NOTE);
