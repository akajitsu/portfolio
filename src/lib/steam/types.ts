// ─── What /api/steam/* answers ───────────────────────────────────────────────
// Shared by the server (which reads Steam) and the Steam Planet (which shows
// it). Every answer is either real data with where it came from, or an
// honest reason it isn't there — nothing is ever made up to fill a gap.

export type SteamSection = "profile" | "library" | "recent" | "friends" | "achievements" | "badges" | "reviews" | "screenshots";

export type Unavailable = {
  ok: false;
  /**
   * no-key: the server has no Steam Web API key yet (this part needs one);
   * private: Steam says this part of the profile isn't public;
   * not-found: no such thing (a game that isn't in the library, a game without achievements);
   * rate-limited: too many requests just now; unavailable: Steam didn't answer.
   */
  reason: "no-key" | "private" | "not-found" | "rate-limited" | "unavailable";
  message: string;
};

export type Available<T> = {
  ok: true;
  data: T;
  /**
   * api: the Steam Web API; public-feed: Steam's public profile feed (XML);
   * public-profile: what the public Steam Community pages show anyone (no key needed).
   */
  source: "api" | "public-feed" | "public-profile";
  /** When the server read it from Steam (ms). */
  fetchedAt: number;
};

export type SteamResult<T> = Available<T> | Unavailable;

export type PersonaStatus = "offline" | "online" | "busy" | "away" | "snooze" | "looking to trade" | "looking to play";

export type SteamProfile = {
  steamId: string;
  name: string;
  avatar: string;
  profileUrl: string;
  status: PersonaStatus;
  /** The game being played right now, if Steam shows it. */
  playing: { appid: number | null; name: string } | null;
  /** When the account was made (ms), or Steam's own words for it ("September 12, 2017"). */
  memberSince: number | string | null;
  country: string | null;
  level: number | null;
  /** The profile's own summary line, as plain text. */
  summary: string | null;
  gameCount: number | null;
  /** Hours played in the last two weeks. */
  hours2Weeks: number | null;
  /** The counts the profile shows (games, badges, friends, screenshots, reviews…), where it shows them. */
  counts?: ProfileCounts;
  /** The badge picked to show beside the level. */
  favoriteBadge?: { name: string; xp: number | null; icon: string | null } | null;
  /** The group shown on the profile. */
  group?: { name: string; url: string; avatar: string | null; members: number | null } | null;
  /** The frame drawn round the avatar, if one is equipped. */
  avatarFrame?: string | null;
};

export type ProfileCounts = Partial<Record<"games" | "badges" | "friends" | "groups" | "screenshots" | "reviews" | "workshop" | "artwork" | "awards", number>>;

export type SteamGame = {
  appid: number;
  name: string;
  /** Minutes played, ever and in the last two weeks. */
  minutes: number;
  minutes2Weeks: number;
  /** When last played (ms), if Steam says. */
  lastPlayed: number | null;
  /** The small square icon (for lists; not CORS-enabled, so not for 3D). */
  icon: string | null;
  /** The store header art (460×215; CORS-enabled). */
  header: string;
  /** Whether it has achievements and stats to show. */
  hasStats: boolean;
  /** Achievements unlocked of the total, where the profile shows it. */
  progress?: { unlocked: number; total: number } | null;
  /** The profile's review of it, if there is one. */
  recommended?: boolean | null;
};

export type SteamLibrary = {
  /** How many games the library holds. */
  count: number;
  totalMinutes: number;
  games: SteamGame[];
  /**
   * false when only part of the library can be listed: without the API key,
   * Steam shows the full game list only to signed-in visitors, so `games` are
   * the ones the public profile names (recent, showcased, reviewed, screenshotted).
   */
  complete?: boolean;
};

export type SteamRecent = { minutes2Weeks: number; games: SteamGame[] };

export type SteamFriend = {
  steamId: string;
  name: string;
  avatar: string;
  profileUrl: string;
  status: PersonaStatus;
  playing: string | null;
  /** Friends since (ms), if Steam says. */
  since: number | null;
  /** Their Steam level, where the profile shows it. */
  level?: number | null;
};

export type SteamFriends = { count: number; friends: SteamFriend[] };

export type Unlock = { appid: number; game: string; name: string; description: string; unlockedAt: number };

export type GameProgress = { appid: number; name: string; header: string; unlocked: number; total: number; lastUnlock: number | null };

export type SteamAchievements = {
  /** The most-played games with achievements, and how far along each is. */
  games: GameProgress[];
  unlocked: number;
  total: number;
  /** Games with every achievement. */
  perfect: number;
  /** The latest unlocks across those games. */
  recent: Unlock[];
  /** Across every game, as the profile counts them: unlocked, in how many games, how many rare (under 10% of players). */
  overall?: { unlocked: number; games: number | null; rare: number | null } | null;
  /** The rarest achievements, as the profile's showcase picks them. */
  rarest?: RareAchievement[];
};

export type RareAchievement = { appid: number; game: string; name: string; description: string; icon: string | null; rarity: number | null };

export type Achievement = {
  id: string;
  name: string;
  description: string;
  icon: string | null;
  iconLocked: string | null;
  unlockedAt: number | null;
  hidden: boolean;
  /** Share of all players who have it (%), if Steam says. */
  rarity: number | null;
};

export type GameAchievements = { appid: number; name: string; header: string; unlocked: number; total: number; achievements: Achievement[] };

export type Badge = {
  id: string;
  name: string;
  /** What it's for, or its level ("Level 3"), as Steam words it. */
  detail: string | null;
  xp: number | null;
  unlockedAt: number | null;
  /** Its picture (CORS-enabled). */
  icon: string | null;
};

export type SteamBadges = { level: number | null; xp: number | null; count: number; badges: Badge[] };

export type Review = {
  appid: number;
  name: string;
  header: string;
  recommended: boolean;
  /** Minutes played, now and when the review was written. */
  minutes: number | null;
  minutesAtReview: number | null;
  postedAt: number | null;
  /** The review, as plain text (long ones cut short). */
  text: string;
  url: string;
};

export type SteamReviews = { count: number; reviews: Review[] };

export type Screenshot = { id: string; appid: number | null; game: string | null; image: string; url: string };

export type SteamScreenshots = { count: number; shots: Screenshot[] };

/** Store art for a game (CORS-enabled, so it can be a texture). */
export const headerArt = (appid: number) => `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/header.jpg`;
