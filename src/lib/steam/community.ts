import { decode, plain } from "@/lib/steam/feed";
import {
  headerArt,
  type Achievement,
  type Badge,
  type GameAchievements,
  type PersonaStatus,
  type ProfileCounts,
  type RareAchievement,
  type Review,
  type Screenshot,
  type SteamFriend,
  type SteamGame,
} from "@/lib/steam/types";

// ─── Steam's public profile pages (no key needed) ────────────────────────────
// What steamcommunity.com shows anyone who opens the profile: the level, the
// badges, the counts, the showcase of rarest achievements, the recent games,
// the friends, the reviews, the screenshots, and each game's achievements.
// Read on the server (never in the browser), kept a while, and only for the
// portfolio owner's own profile. These parse the pages as Steam renders them
// in English (?l=english); anything not found is left out, never guessed.

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const month = (word: string) => MONTHS.indexOf(word.slice(0, 3).toLowerCase());

/**
 * A date as Steam writes it: "12 September, 2017", "5 Dec", "11 Aug, 2022 @ 5:53am",
 * "Sep 12, 2017", "Dec 5 @ 3:10pm". Without a year it's this year (last year, if
 * that would be in the future). Read as UTC: good to the day. Null if it isn't one.
 */
export function steamDate(text: string, now = Date.now()): number | null {
  const t = text.trim();
  let day = -1;
  let mon = -1;
  let year: number | null = null;
  const dayFirst = t.match(/(\d{1,2})\s+([A-Za-z]{3,})\.?,?(?:\s+(\d{4}))?/);
  if (dayFirst && month(dayFirst[2]) >= 0) {
    day = Number(dayFirst[1]);
    mon = month(dayFirst[2]);
    year = dayFirst[3] ? Number(dayFirst[3]) : null;
  } else {
    const monthFirst = t.match(/([A-Za-z]{3,})\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?/);
    if (!monthFirst || month(monthFirst[1]) < 0) return null;
    mon = month(monthFirst[1]);
    day = Number(monthFirst[2]);
    year = monthFirst[3] ? Number(monthFirst[3]) : null;
  }
  if (day < 1 || day > 31) return null;
  const time = t.match(/@\s*(\d{1,2}):(\d{2})\s*(am|pm)/i);
  const hour = time ? (Number(time[1]) % 12) + (time[3].toLowerCase() === "pm" ? 12 : 0) : 0;
  const minute = time ? Number(time[2]) : 0;
  if (year === null) {
    year = new Date(now).getUTCFullYear();
    if (Date.UTC(year, mon, day) > now + 2 * 86_400_000) year -= 1;
  }
  return Date.UTC(year, mon, day, hour, minute);
}

/** "1,204.5" → 1204.5; null if there's no number. */
const num = (text: string | undefined | null) => {
  if (!text) return null;
  const n = Number(text.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};

/** "9.9 hrs on record" → 594 (minutes). */
const minutesOf = (hours: string | undefined | null) => {
  const h = num(hours);
  return h === null ? null : Math.round(h * 60);
};

/** Text of the first capture of `re` in `s` (entities decoded, tags dropped, trimmed), or null. */
function grab(s: string, re: RegExp): string | null {
  const m = s.match(re);
  return m ? plain(m[1]) : null;
}

/** The pieces of `html` that each begin where `start` matches (up to the next one). */
function pieces(html: string, start: RegExp): string[] {
  const at: number[] = [];
  const re = new RegExp(start.source, start.flags.includes("g") ? start.flags : `${start.flags}g`);
  for (let m = re.exec(html); m; m = re.exec(html)) at.push(m.index);
  return at.map((i, k) => html.slice(i, at[k + 1] ?? html.length));
}

/** The part of `html` from `from` to `to` (or to the end); "" if `from` isn't there. */
function section(html: string, from: string, to?: string) {
  const i = html.indexOf(from);
  if (i < 0) return "";
  const j = to ? html.indexOf(to, i + from.length) : -1;
  return html.slice(i, j < 0 ? html.length : j);
}

/** A Steam account id (the 32-bit one in data-miniprofile) as the 64-bit Steam ID. */
const steamId64 = (account: string) => (BigInt("76561197960265728") + BigInt(account)).toString();

const STATES: Record<string, PersonaStatus> = { online: "online", offline: "offline", "in-game": "online", busy: "busy", away: "away", snooze: "snooze" };

/** Achievement art on Steam's CORS-enabled community CDN. */
export const achievementIcon = (appid: number, file: string | null | undefined) => (file ? `https://shared.fastly.steamstatic.com/community_assets/images/apps/${appid}/${file}` : null);

// ── The profile page ─────────────────────────────────────────────────────────

export type ProfilePage = {
  name: string;
  level: number | null;
  status: PersonaStatus;
  playing: { appid: number | null; name: string } | null;
  summary: string | null;
  avatar: string | null;
  avatarFrame: string | null;
  favoriteBadge: { name: string; xp: number | null; icon: string | null } | null;
  counts: ProfileCounts;
  group: { name: string; url: string; avatar: string | null; members: number | null } | null;
  /** The friends the profile shows by its friend count (with their levels). */
  topFriends: SteamFriend[];
  showcase: { rarest: RareAchievement[]; unlocked: number | null; games: number | null; rare: number | null } | null;
  recent: { minutes2Weeks: number | null; games: SteamGame[] };
};

const COUNT_LABELS: Record<string, keyof ProfileCounts> = {
  games: "games",
  badges: "badges",
  friends: "friends",
  groups: "groups",
  screenshots: "screenshots",
  reviews: "reviews",
  "workshop items": "workshop",
  artwork: "artwork",
  "profile awards": "awards",
};

/**
 * The profile page: "private" if Steam says the profile is private, null if
 * it isn't this profile's page at all (not found, or an error page).
 */
export function parseProfilePage(html: string, steamId: string, now = Date.now()): ProfilePage | "private" | null {
  const data = html.match(/g_rgProfileData\s*=\s*(\{[^\n]*?\});/);
  let meta: { steamid?: string; personaname?: string; summary?: string } | null = null;
  try {
    meta = data ? JSON.parse(data[1]) : null;
  } catch {
    meta = null;
  }
  if (/class="profile_private_info"/.test(html)) return meta?.steamid === steamId || !meta ? "private" : null;
  if (!meta || meta.steamid !== steamId) return null;

  const header = section(html, 'class="profile_header_bg"', 'class="profile_content');

  // Status: "Currently Online", "Currently In-Game" with the game's name, "Currently Offline"…
  const state = html.match(/class="profile_in_game persona ([\w-]+)"/)?.[1] ?? "offline";
  const playingName = state === "in-game" ? grab(html, /class="profile_in_game_name">([\s\S]*?)<\/div>/) : null;

  const counts: ProfileCounts = {};
  for (const m of html.matchAll(/count_link_label">([^<]+)<\/span>(?:\s|&nbsp;)*<span class="profile_count_link_total">\s*([\d,]+)\s*</g)) {
    const key = COUNT_LABELS[plain(m[1]).toLowerCase()];
    const n = num(m[2]);
    if (key && n !== null) counts[key] = n;
  }

  const badgeBlock = section(header, 'class="favorite_badge"', "</a>");
  const favoriteBadge = badgeBlock
    ? { name: grab(badgeBlock, /class="name ellipsis">([\s\S]*?)<\/div>/) ?? "", xp: num(badgeBlock.match(/class="xp">([\d,]+) XP/)?.[1]), icon: badgeBlock.match(/<img src="([^"]+)"/)?.[1] ?? null }
    : null;

  const groupBlock = section(html, 'class="profile_group profile_primary_group"', "profile_group_membercount");
  const groupUrl = groupBlock.match(/href="(https:\/\/steamcommunity\.com\/groups\/[^"]+)"/)?.[1];
  const group =
    groupBlock && groupUrl
      ? {
          name: grab(groupBlock, /class="whiteLink" href="[^"]+">([\s\S]*?)<\/a>/) ?? "",
          url: groupUrl,
          avatar: groupBlock.match(/<img src="([^"]+)"/)?.[1] ?? null,
          members: num(html.slice(html.indexOf(groupBlock)).match(/profile_group_membercount">([\d,]+) Member/)?.[1]),
        }
      : null;

  const topFriends: SteamFriend[] = pieces(section(html, 'class="profile_topfriends', 'class="profile_customization_area"'), /class="friendBlock persona /).map((b) => {
    const st = b.match(/^class="friendBlock persona ([\w-]+)/)?.[1] ?? "offline";
    const playing = st === "in-game" ? grab(b, /linkFriend_in-game">[^<]*<br\s*\/?>([^<]*)</) : null;
    const account = b.match(/data-miniprofile="(\d+)"/)?.[1];
    return {
      steamId: account ? steamId64(account) : "",
      name: grab(b, /class="friendBlockContent">\s*([^<]*)</) ?? "",
      avatar: b.match(/<img src="([^"]+)"/)?.[1] ?? "",
      profileUrl: b.match(/class="friendBlockLinkOverlay" href="([^"]+)"/)?.[1] ?? "",
      status: STATES[st] ?? "offline",
      playing: playing || null,
      since: null,
      level: num(b.match(/friendPlayerLevelNum">\s*([\d,]+)/)?.[1]),
    };
  });

  // The rarest-achievement showcase (or another achievement showcase): each one's tooltip says what it is.
  const showcaseHtml = section(html, 'class="achievement_showcase"', 'class="profile_customization_header');
  const rarest: RareAchievement[] = [];
  for (const b of pieces(showcaseHtml, /class="showcase_achievement/)) {
    const tip = decode(b.match(/data-tooltip-html="([^"]*)"/)?.[1] ?? "");
    const appid = num(b.match(/\/achievements\/(\d+)/)?.[1] ?? tip.match(/\/apps\/(\d+)\//)?.[1]);
    const name = grab(tip, /achievement_tooltip_name">([\s\S]*?)<\/div>/);
    if (!appid || !name) continue;
    rarest.push({
      appid,
      game: tip.match(/class="achievement_tooltip_capsule"[^>]*alt="([^"]*)"/)?.[1] ?? "",
      name,
      description: grab(tip, /achievement_tooltip_desc">([\s\S]*?)<\/div>/) ?? "",
      icon: tip.match(/achievement_tooltip_icon[\s\S]*?<img src="([^"]+)"/)?.[1] ?? null,
      rarity: num(tip.match(/achievement_tooltip_percent[^>]*>\s*([\d.,]+)%/)?.[1]),
    });
  }
  const totals = showcaseHtml.match(/data-tooltip-text="([\d,]+) achievements in ([\d,]+) different games/);
  const rareCount = showcaseHtml.match(/class="value">([\d,]+)<\/div>\s*<div class="label">Rare Achievements/);
  const showcase =
    showcaseHtml && (rarest.length || totals)
      ? {
          rarest,
          unlocked: num(totals?.[1] ?? showcaseHtml.match(/class="value">([\d,]+)<\/div>\s*<div class="label">Achievements/)?.[1]),
          games: num(totals?.[2]),
          rare: num(rareCount?.[1]),
        }
      : null;

  // Recent activity: the games played lately, with hours, when, and achievement progress.
  const recentHtml = section(html, "profile_recentgame_header", "recentgame_quicklinks recentgame_bottom");
  const games: SteamGame[] = [];
  for (const b of pieces(recentHtml, /class="recent_game"/)) {
    const appid = num(b.match(/steamcommunity\.com\/app\/(\d+)/)?.[1]);
    const name = grab(b, /class="game_name"><a[^>]*>([\s\S]*?)<\/a>/);
    if (!appid || !name) continue;
    const details = b.match(/class="game_info_details">([\s\S]*?)<\/div>/)?.[1] ?? "";
    const progress = b.match(/>\s*([\d,]+)\s*\/\s*([\d,]+)\s*Achievements/);
    const lastPlayed = details.match(/last played on ([^<]+)/)?.[1];
    games.push({
      appid,
      name,
      minutes: minutesOf(details.match(/([\d.,]+) hrs on record/)?.[1]) ?? 0,
      minutes2Weeks: minutesOf(details.match(/([\d.,]+) hrs past 2 weeks/)?.[1] ?? details.match(/([\d.,]+) hours past 2 weeks/)?.[1]) ?? 0,
      lastPlayed: /currently in-game/i.test(details) ? now : lastPlayed ? steamDate(lastPlayed, now) : null,
      icon: null,
      header: headerArt(appid),
      hasStats: !!progress,
      progress: progress ? { unlocked: Number(progress[1].replace(/,/g, "")), total: Number(progress[2].replace(/,/g, "")) } : null,
    });
  }
  const recentHours = recentHtml.match(/([\d.,]+) hours past 2 weeks/)?.[1];

  return {
    name: meta.personaname ?? "",
    level: num(header.match(/persona_level[\s\S]{0,240}?friendPlayerLevelNum">\s*([\d,]+)/)?.[1]),
    status: STATES[state] ?? "offline",
    playing: playingName ? { appid: null, name: playingName } : null,
    summary: meta.summary ? plain(meta.summary) || null : null,
    avatar: header.match(/https:\/\/avatars\.[a-z.]*steamstatic\.com\/[0-9a-f]+_full\.(?:jpg|png|gif)/)?.[0] ?? null,
    avatarFrame: header.match(/class="profile_avatar_frame">[\s\S]{0,400}?<img src="([^"]+)"/)?.[1] ?? null,
    favoriteBadge: favoriteBadge && favoriteBadge.name ? favoriteBadge : null,
    counts,
    group: group && group.name ? group : null,
    topFriends: topFriends.filter((f) => f.name),
    showcase,
    recent: { minutes2Weeks: minutesOf(recentHours), games },
  };
}

// ── Friends ──────────────────────────────────────────────────────────────────

/** The friends page: everyone on it, with their status and what they're playing. */
export function parseFriendsPage(html: string): SteamFriend[] {
  return pieces(html, /class="selectable friend_block_v2 persona /).flatMap((b) => {
    const st = b.match(/^class="selectable friend_block_v2 persona ([\w-]+)/)?.[1] ?? "offline";
    const steamId = b.match(/data-steamid="(\d+)"/)?.[1];
    const name = grab(b, /class="friend_block_content">([\s\S]*?)<br/);
    if (!steamId || !name) return [];
    const playing = st === "in-game" ? grab(b, /class="friend_game_link">([\s\S]*?)<\/span>/) : null;
    return [
      {
        steamId,
        name,
        avatar: b.match(/class="player_avatar[^"]*">\s*<img src="([^"]+)"/)?.[1] ?? "",
        profileUrl: b.match(/class="selectable_overlay"[^>]*href="([^"]+)"/)?.[1] ?? `https://steamcommunity.com/profiles/${steamId}`,
        status: STATES[st] ?? "offline",
        playing: playing || null,
        since: null,
      },
    ];
  });
}

// ── Badges ───────────────────────────────────────────────────────────────────

/** The badges page: each badge earned, with its XP, when, and its picture; and the level. */
export function parseBadgesPage(html: string, now = Date.now()): { level: number | null; xp: number | null; badges: Badge[] } {
  const badges: Badge[] = [];
  for (const b of pieces(html, /class="badge_row is_link"/)) {
    const link = b.match(/class="badge_row_overlay" href="([^"]+)"/)?.[1] ?? "";
    const id = link.match(/\/gamecards\/(\d+)/) ? `game-${link.match(/\/gamecards\/(\d+)/)![1]}` : link.match(/\/badges\/(\d+)/) ? `badge-${link.match(/\/badges\/(\d+)/)![1]}` : "";
    const name = grab(b, /class="badge_info_title">([\s\S]*?)<\/div>/) ?? grab(b, /class="badge_title">([\s\S]*?)(?:&nbsp;|<span)/);
    if (!id || !name) continue;
    const line = grab(b, /class="badge_info_title">[\s\S]*?<\/div>\s*<div>([\s\S]*?)<\/div>/) ?? "";
    const unlocked = b.match(/class="badge_info_unlocked">\s*Unlocked ([^<]+?)\s*</)?.[1];
    badges.push({
      id,
      name,
      detail: line.replace(/,?\s*[\d,]+ XP/, "").trim() || null,
      xp: num(line.match(/([\d,]+) XP/)?.[1]),
      unlockedAt: unlocked ? steamDate(unlocked, now) : null,
      icon: b.match(/data-delayed-image="([^"]+)"/)?.[1] ?? b.match(/<img src="(https:\/\/[^"]+\/badges\/[^"]+)"/)?.[1] ?? null,
    });
  }
  const xpBlock = section(html, "profile_xp_block", "profile_xp_block_remaining");
  return {
    level: num(xpBlock.match(/friendPlayerLevelNum">\s*([\d,]+)/)?.[1]),
    xp: num(xpBlock.match(/profile_xp_block_xp">\s*(?:XP\s*)?([\d,]+)/)?.[1]),
    badges,
  };
}

// ── Reviews ──────────────────────────────────────────────────────────────────

const REVIEW_LENGTH = 420;

/** Review text: plain, with a line or phrase repeated over and over said once, and cut short if long. */
function reviewText(html: string) {
  let t = plain(html.replace(/<br\s*\/?>/gi, "\n"));
  // "I want to try X I want to try X …" (a joke review): once, then an ellipsis.
  t = t.replace(/(.{8,80}?)(?:\s*\1){2,}/g, "$1 …");
  return t.length > REVIEW_LENGTH ? `${t.slice(0, REVIEW_LENGTH).replace(/\s+\S*$/, "")} …` : t;
}

/** The reviews page (the game names come from elsewhere: the page only shows their art). */
export function parseReviewsPage(html: string, now = Date.now()): { count: number | null; reviews: (Omit<Review, "name"> & { name: string | null })[] } {
  const reviews = pieces(html, /class="review_box"/).flatMap((b) => {
    const appid = num(b.match(/steamcommunity\.com\/app\/(\d+)/)?.[1]);
    const title = grab(b, /<div class="title"><a[^>]*>([\s\S]*?)<\/a>/);
    if (!appid || !title) return [];
    const hours = b.match(/class="hours">([\s\S]*?)<\/div>/)?.[1] ?? "";
    const content = b.match(/class="content[^"]*">([\s\S]*?)(?:<div class="posted"|<div class="hide_review|<\/div>\s*<div class="posted)/)?.[1] ?? "";
    const posted = grab(b, /Posted ([^<]*?)\.?\s*(?:<|Last edited)/);
    return [
      {
        appid,
        name: null,
        header: headerArt(appid),
        recommended: !/not recommended/i.test(title),
        minutes: minutesOf(hours.match(/([\d.,]+) hrs on record/)?.[1]),
        minutesAtReview: minutesOf(hours.match(/\(([\d.,]+) hrs at review time\)/)?.[1]),
        postedAt: posted ? steamDate(posted, now) : null,
        text: reviewText(content),
        url: b.match(/href="(https:\/\/steamcommunity\.com\/(?:profiles|id)\/[^"]+\/recommended\/\d+\/?)"/)?.[1] ?? `https://steamcommunity.com/app/${appid}`,
      },
    ];
  });
  return { count: num(html.match(/Showing [\d,]+\s*-\s*[\d,]+ of ([\d,]+) entries/)?.[1]), reviews };
}

// ── Screenshots ──────────────────────────────────────────────────────────────

/** The screenshots page (the image wall): each picture, its game, and the names of the games. */
export function parseScreenshotsPage(html: string): { shots: Screenshot[]; games: Map<number, string> } {
  const games = new Map<number, string>();
  for (const m of html.matchAll(/SelectSharedFilesContentFilter\(\{\s*'appid':\s*'(\d+)'\s*\}\);">([^<]+)</g)) if (m[1] !== "0") games.set(Number(m[1]), plain(m[2]));
  const shots = pieces(html, /<a href="https:\/\/steamcommunity\.com\/sharedfiles\/filedetails\/\?id=/).flatMap((b) => {
    const id = b.match(/filedetails\/\?id=(\d+)/)?.[1];
    // Most are a background image; a row's single wide one is an <img>.
    const image = b.match(/background-image:\s*url\('([^']+)'\)/)?.[1] ?? b.match(/<img[^>]*src="(https:\/\/images\.steamusercontent\.com\/[^"]+)"/)?.[1];
    if (!id || !image || !/class="profile_media_item/.test(b)) return [];
    const appid = num(b.match(/data-appid="(\d+)"/)?.[1]);
    // A size for showing (Steam's image server fits it in 1024×576).
    const base = image.split("?")[0];
    return [{ id, appid, game: appid !== null ? (games.get(appid) ?? null) : null, image: `${base}?imw=1024&imh=576&ima=fit&impolicy=Letterbox&imcolor=%23000000&letterbox=false`, url: `https://steamcommunity.com/sharedfiles/filedetails/?id=${id}` }];
  });
  return { shots, games };
}

// ── A game's achievements ────────────────────────────────────────────────────

type SsrQuery = { queryKey: unknown[]; state?: { data?: unknown } };
type SchemaAchievement = { internal_key: number; api_name: string; name?: string; description?: string; hidden?: boolean; archived?: boolean; icon_achieved?: string; icon_unachieved?: string };

/** The data Steam's new pages carry for their own scripts (valve-ssr-data). */
function ssrQueries(html: string): SsrQuery[] {
  const m = html.match(/<script type="application\/json" id="valve-ssr-data"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return [];
  try {
    const ssr = JSON.parse(m[1]) as { renderContext?: { queryData?: string | { queries?: SsrQuery[] } } };
    const q = ssr.renderContext?.queryData;
    const parsed = typeof q === "string" ? (JSON.parse(q) as { queries?: SsrQuery[] }) : q;
    return parsed?.queries ?? [];
  } catch {
    return [];
  }
}

/** A game's achievements page: each achievement, whether and when it was unlocked, and how rare it is. Null if there are none. */
export function parseAchievementsPage(html: string, steamId: string, appid: number): GameAchievements | null {
  const queries = ssrQueries(html);
  const find = (match: (key: unknown[]) => boolean) => queries.find((q) => Array.isArray(q.queryKey) && match(q.queryKey))?.state?.data;
  const mine = find((k) => k[0] === "achievements" && Number(k[1]) === appid && k[2] === "user_achievements" && k[3] === steamId) as { achievements?: Record<string, { unlocked?: boolean; unlock_time?: number }> } | undefined;
  const schema = find((k) => k[0] === "achievements" && Number(k[1]) === appid && k[2] === "schema_v2") as { groups?: { achievements?: SchemaAchievement[] }[] } | undefined;
  const global = find((k) => k[0] === "achievements" && Number(k[1]) === appid && k[2] === "globalpercentages") as { percentages?: Record<string, number> } | undefined;
  const store = find((k) => k[0] === "StoreItem" && k[1] === `app_${appid}` && k[2] === "default_info") as { name?: string } | undefined;
  const list = (schema?.groups ?? []).flatMap((g) => g.achievements ?? []).filter((a) => !a.archived);
  if (!mine || !list.length) return null;
  const got = mine.achievements ?? {};
  const achievements: Achievement[] = list.map((a) => {
    const me = got[String(a.internal_key)];
    const pct = global?.percentages?.[String(a.internal_key)];
    return {
      id: a.api_name,
      name: a.name || a.api_name,
      description: a.description ?? "",
      icon: achievementIcon(appid, a.icon_achieved),
      iconLocked: achievementIcon(appid, a.icon_unachieved),
      unlockedAt: me?.unlocked ? (me.unlock_time ? me.unlock_time * 1000 : 0) : null,
      hidden: !!a.hidden,
      rarity: pct !== undefined && Number.isFinite(pct) ? Math.round(pct * 10) / 10 : null,
    };
  });
  // Unlocked first (latest first), then the rest, rarest first.
  achievements.sort((a, b) => (b.unlockedAt !== null ? 1 : 0) - (a.unlockedAt !== null ? 1 : 0) || (b.unlockedAt ?? 0) - (a.unlockedAt ?? 0) || (a.rarity ?? 101) - (b.rarity ?? 101));
  return {
    appid,
    name: store?.name ?? "",
    header: headerArt(appid),
    unlocked: achievements.filter((a) => a.unlockedAt !== null).length,
    total: achievements.length,
    achievements,
  };
}
