import type { SteamGame } from "@/lib/steam/types";

// ─── A favourite game, found in the Steam library ────────────────────────────
// The favourites are the portfolio's own list (src/data/games.ts); their hours
// come from the Steam library when the same game is there. Only an exact name
// (after tidying: case, ™, punctuation, roman numerals) or a listed alias
// counts — never a near miss, so a sequel's hours are never put on the
// original (Hades isn't Hades II).

const ROMAN: Record<string, string> = { ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7", viii: "8", ix: "9" };

/** A name tidied for comparing: "DARK SOULS™ III" → "dark souls 3". */
export function tidy(name: string) {
  return name
    .toLowerCase()
    .replace(/[™®©]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .map((w) => ROMAN[w] ?? w)
    .join(" ");
}

/** Short names the favourites use for games Steam lists by their full names. */
const ALIASES: Record<string, string[]> = {
  "gta 5": ["grand theft auto 5", "grand theft auto 5 legacy", "grand theft auto 5 enhanced"],
  "cs go": ["counter strike 2", "counter strike global offensive"],
  "the witcher 3": ["the witcher 3 wild hunt"],
  "the witch s house": ["the witch s house mv"],
};

/** The library's copy of a favourite (the most played, if Steam has more than one edition), or null. */
export function findInLibrary(favourite: string, library: SteamGame[]) {
  const want = tidy(favourite);
  const names = new Set([want, ...(ALIASES[want] ?? [])]);
  let best: SteamGame | null = null;
  for (const g of library) if (names.has(tidy(g.name)) && (!best || g.minutes > best.minutes)) best = g;
  return best;
}

/** "1,204 h", "45 min", or "—" for never. */
export function hours(minutes: number) {
  if (minutes <= 0) return "—";
  if (minutes < 60) return `${minutes} min`;
  const h = minutes / 60;
  return `${h < 10 ? h.toFixed(1) : Math.round(h).toLocaleString("en-GB")} h`;
}
