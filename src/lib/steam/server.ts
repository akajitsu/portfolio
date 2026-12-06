import { parseAchievementsPage, parseBadgesPage, parseFriendsPage, parseProfilePage, parseReviewsPage, parseScreenshotsPage, type ProfilePage } from "@/lib/steam/community";
import { parseProfileFeed } from "@/lib/steam/feed";
import {
  headerArt,
  type Achievement,
  type GameAchievements,
  type GameProgress,
  type PersonaStatus,
  type SteamAchievements,
  type SteamBadges,
  type SteamFriend,
  type SteamFriends,
  type SteamGame,
  type SteamLibrary,
  type SteamProfile,
  type SteamRecent,
  type SteamResult,
  type SteamReviews,
  type SteamScreenshots,
  type Unavailable,
  type Unlock,
} from "@/lib/steam/types";

// ─── Steam, read on the server ───────────────────────────────────────────────
// Only ever imported by the /api/steam route handlers. The Web API key comes
// from the server's environment (STEAM_API_KEY) and never leaves it: it isn't
// in any answer, any error or any log. Only the portfolio owner's own account
// is read (the id is fixed here, not taken from the request), so the route
// can't be used to look anyone else up.
//
// Without a key, everything comes from what the public profile shows anyone:
// Steam's XML profile feed and the profile's own pages on steamcommunity.com
// (the profile, friends, badges, reviews, screenshots, each game's
// achievements; see community.ts). Steam shows the full game list only to
// signed-in visitors, so the library is then the games the profile names.
//
// Each answer is kept for a while (and served past its time, for up to a day,
// if Steam stops answering), the same question asked twice at once goes to
// Steam once, a "slow down" from Steam pauses all calls for a few minutes,
// and each visitor can only ask so often. The answers also carry CDN cache
// headers, so most visits never reach this code at all.

/** The portfolio owner's Steam account (public). */
export const STEAM_ID = "76561198423318475";

const API = "https://api.steampowered.com";
const COMMUNITY = `https://steamcommunity.com/profiles/${STEAM_ID}`;
const FEED = `${COMMUNITY}/?xml=1`;
const STORE = "https://store.steampowered.com/api/appdetails";
const TIMEOUT = 8000;
const MIN = 60_000;

/** How long each answer is kept before asking Steam again (ms). */
export const TTL = { profile: 5 * MIN, library: 60 * MIN, recent: 15 * MIN, friends: 60 * MIN, achievements: 6 * 60 * MIN, game: 60 * MIN, schema: 24 * 60 * MIN, page: 10 * MIN, badges: 6 * 60 * MIN, reviews: 6 * 60 * MIN, screenshots: 6 * 60 * MIN, name: 7 * 24 * 60 * MIN };
/** Past its time, a kept answer still stands in while Steam can't be reached — for up to this long. */
const STALE = 24 * 60 * MIN;
/** After Steam says "too many requests", no calls for this long. */
const COOL_DOWN = 5 * MIN;
/** The most-played games with achievements counted in the overview. */
const ACHIEVEMENT_GAMES = 10;
/** Without the key: the games whose achievement pages are read for the overview. */
const PUBLIC_ACHIEVEMENT_GAMES = 14;
const MAX_FRIENDS = 200;
const MAX_SCREENSHOTS = 24;

class Fail extends Error {
  readonly reason: Unavailable["reason"];
  constructor(reason: Unavailable["reason"], message: string) {
    super(message);
    this.reason = reason;
  }
}

const NO_KEY = "Showing this needs the Steam Web API key on the server — it hasn't been added yet.";
const hasKey = () => !!process.env.STEAM_API_KEY?.trim();

// ── Keeping answers ──────────────────────────────────────────────────────────

type Kept = { value: unknown; at: number; until: number };
const cache = new Map<string, Kept>();
const pending = new Map<string, Promise<{ value: unknown; at: number }>>();
let coolUntil = 0;

/** The answer to `key`: kept if fresh, else loaded (once, however many ask), else the last good one while Steam's away. */
async function kept<T>(key: string, ttl: number, load: () => Promise<T>): Promise<{ value: T; at: number }> {
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.until > now) return { value: hit.value as T, at: hit.at };
  const going = pending.get(key);
  if (going) return going as Promise<{ value: T; at: number }>;
  const run = (async () => {
    try {
      if (Date.now() < coolUntil) throw new Fail("rate-limited", "Steam asked for a pause — back in a few minutes.");
      const value = await load();
      const at = Date.now();
      cache.set(key, { value, at, until: at + ttl });
      if (cache.size > 400) cache.delete(cache.keys().next().value!);
      return { value, at };
    } catch (e) {
      // Steam is down, slow or busy: the last good answer stands in. (Not when the profile has gone private.)
      const transient = !(e instanceof Fail) || e.reason === "unavailable" || e.reason === "rate-limited";
      if (hit && transient && now - hit.at < STALE) {
        // …for a minute before trying Steam again, so an outage doesn't make every visit wait on it.
        hit.until = Date.now() + MIN;
        return { value: hit.value, at: hit.at };
      }
      throw e;
    } finally {
      pending.delete(key);
    }
  })();
  pending.set(key, run);
  return run as Promise<{ value: T; at: number }>;
}

/** Forget everything kept (tests). */
export function resetSteamCache() {
  cache.clear();
  pending.clear();
  coolUntil = 0;
  visits.clear();
  names.clear();
}

// ── Asking Steam ─────────────────────────────────────────────────────────────

async function get(url: URL, accept: string) {
  try {
    return await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT), headers: { accept, "accept-language": "en" } });
  } catch {
    throw new Fail("unavailable", "Steam didn't answer in time.");
  }
}

/** One of the profile's public pages (in English), as HTML. */
async function page(path: string): Promise<string> {
  const url = new URL(`${COMMUNITY}/${path}`);
  url.searchParams.set("l", "english");
  const res = await get(url, "text/html");
  if (res.status === 429) {
    coolUntil = Date.now() + COOL_DOWN;
    throw new Fail("rate-limited", "Steam asked for a pause — back in a few minutes.");
  }
  // Steam sends visitors who aren't signed in to its login page for what it keeps to signed-in users.
  if (/steamcommunity\.com\/login\b/.test(res.url)) throw new Fail("private", "Steam shows this only to signed-in visitors.");
  if (res.status === 404) throw new Fail("not-found", "Steam has nothing for this.");
  if (!res.ok) throw new Fail("unavailable", `Steam answered with an error (${res.status}).`);
  return res.text();
}

/** One Steam Web API call (with the key from the environment, unless `keyless`). */
async function api<T>(path: string, params: Record<string, string | number>, { keyless = false } = {}): Promise<T> {
  const key = process.env.STEAM_API_KEY?.trim();
  if (!keyless && !key) throw new Fail("no-key", NO_KEY);
  const url = new URL(`${API}/${path}/`);
  if (!keyless) url.searchParams.set("key", key!);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  const res = await get(url, "application/json");
  if (res.status === 429) {
    coolUntil = Date.now() + COOL_DOWN;
    throw new Fail("rate-limited", "Steam asked for a pause — back in a few minutes.");
  }
  if (res.status === 401 || res.status === 403) {
    const body = await res.text().catch(() => "");
    // A key Steam won't take looks like this; anything else is a part of the profile that isn't public.
    if (/verify your\s*(<[^>]+>)?\s*key=/i.test(body)) throw new Fail("unavailable", "Steam didn't accept the server's API key.");
    throw new Fail("private", "This part of the Steam profile isn't public.");
  }
  if (res.status === 400 || res.status === 404) throw new Fail("not-found", "Steam has nothing for this.");
  if (!res.ok) throw new Fail("unavailable", `Steam answered with an error (${res.status}).`);
  try {
    return (await res.json()) as T;
  } catch {
    throw new Fail("unavailable", "Steam's answer couldn't be read.");
  }
}

/** Runs `work` over `items`, a few at a time (gentle on Steam). */
async function few<A, B>(items: A[], width: number, work: (item: A) => Promise<B>) {
  const out: B[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(width, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await work(items[i]);
      }
    }),
  );
  return out;
}

const STATUS: PersonaStatus[] = ["offline", "online", "busy", "away", "snooze", "looking to trade", "looking to play"];
const ms = (unix: number | undefined | null) => (unix && unix > 0 ? unix * 1000 : null);
const icon = (appid: number, hash: string | undefined) => (hash ? `https://media.steampowered.com/steamcommunity/public/images/apps/${appid}/${hash}.jpg` : null);

type RawPlayer = { steamid: string; personaname?: string; avatarfull?: string; profileurl?: string; personastate?: number; gameextrainfo?: string; gameid?: string; timecreated?: number; loccountrycode?: string };
type RawGame = { appid: number; name?: string; playtime_forever?: number; playtime_2weeks?: number; rtime_last_played?: number; img_icon_url?: string; has_community_visible_stats?: boolean };

const game = (g: RawGame): SteamGame => ({
  appid: g.appid,
  name: g.name || `App ${g.appid}`,
  minutes: g.playtime_forever ?? 0,
  minutes2Weeks: g.playtime_2weeks ?? 0,
  lastPlayed: ms(g.rtime_last_played),
  icon: icon(g.appid, g.img_icon_url),
  header: headerArt(g.appid),
  hasStats: !!g.has_community_visible_stats,
});

async function players(ids: string[]) {
  const out: RawPlayer[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const r = await api<{ response?: { players?: RawPlayer[] } }>("ISteamUser/GetPlayerSummaries/v2", { steamids: ids.slice(i, i + 100).join(",") });
    out.push(...(r.response?.players ?? []));
  }
  return out;
}

// ── The sections ─────────────────────────────────────────────────────────────

const libraryData = () =>
  kept("library", TTL.library, async (): Promise<SteamLibrary> => {
    const r = await api<{ response?: { game_count?: number; games?: RawGame[] } }>("IPlayerService/GetOwnedGames/v1", { steamid: STEAM_ID, include_appinfo: 1, include_played_free_games: 1 });
    // A private game list answers with an empty response.
    if (!r.response || r.response.game_count === undefined) throw new Fail("private", "The game library isn't public on Steam.");
    const games = (r.response.games ?? []).map(game).sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name));
    return { count: r.response.game_count, totalMinutes: games.reduce((n, g) => n + g.minutes, 0), games };
  });

const feedData = () =>
  kept("feed", TTL.profile, async () => {
    const res = await get(new URL(FEED), "application/xml, text/xml");
    if (res.status === 429) {
      coolUntil = Date.now() + COOL_DOWN;
      throw new Fail("rate-limited", "Steam asked for a pause — back in a few minutes.");
    }
    if (!res.ok) throw new Fail("unavailable", `Steam answered with an error (${res.status}).`);
    const parsed = parseProfileFeed(await res.text(), STEAM_ID);
    if (!parsed) throw new Fail("private", "The Steam profile isn't public.");
    return parsed;
  });

const recentData = () =>
  kept("recent", TTL.recent, async (): Promise<SteamRecent> => {
    const r = await api<{ response?: { total_count?: number; games?: RawGame[] } }>("IPlayerService/GetRecentlyPlayedGames/v1", { steamid: STEAM_ID, count: 0 });
    if (!r.response || r.response.total_count === undefined) throw new Fail("private", "Recent games aren't public on Steam.");
    const games = (r.response.games ?? []).map(game).sort((a, b) => b.minutes2Weeks - a.minutes2Weeks);
    return { minutes2Weeks: games.reduce((n, g) => n + g.minutes2Weeks, 0), games };
  });

/** With the key: the API (falling back to the public feed if the API's down); without it: the feed. */
const profileData = () =>
  kept("profile", TTL.profile, async (): Promise<{ data: SteamProfile; source: "api" | "public-feed" | "public-profile" }> => {
    if (hasKey()) {
      try {
        const [me] = await players([STEAM_ID]);
        if (!me) throw new Fail("not-found", "Steam has no such profile.");
        const [level, library, recent] = await Promise.all([
          api<{ response?: { player_level?: number } }>("IPlayerService/GetSteamLevel/v1", { steamid: STEAM_ID }).catch(() => null),
          libraryData().catch(() => null),
          recentData().catch(() => null),
        ]);
        const [feed, pg] = await Promise.all([feedData().catch(() => null), profilePage().catch(() => null)]);
        return {
          source: "api",
          data: {
            steamId: STEAM_ID,
            name: me.personaname ?? "",
            avatar: me.avatarfull ?? "",
            profileUrl: me.profileurl ?? `https://steamcommunity.com/profiles/${STEAM_ID}`,
            status: STATUS[me.personastate ?? 0] ?? "offline",
            playing: me.gameextrainfo ? { appid: Number(me.gameid) || null, name: me.gameextrainfo } : null,
            memberSince: ms(me.timecreated) ?? feed?.value.profile.memberSince ?? null,
            country: me.loccountrycode ?? null,
            level: level?.response?.player_level ?? null,
            summary: feed?.value.profile.summary ?? null,
            gameCount: library?.value.count ?? null,
            hours2Weeks: recent ? Math.round((recent.value.minutes2Weeks / 60) * 10) / 10 : (feed?.value.profile.hours2Weeks ?? null),
            ...pageExtras(pg?.value ?? null),
          },
        };
      } catch (e) {
        if (e instanceof Fail && (e.reason === "private" || e.reason === "not-found")) throw e;
        // The API's down (or the key's refused): the public feed still has the profile.
      }
    }
    // No key (or the API's down): the feed and the profile page, each filling in what the other lacks.
    const [feed, pg] = await Promise.all([feedData().then((r) => r.value, (e: unknown) => e), profilePage().then((r) => r.value, (e: unknown) => e)]);
    const f = feed instanceof Error || !feed ? null : (feed as Awaited<ReturnType<typeof feedData>>["value"]);
    const p = pg instanceof Error || !pg ? null : (pg as ProfilePage);
    if (!f && !p) throw feed instanceof Error ? feed : pg;
    if (!p) return { source: "public-feed", data: f!.profile };
    const fromFeed = f?.profile;
    const hours = fromFeed?.hours2Weeks ?? (p.recent.minutes2Weeks !== null ? Math.round((p.recent.minutes2Weeks / 60) * 10) / 10 : null);
    return {
      source: "public-profile",
      data: {
        steamId: STEAM_ID,
        name: fromFeed?.name || p.name,
        avatar: fromFeed?.avatar || p.avatar || "",
        profileUrl: `https://steamcommunity.com/profiles/${STEAM_ID}`,
        status: fromFeed?.status ?? p.status,
        playing: fromFeed?.playing ?? p.playing,
        memberSince: fromFeed?.memberSince ?? null,
        country: null,
        level: p.level,
        summary: fromFeed?.summary ?? p.summary,
        gameCount: p.counts.games ?? null,
        hours2Weeks: hours,
        ...pageExtras(p),
      },
    };
  });

/** What only the profile page shows: its counts, the favourite badge, the group, the avatar's frame. */
function pageExtras(p: ProfilePage | null): Pick<SteamProfile, "counts" | "favoriteBadge" | "group" | "avatarFrame"> {
  return p ? { counts: p.counts, favoriteBadge: p.favoriteBadge, group: p.group, avatarFrame: p.avatarFrame } : {};
}

const friendsData = () =>
  kept("friends", TTL.friends, async (): Promise<SteamFriends> => {
    const r = await api<{ friendslist?: { friends?: { steamid: string; friend_since?: number }[] } }>("ISteamUser/GetFriendList/v1", { steamid: STEAM_ID, relationship: "friend" });
    const list = r.friendslist?.friends;
    if (!list) throw new Fail("private", "The friends list isn't public on Steam.");
    const since = new Map(list.map((f) => [f.steamid, ms(f.friend_since)]));
    const people = await players(list.slice(0, MAX_FRIENDS).map((f) => f.steamid));
    const rank = (f: SteamFriend) => (f.playing ? 0 : f.status !== "offline" ? 1 : 2);
    const friends = people
      .map(
        (p): SteamFriend => ({
          steamId: p.steamid,
          name: p.personaname ?? "",
          avatar: p.avatarfull ?? "",
          profileUrl: p.profileurl ?? `https://steamcommunity.com/profiles/${p.steamid}`,
          status: STATUS[p.personastate ?? 0] ?? "offline",
          playing: p.gameextrainfo ?? null,
          since: since.get(p.steamid) ?? null,
        }),
      )
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
    return { count: list.length, friends };
  });

type RawPlayerAchievements = { playerstats?: { gameName?: string; achievements?: { apiname: string; achieved: number; unlocktime?: number; name?: string; description?: string }[]; success?: boolean } };

const playerAchievements = (appid: number) => kept(`player-ach:${appid}`, TTL.game, () => api<RawPlayerAchievements>("ISteamUserStats/GetPlayerAchievements/v1", { steamid: STEAM_ID, appid, l: "english" }));

const achievementsData = () =>
  kept("achievements", TTL.achievements, async (): Promise<SteamAchievements> => {
    const library = (await libraryData()).value;
    const candidates = library.games.filter((g) => g.hasStats && g.minutes > 0).slice(0, ACHIEVEMENT_GAMES);
    const rows = await few(candidates, 3, async (g) => {
      try {
        const r = (await playerAchievements(g.appid)).value;
        const list = r.playerstats?.achievements ?? [];
        if (!list.length) return null;
        const got = list.filter((a) => a.achieved);
        const unlocks: Unlock[] = got.filter((a) => a.unlocktime).map((a) => ({ appid: g.appid, game: g.name, name: a.name || a.apiname, description: a.description ?? "", unlockedAt: (a.unlocktime ?? 0) * 1000 }));
        const progress: GameProgress = { appid: g.appid, name: g.name, header: g.header, unlocked: got.length, total: list.length, lastUnlock: unlocks.reduce<number | null>((m, u) => Math.max(m ?? 0, u.unlockedAt), null) };
        return { progress, unlocks };
      } catch (e) {
        if (e instanceof Fail && e.reason === "private") throw e;
        return null; // a game without achievements (or a hiccup on one game) is just left out
      }
    });
    const found = rows.filter((r): r is NonNullable<typeof r> => !!r);
    const games = found.map((r) => r.progress);
    return {
      games,
      unlocked: games.reduce((n, g) => n + g.unlocked, 0),
      total: games.reduce((n, g) => n + g.total, 0),
      perfect: games.filter((g) => g.total > 0 && g.unlocked === g.total).length,
      recent: found
        .flatMap((r) => r.unlocks)
        .sort((a, b) => b.unlockedAt - a.unlockedAt)
        .slice(0, 12),
    };
  });

type RawSchema = { game?: { gameName?: string; availableGameStats?: { achievements?: { name: string; displayName?: string; description?: string; icon?: string; icongray?: string; hidden?: number }[] } } };
type RawPercent = { achievementpercentages?: { achievements?: { name: string; percent: number | string }[] } };

const gameData = (appid: number) =>
  kept(`game:${appid}`, TTL.game, async (): Promise<GameAchievements> => {
    const library = (await libraryData()).value;
    const owned = library.games.find((g) => g.appid === appid);
    if (!owned) throw new Fail("not-found", "That game isn't in the library.");
    const [mine, schema, global] = await Promise.all([
      playerAchievements(appid).then((r) => r.value),
      kept(`schema:${appid}`, TTL.schema, () => api<RawSchema>("ISteamUserStats/GetSchemaForGame/v2", { appid, l: "english" })).then((r) => r.value).catch(() => null),
      kept(`global:${appid}`, TTL.schema, () => api<RawPercent>("ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2", { gameid: appid }, { keyless: true }))
        .then((r) => r.value)
        .catch(() => null),
    ]);
    const list = mine.playerstats?.achievements ?? [];
    if (!list.length) throw new Fail("not-found", "This game has no achievements.");
    const info = new Map((schema?.game?.availableGameStats?.achievements ?? []).map((a) => [a.name, a]));
    const rarity = new Map((global?.achievementpercentages?.achievements ?? []).map((a) => [a.name, Number(a.percent)]));
    const achievements: Achievement[] = list.map((a) => {
      const s = info.get(a.apiname);
      const r = rarity.get(a.apiname);
      return {
        id: a.apiname,
        name: a.name || s?.displayName || a.apiname,
        description: a.description || s?.description || "",
        icon: s?.icon ?? null,
        iconLocked: s?.icongray ?? null,
        unlockedAt: a.achieved ? ms(a.unlocktime) ?? 0 : null,
        hidden: !!s?.hidden,
        rarity: r !== undefined && Number.isFinite(r) ? Math.round(r * 10) / 10 : null,
      };
    });
    // Unlocked first (latest first), then the rest, rarest first.
    achievements.sort((a, b) => (b.unlockedAt !== null ? 1 : 0) - (a.unlockedAt !== null ? 1 : 0) || (b.unlockedAt ?? 0) - (a.unlockedAt ?? 0) || (a.rarity ?? 101) - (b.rarity ?? 101));
    return { appid, name: owned.name, header: owned.header, unlocked: achievements.filter((a) => a.unlockedAt !== null).length, total: achievements.length, achievements };
  });

// ── Without the key: what the public profile shows ──────────────────────────

/** Game names seen on any page read so far (the reviews page, say, shows only art). */
const names = new Map<number, string>();
const learn = (appid: number, name: string | null | undefined) => {
  if (name && !names.has(appid)) names.set(appid, name);
};

/** A game's name: one already seen, else the store's (kept a week), else a plain stand-in. */
async function nameFor(appid: number): Promise<string> {
  const known = names.get(appid);
  if (known) return known;
  try {
    const r = await kept(`name:${appid}`, TTL.name, async () => {
      const url = new URL(STORE);
      url.searchParams.set("appids", String(appid));
      url.searchParams.set("filters", "basic");
      url.searchParams.set("l", "english");
      const res = await get(url, "application/json");
      if (!res.ok) throw new Fail("unavailable", "The store didn't answer.");
      const body = (await res.json().catch(() => null)) as Record<string, { success?: boolean; data?: { name?: string } }> | null;
      const name = body?.[String(appid)]?.data?.name;
      if (!name) throw new Fail("not-found", "No such game in the store.");
      return name;
    });
    learn(appid, r.value);
    return r.value;
  } catch {
    return `App ${appid}`;
  }
}

const profilePage = () =>
  kept("page:profile", TTL.page, async (): Promise<ProfilePage> => {
    const p = parseProfilePage(await page(""), STEAM_ID);
    if (p === "private") throw new Fail("private", "The Steam profile isn't public.");
    if (!p) throw new Fail("unavailable", "Steam's profile page couldn't be read.");
    for (const g of p.recent.games) learn(g.appid, g.name);
    for (const a of p.showcase?.rarest ?? []) learn(a.appid, a.game);
    return p;
  });

const gamePage = (appid: number) =>
  kept(`page:achievements:${appid}`, TTL.game, async (): Promise<GameAchievements> => {
    const g = parseAchievementsPage(await page(`achievements/${appid}/`), STEAM_ID, appid);
    if (!g) throw new Fail("not-found", "This game has no achievements to show.");
    if (g.name) learn(appid, g.name);
    else g.name = await nameFor(appid);
    return g;
  });

const reviewsData = () =>
  kept("reviews", TTL.reviews, async (): Promise<SteamReviews> => {
    await profilePage().catch(() => null); // its names save asking the store
    const r = parseReviewsPage(await page("recommended/"));
    const reviews = await few(r.reviews, 3, async (x) => ({ ...x, name: x.name ?? (await nameFor(x.appid)) }));
    return { count: r.count ?? reviews.length, reviews };
  });

const screenshotsData = () =>
  kept("screenshots", TTL.screenshots, async (): Promise<SteamScreenshots> => {
    const s = parseScreenshotsPage(await page("screenshots/"));
    for (const [appid, name] of s.games) learn(appid, name);
    const shots = await few(s.shots.slice(0, MAX_SCREENSHOTS), 3, async (x) => ({ ...x, game: x.game ?? (x.appid !== null ? await nameFor(x.appid) : null) }));
    const counted = await profilePage().then((p) => p.value.counts.screenshots ?? null).catch(() => null);
    return { count: Math.max(counted ?? 0, s.shots.length), shots };
  });

const badgesData = () =>
  kept("badges", TTL.badges, async (): Promise<SteamBadges> => {
    const b = parseBadgesPage(await page("badges/"));
    const pg = await profilePage().then((p) => p.value).catch(() => null);
    return { level: b.level ?? pg?.level ?? null, xp: b.xp, count: Math.max(pg?.counts.badges ?? 0, b.badges.length), badges: b.badges };
  });

/** The recent games: the profile's recent activity, with the feed's two-week hours. */
const publicRecent = () =>
  kept("recent:public", TTL.recent, async (): Promise<SteamRecent> => {
    const [pg, feed] = await Promise.all([profilePage(), feedData().catch(() => null)]);
    const lately = new Map((feed?.value.recent ?? []).map((g) => [g.appid, g]));
    const games = pg.value.recent.games.map((g) => {
      const f = lately.get(g.appid);
      lately.delete(g.appid);
      return f ? { ...g, minutes2Weeks: Math.max(g.minutes2Weeks, f.minutes2Weeks), minutes: Math.max(g.minutes, f.minutes) } : g;
    });
    games.push(...lately.values());
    const fromFeed = feed?.value.profile.hours2Weeks;
    const minutes2Weeks = pg.value.recent.minutes2Weeks ?? (fromFeed !== null && fromFeed !== undefined ? Math.round(fromFeed * 60) : games.reduce((n, g) => n + g.minutes2Weeks, 0));
    return { minutes2Weeks, games };
  });

/**
 * The library as the public profile shows it: the count of games, and every
 * game the profile names anywhere — recent activity, the achievement
 * showcase, reviews, screenshots — with the hours it gives for each.
 */
const publicLibrary = () =>
  kept("library:public", TTL.page, async (): Promise<SteamLibrary> => {
    const pg = (await profilePage()).value;
    const [feed, reviews, shots] = await Promise.all([feedData().catch(() => null), reviewsData().catch(() => null), screenshotsData().catch(() => null)]);
    const games = new Map<number, SteamGame>();
    const add = (appid: number, part: Partial<SteamGame>) => {
      const had = games.get(appid);
      const base: SteamGame = had ?? { appid, name: "", minutes: 0, minutes2Weeks: 0, lastPlayed: null, icon: null, header: headerArt(appid), hasStats: false };
      games.set(appid, {
        ...base,
        name: base.name || part.name || "",
        minutes: Math.max(base.minutes, part.minutes ?? 0),
        minutes2Weeks: Math.max(base.minutes2Weeks, part.minutes2Weeks ?? 0),
        lastPlayed: Math.max(base.lastPlayed ?? 0, part.lastPlayed ?? 0) || null,
        icon: base.icon ?? part.icon ?? null,
        hasStats: base.hasStats || !!part.hasStats,
        progress: base.progress ?? part.progress ?? null,
        recommended: base.recommended ?? part.recommended ?? null,
      });
    };
    for (const g of pg.recent.games) add(g.appid, g);
    for (const g of feed?.value.recent ?? []) add(g.appid, g);
    for (const a of pg.showcase?.rarest ?? []) add(a.appid, { name: a.game, hasStats: true });
    for (const r of reviews?.value.reviews ?? []) add(r.appid, { name: r.name, minutes: r.minutes ?? 0, recommended: r.recommended });
    for (const s of shots?.value.shots ?? []) if (s.appid !== null) add(s.appid, { name: s.game ?? "" });
    const list = await few([...games.values()], 3, async (g) => (g.name ? g : { ...g, name: await nameFor(g.appid) }));
    list.sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name));
    return { count: Math.max(pg.counts.games ?? 0, list.length), totalMinutes: list.reduce((n, g) => n + g.minutes, 0), games: list, complete: false };
  });

const publicFriends = () =>
  kept("friends:public", TTL.friends, async (): Promise<SteamFriends> => {
    const html = await page("friends/");
    const list = parseFriendsPage(html);
    const pg = await profilePage().then((p) => p.value).catch(() => null);
    if (!list.length && /profile_private_info|friends list is private/i.test(html)) throw new Fail("private", "The friends list isn't public on Steam.");
    const levels = new Map((pg?.topFriends ?? []).map((f) => [f.steamId, f.level ?? null]));
    const rank = (f: SteamFriend) => (f.playing ? 0 : f.status !== "offline" ? 1 : 2);
    const friends = list.map((f) => ({ ...f, level: levels.get(f.steamId) ?? null })).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
    return { count: Math.max(pg?.counts.friends ?? 0, friends.length), friends };
  });

/**
 * Achievements as the public profile shows them: the totals and the rarest
 * from its showcase, and progress in the games it names (each game's own
 * achievements page, a few read at a time).
 */
const publicAchievements = () =>
  kept("achievements:public", TTL.achievements, async (): Promise<SteamAchievements> => {
    const pg = (await profilePage()).value;
    const feed = await feedData().catch(() => null);
    const order: number[] = [];
    const take = (appid: number) => !order.includes(appid) && order.push(appid);
    for (const g of pg.recent.games) if (g.hasStats) take(g.appid);
    for (const a of pg.showcase?.rarest ?? []) take(a.appid);
    for (const g of feed?.value.recent ?? []) if (g.hasStats) take(g.appid);
    // Then the other games the profile names, most played first (one without achievements is just skipped).
    for (const g of (await publicLibrary().catch(() => null))?.value.games ?? []) take(g.appid);
    const read = await few(order.slice(0, PUBLIC_ACHIEVEMENT_GAMES), 2, (appid) => gamePage(appid).then((r) => r.value).catch((e) => (e instanceof Fail && e.reason === "rate-limited" ? Promise.reject(e) : null)));
    const found = read.filter((g): g is GameAchievements => !!g && g.total > 0);
    const games: GameProgress[] = found
      .map((g) => ({ appid: g.appid, name: g.name, header: g.header, unlocked: g.unlocked, total: g.total, lastUnlock: g.achievements.reduce<number | null>((m, a) => (a.unlockedAt ? Math.max(m ?? 0, a.unlockedAt) : m), null) }))
      .sort((a, b) => b.unlocked - a.unlocked || a.name.localeCompare(b.name));
    const recent: Unlock[] = found
      .flatMap((g) => g.achievements.filter((a) => a.unlockedAt).map((a) => ({ appid: g.appid, game: g.name, name: a.name, description: a.description, unlockedAt: a.unlockedAt! })))
      .sort((a, b) => b.unlockedAt - a.unlockedAt)
      .slice(0, 12);
    const unlocked = games.reduce((n, g) => n + g.unlocked, 0);
    return {
      games,
      unlocked,
      total: games.reduce((n, g) => n + g.total, 0),
      perfect: games.filter((g) => g.total > 0 && g.unlocked === g.total).length,
      recent,
      overall: { unlocked: pg.showcase?.unlocked ?? unlocked, games: pg.showcase?.games ?? null, rare: pg.showcase?.rare ?? null },
      rarest: pg.showcase?.rarest ?? [],
    };
  });

/** A section's answer: the data and where it came from, or why there isn't any. */
async function settle<T>(load: () => Promise<{ value: T; at: number }>, source: "api" | "public-feed" | "public-profile" = "api"): Promise<SteamResult<T>> {
  try {
    const r = await load();
    return { ok: true, data: r.value, source, fetchedAt: r.at };
  } catch (e) {
    if (e instanceof Fail) return { ok: false, reason: e.reason, message: e.message };
    return { ok: false, reason: "unavailable", message: "Steam couldn't be read just now." };
  }
}

export async function readSection(section: string, appid?: string): Promise<SteamResult<unknown> | null> {
  if (appid !== undefined) {
    if (section !== "achievements" || !/^\d{1,9}$/.test(appid)) return null;
    return hasKey() ? settle(() => gameData(Number(appid))) : settle(() => gamePage(Number(appid)), "public-profile");
  }
  switch (section) {
    case "profile":
      try {
        const r = await profileData();
        return { ok: true, data: r.value.data, source: r.value.source, fetchedAt: r.at };
      } catch (e) {
        return e instanceof Fail ? { ok: false, reason: e.reason, message: e.message } : { ok: false, reason: "unavailable", message: "Steam couldn't be read just now." };
      }
    case "library":
      return hasKey() ? settle(libraryData) : settle(publicLibrary, "public-profile");
    case "recent":
      if (hasKey()) return settle(recentData);
      // Without the key: the profile's recent activity; if its page can't be read, the feed's last two weeks.
      {
        const r = await settle(publicRecent, "public-profile");
        if (r.ok || r.reason === "private") return r;
        return settle(async () => {
          const f = await feedData();
          const games = f.value.recent;
          return { value: { minutes2Weeks: games.reduce((n, g) => n + g.minutes2Weeks, 0), games } satisfies SteamRecent, at: f.at };
        }, "public-feed");
      }
    case "friends":
      return hasKey() ? settle(friendsData) : settle(publicFriends, "public-profile");
    case "achievements":
      return hasKey() ? settle(achievementsData) : settle(publicAchievements, "public-profile");
    // What only the public pages show (with or without the key).
    case "badges":
      return settle(badgesData, "public-profile");
    case "reviews":
      return settle(reviewsData, "public-profile");
    case "screenshots":
      return settle(screenshotsData, "public-profile");
    default:
      return null;
  }
}

// ── Each visitor, so often ───────────────────────────────────────────────────

const WINDOW = MIN;
const PER_WINDOW = 40;
const visits = new Map<string, number[]>();

/** Whether this visitor may ask again now (a sliding minute), and if not, when. */
export function allow(ip: string, now = Date.now()): { ok: true } | { ok: false; retryAfter: number } {
  const recent = (visits.get(ip) ?? []).filter((t) => now - t < WINDOW);
  if (recent.length >= PER_WINDOW) {
    visits.set(ip, recent);
    return { ok: false, retryAfter: Math.ceil((recent[0] + WINDOW - now) / 1000) };
  }
  recent.push(now);
  visits.set(ip, recent);
  if (visits.size > 5000) for (const [k, v] of visits) if (now - v[v.length - 1] > WINDOW) visits.delete(k);
  return { ok: true };
}

const visitor = (request: Request) => request.headers.get("x-forwarded-for")?.split(",")[0].trim() || request.headers.get("x-real-ip") || "local";

/** The route handlers' answer: JSON, with how long the CDN may keep it. */
export async function answer(request: Request, section: string, appid?: string): Promise<Response> {
  const gate = allow(visitor(request));
  if (!gate.ok) {
    const body: SteamResult<never> = { ok: false, reason: "rate-limited", message: "Too many requests — try again in a moment." };
    return Response.json(body, { status: 429, headers: { "retry-after": String(gate.retryAfter), "cache-control": "no-store" } });
  }
  const result = await readSection(section, appid);
  if (!result) return Response.json({ ok: false, reason: "not-found", message: "No such part of the Steam profile." } satisfies SteamResult<never>, { status: 404, headers: { "cache-control": "public, s-maxage=3600" } });
  // Real data: the CDN keeps it ten minutes (and serves it stale up to an hour while it refreshes). Gaps: briefly.
  const cacheControl = result.ok ? "public, s-maxage=600, stale-while-revalidate=3600" : result.reason === "rate-limited" || result.reason === "unavailable" ? "public, s-maxage=30" : "public, s-maxage=300";
  return Response.json(result, { status: 200, headers: { "cache-control": cacheControl } });
}
