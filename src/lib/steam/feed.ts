import { headerArt, type PersonaStatus, type SteamGame, type SteamProfile } from "@/lib/steam/types";

// ─── Steam's public profile feed (no key needed) ─────────────────────────────
// steamcommunity.com/profiles/<id>/?xml=1: the public profile as XML — name,
// avatar, status, member since, the summary line, and the games played in the
// last two weeks. It's Steam's own published format, not a scraped page. Used
// when there's no API key (or the API is down); it has no library, friends or
// achievements, so those stay "needs the key".

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Entities to characters. */
export function decode(text: string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    }
    return ENTITIES[code.toLowerCase()] ?? all;
  });
}

/** A tag's text (CDATA unwrapped, entities decoded, trimmed), or null if it's not there. */
export function tag(xml: string, name: string): string | null {
  const m = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  if (!m) return null;
  const inner = m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim();
  return decode(inner);
}

/** Plain text from a bit of profile HTML (line breaks kept as spaces, tags dropped). */
export function plain(html: string) {
  return decode(html.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, ""))
    .replace(/\s+/g, " ")
    .trim();
}

const STATES: Record<string, PersonaStatus> = { online: "online", offline: "offline", "in-game": "online", busy: "busy", away: "away", snooze: "snooze" };

/** The profile from the feed; null if it isn't a profile (private, or not found). */
export function parseProfileFeed(xml: string, steamId: string): { profile: SteamProfile; recent: SteamGame[] } | null {
  // The profile's own fields come first; groups (which have summaries and avatars of their own) after.
  const head = xml.split(/<mostPlayedGames>|<groups>/)[0];
  if (!/<profile>/.test(head) || tag(head, "steamID64") !== steamId) return null;
  const state = (tag(head, "onlineState") ?? "offline").toLowerCase();
  const message = tag(head, "stateMessage") ?? "";
  // "In-Game<br/>Elden Ring" when playing.
  const playingName = state === "in-game" ? plain(message.split(/<br\s*\/?>/i)[1] ?? "") : "";
  const hours = Number(tag(head, "hoursPlayed2Wk"));

  const recent: SteamGame[] = [];
  for (const block of xml.match(/<mostPlayedGame>[\s\S]*?<\/mostPlayedGame>/g) ?? []) {
    const link = tag(block, "gameLink") ?? "";
    const appid = Number(link.match(/\/app\/(\d+)/)?.[1]);
    const name = tag(block, "gameName");
    if (!Number.isInteger(appid) || appid <= 0 || !name) continue;
    const minutes2Weeks = Math.round(Number(tag(block, "hoursPlayed")) * 60) || 0;
    const minutes = Math.round(Number((tag(block, "hoursOnRecord") ?? "").replace(/,/g, "")) * 60) || 0;
    recent.push({ appid, name, minutes, minutes2Weeks, lastPlayed: null, icon: tag(block, "gameIcon") || null, header: headerArt(appid), hasStats: !!tag(block, "statsName") });
  }

  const summary = tag(head, "summary");
  return {
    profile: {
      steamId,
      name: tag(head, "steamID") ?? "",
      avatar: tag(head, "avatarFull") ?? "",
      profileUrl: `https://steamcommunity.com/profiles/${steamId}`,
      status: STATES[state] ?? "offline",
      playing: playingName ? { appid: null, name: playingName } : null,
      memberSince: tag(head, "memberSince") || null,
      country: null,
      level: null,
      summary: summary ? plain(summary) || null : null,
      gameCount: null,
      hours2Weeks: Number.isFinite(hours) ? hours : null,
    },
    recent,
  };
}
