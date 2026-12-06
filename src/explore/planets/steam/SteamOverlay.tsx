"use client";

import { ArrowLeft, ChevronLeft, ChevronRight, ExternalLink, RotateCcw, Search, ThumbsDown, ThumbsUp, Trophy } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { gameCategories } from "@/data/games";
import { cn } from "@/explore/lib/utils";
import GameFrame from "@/explore/planets/game/GameFrame";
import { useSteam } from "@/explore/planets/steam/data";
import { STEAM_HALLS, isSteamHall, type SteamHall } from "@/explore/planets/steam/halls";
import { findInLibrary, hours } from "@/explore/planets/steam/match";
import { useWorld } from "@/explore/store/world";
import type { GameAchievements, SteamAchievements, SteamBadges, SteamFriends, SteamGame, SteamLibrary, SteamProfile, SteamRecent, SteamResult, SteamReviews, SteamScreenshots, Unavailable } from "@/lib/steam/types";

// ─── The Steam halls' panel ──────────────────────────────────────────────────
// One panel for whichever hall is open: the profile (the Observatory, with
// its badges and group), the favourite games (with my Steam reviews and
// screenshots), the library (search, sort, pages), the achievements, the
// friends and the recent games. Real Steam data only — what the public
// profile shows; what Steam doesn't share says so plainly.

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const date = (ms: number) => DATE.format(new Date(ms));

function ago(ms: number) {
  const s = (Date.now() - ms) / 1000;
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400 * 1.5) return `${Math.round(s / 3600)} h ago`;
  if (s < 86400 * 45) return `${Math.round(s / 86400)} days ago`;
  return date(ms);
}

export default function SteamOverlay() {
  const activity = useWorld((s) => s.activity);
  const hall: SteamHall = isSteamHall(activity) ? activity : "observatory";
  const profile = useSteam<SteamProfile>("profile");
  const p = profile.result?.ok ? profile.result : null;
  const status = p ? (
    <span data-testid="steam-source">{p.source === "api" ? `Live from Steam · ${ago(p.fetchedAt)}` : `Steam's public profile · ${ago(p.fetchedAt)}`}</span>
  ) : (
    <span data-testid="steam-source">{STEAM_HALLS[hall].blurb}</span>
  );
  return (
    <GameFrame eyebrow="Steam Planet" title={STEAM_HALLS[hall].name} status={status} leaveLabel="Close">
      <section
        aria-label={STEAM_HALLS[hall].name}
        data-testid="steam-panel"
        className="astra-glass pointer-events-auto fixed inset-x-2 bottom-[calc(0.5rem+env(safe-area-inset-bottom))] z-30 max-h-[56vh] overflow-y-auto overscroll-contain rounded-2xl p-4 text-cream sm:inset-x-auto sm:bottom-4 sm:right-[calc(1rem+env(safe-area-inset-right))] sm:top-[calc(var(--game-top,4.4rem)+0.75rem)] sm:max-h-none sm:w-[26rem]"
      >
        {hall === "observatory" && <Profile />}
        {hall === "favorites" && <Favourites />}
        {hall === "library" && <Library />}
        {hall === "achievements" && <Achievements />}
        {hall === "friends" && <Friends />}
        {hall === "recent" && <Recent />}
      </section>
    </GameFrame>
  );
}

// ── States ───────────────────────────────────────────────────────────────────

function Loading({ what }: { what: string }) {
  return (
    <p className="animate-pulse py-6 text-center text-sm text-cream/70" data-testid="steam-loading">
      Reading {what} from Steam…
    </p>
  );
}

const SAYS: Record<Unavailable["reason"], (what: string) => string> = {
  "no-key": (what) => `${what}: not connected yet. It appears here once the site's Steam connection is set up.`,
  private: (what) => `${what}: private on Steam, so it can't be shown.`,
  "not-found": () => "Steam has nothing to show here.",
  "rate-limited": () => "Steam is busy just now — try again in a minute.",
  unavailable: () => "Steam couldn't be reached just now.",
};

/** Why a part isn't there (honestly), with a retry when trying again could help. */
function Gap({ result, what, retry }: { result: Unavailable; what: string; retry?: () => void }) {
  const transient = result.reason === "rate-limited" || result.reason === "unavailable";
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-cream/80" data-testid="steam-gap" data-reason={result.reason}>
      <p>{SAYS[result.reason](what)}</p>
      {transient && retry && (
        <button type="button" onClick={retry} className="astra-button astra-button--quiet mt-3 !py-1.5 !text-xs">
          <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
          Try again
        </button>
      )}
    </div>
  );
}

/** Shows `children(data)` once the part's in, or why it isn't. */
function Part<T>({ path, what, children }: { path: string; what: string; children: (data: T, result: SteamResult<T> & { ok: true }) => ReactNode }) {
  const { loading, result, retry } = useSteam<T>(path);
  if (!result) return <Loading what={what.toLowerCase()} />;
  if (!result.ok) return loading ? <Loading what={what.toLowerCase()} /> : <Gap result={result} what={what} retry={retry} />;
  return <>{children(result.data, result)}</>;
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-xl bg-white/[0.04] px-3 py-2">
      <dt className="text-[0.55rem] uppercase tracking-[0.22em] text-cream/55">{label}</dt>
      <dd className="font-display text-base font-extrabold tabular-nums">{value}</dd>
    </div>
  );
}

function Bar({ value, label }: { value: number; label: string }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
      <div className="h-full rounded-full bg-gradient-to-r from-[#66c0f4] to-[#f6d48a]" style={{ width: `${Math.max(2, value * 100)}%` }} />
    </div>
  );
}

// ── The Observatory: the profile ─────────────────────────────────────────────

const STATUS_TEXT: Record<SteamProfile["status"], string> = { offline: "Offline", online: "Online", busy: "Busy", away: "Away", snooze: "Snoozing", "looking to trade": "Looking to trade", "looking to play": "Looking to play" };

function Profile() {
  return (
    <Part<SteamProfile> path="profile" what="The Steam profile">
      {(me, r) => {
        const c = me.counts ?? {};
        const counts: [string, number | undefined][] = [
          ["Badges", c.badges],
          ["Friends", c.friends],
          ["Reviews", c.reviews],
          ["Screenshots", c.screenshots],
          ["Groups", c.groups],
          ["Awards", c.awards],
        ];
        return (
          <div data-testid="steam-profile">
            <div className="flex items-center gap-4">
              <div className="relative h-[72px] w-[72px] shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {me.avatar && <img src={me.avatar} alt="" width={72} height={72} className="h-[72px] w-[72px] rounded-xl bg-[#1b2838]" />}
                {/* The frame the profile has equipped round its avatar. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {me.avatarFrame && <img src={me.avatarFrame} alt="" aria-hidden="true" className="pointer-events-none absolute -inset-[11px] h-[94px] w-[94px] max-w-none" />}
              </div>
              <div className="min-w-0">
                <p className="truncate font-display text-2xl font-extrabold" data-testid="steam-name">
                  {me.name}
                </p>
                <p className="flex items-center gap-2 text-sm text-cream/80">
                  <span className={cn("inline-block h-2 w-2 rounded-full", me.playing ? "bg-[#a3cf06]" : me.status === "offline" ? "bg-cream/40" : "bg-[#66c0f4]")} aria-hidden="true" />
                  {me.playing ? `Playing ${me.playing.name}` : STATUS_TEXT[me.status]}
                </p>
              </div>
            </div>
            {me.summary && <p className="mt-4 border-l-2 border-[#66c0f4]/50 pl-3 text-sm italic text-cream/85">{me.summary}</p>}
            <dl className="mt-4 grid grid-cols-2 gap-2">
              {me.level !== null && <Stat label="Steam level" value={me.level} />}
              {me.memberSince !== null && <Stat label="Member since" value={typeof me.memberSince === "number" ? new Date(me.memberSince).getFullYear() : String(me.memberSince).match(/\d{4}/)?.[0] ?? me.memberSince} />}
              {me.gameCount !== null && <Stat label="Games" value={me.gameCount.toLocaleString("en-GB")} />}
              {me.hours2Weeks !== null && <Stat label="Last 2 weeks" value={`${me.hours2Weeks} h`} />}
            </dl>
            {counts.some(([, n]) => n !== undefined) && (
              <dl className="mt-2 grid grid-cols-3 gap-2" data-testid="steam-counts">
                {counts.map(([label, n]) => n !== undefined && <Stat key={label} label={label} value={n.toLocaleString("en-GB")} />)}
              </dl>
            )}
            {me.favoriteBadge && (
              <div className="mt-3 flex items-center gap-3 rounded-xl bg-white/[0.04] p-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {me.favoriteBadge.icon && <img src={me.favoriteBadge.icon} alt="" width={40} height={40} className="h-10 w-10 shrink-0" />}
                <span className="min-w-0">
                  <span className="block text-[0.55rem] uppercase tracking-[0.22em] text-cream/55">Favourite badge</span>
                  <span className="block truncate text-sm font-semibold">{me.favoriteBadge.name}</span>
                  {me.favoriteBadge.xp !== null && <span className="block text-[0.65rem] text-cream/55">{me.favoriteBadge.xp} XP</span>}
                </span>
              </div>
            )}
            <Badges />
            {me.group && (
              <a href={me.group.url} target="_blank" rel="noopener noreferrer" className="mt-3 flex items-center gap-3 rounded-xl bg-white/[0.04] p-2.5 hover:bg-white/[0.08]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {me.group.avatar && <img src={me.group.avatar} alt="" width={36} height={36} className="h-9 w-9 shrink-0 rounded-md" />}
                <span className="min-w-0">
                  <span className="block text-[0.55rem] uppercase tracking-[0.22em] text-cream/55">Group</span>
                  <span className="block truncate text-sm font-semibold">{me.group.name}</span>
                  {me.group.members !== null && <span className="block text-[0.65rem] text-cream/55">{me.group.members.toLocaleString("en-GB")} members</span>}
                </span>
              </a>
            )}
            <a href={me.profileUrl} target="_blank" rel="noopener noreferrer" className="astra-button mt-4 !text-xs">
              View on Steam
              <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
            </a>
            {r.source !== "api" && <p className="mt-4 text-xs text-cream/60">From what my Steam profile shows publicly.</p>}
          </div>
        );
      }}
    </Part>
  );
}

/** The badges earned, with their pictures (a quiet line if they can't be read). */
function Badges() {
  const { result } = useSteam<SteamBadges>("badges");
  if (!result?.ok || !result.data.badges.length) return null;
  const b = result.data;
  return (
    <div className="mt-4" data-testid="steam-badges">
      <h3 className="text-[0.6rem] font-semibold uppercase tracking-[0.26em] text-gold/85">
        Badges · {b.count}
        {b.xp !== null && <span className="text-cream/50"> · {b.xp.toLocaleString("en-GB")} XP</span>}
      </h3>
      <ul className="mt-2 grid grid-cols-4 gap-2">
        {b.badges.map((x) => (
          <li key={x.id} className="flex flex-col items-center gap-1 rounded-xl bg-white/[0.04] p-2 text-center" title={x.unlockedAt ? `${x.name} · ${date(x.unlockedAt)}` : x.name} data-testid="steam-badge">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {x.icon ? <img src={x.icon} alt="" width={40} height={40} loading="lazy" className="h-10 w-10" /> : <span className="h-10 w-10 rounded-full bg-white/10" />}
            <span className="line-clamp-2 text-[0.6rem] leading-tight text-cream/80">{x.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── The favourites ───────────────────────────────────────────────────────────

function Favourites() {
  const lib = useSteam<SteamLibrary>("library");
  const games = lib.result?.ok ? lib.result.data.games : null;
  return (
    <div data-testid="steam-favorites">
      <p className="text-sm text-cream/80">The games I&apos;d recommend first{games ? ", with my hours on Steam where they're there." : "."}</p>
      {lib.result && !lib.result.ok && lib.result.reason !== "no-key" && <p className="mt-1 text-xs text-cream/55">{SAYS[lib.result.reason]("My Steam library")}</p>}
      {gameCategories.map((cat) => (
        <div key={cat.id} className="mt-4">
          <h3 className="text-[0.6rem] font-semibold uppercase tracking-[0.26em] text-gold/85">{cat.title}</h3>
          <ul className="mt-2 grid grid-cols-2 gap-2">
            {cat.games.map((g) => {
              const owned = games ? findInLibrary(g.name, games) : null;
              return (
                <li key={g.name} className="overflow-hidden rounded-xl bg-white/[0.04]" data-testid="steam-favorite">
                  {g.art ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={g.art} alt="" loading="lazy" className="aspect-[460/215] w-full object-cover" />
                  ) : (
                    <div className="aspect-[460/215] w-full bg-gradient-to-br from-[#1b2838] to-[#2a475e]" />
                  )}
                  <div className="px-2.5 py-2">
                    <p className="truncate text-sm font-semibold">{g.name}</p>
                    <p className="truncate text-[0.65rem] text-cream/60">
                      {g.genre}
                      {owned && owned.minutes > 0 && <span className="text-[#9fd4f7]"> · {hours(owned.minutes)} on Steam</span>}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <Reviews />
      <Screenshots />
    </div>
  );
}

/** My Steam reviews: what I'd say about the games I've played. */
function Reviews() {
  const { result } = useSteam<SteamReviews>("reviews");
  if (!result?.ok || !result.data.reviews.length) return null;
  return (
    <div className="mt-5" data-testid="steam-reviews">
      <h3 className="text-[0.6rem] font-semibold uppercase tracking-[0.26em] text-gold/85">My Steam reviews · {result.data.count}</h3>
      <ul className="mt-2 space-y-2">
        {result.data.reviews.map((r) => (
          <li key={r.appid} className="overflow-hidden rounded-xl bg-white/[0.04]" data-testid="steam-review">
            <a href={r.url} target="_blank" rel="noopener noreferrer" className="flex gap-3 p-2.5 hover:bg-white/[0.04]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={r.header} alt="" loading="lazy" className="aspect-[460/215] w-24 shrink-0 self-start rounded-md object-cover" />
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  {r.recommended ? <ThumbsUp aria-label="Recommended" className="h-3.5 w-3.5 shrink-0 text-[#66c0f4]" /> : <ThumbsDown aria-label="Not recommended" className="h-3.5 w-3.5 shrink-0 text-[#d07a6a]" />}
                  <span className="truncate">{r.name}</span>
                </span>
                <span className="block text-[0.65rem] text-cream/55">
                  {r.minutes !== null && `${hours(r.minutes)} played`}
                  {r.postedAt !== null && ` · ${date(r.postedAt)}`}
                </span>
                {r.text && <span className="mt-1 line-clamp-3 block text-xs text-cream/80">{r.text}</span>}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** My screenshots, linked to Steam. */
function Screenshots() {
  const { result } = useSteam<SteamScreenshots>("screenshots");
  if (!result?.ok || !result.data.shots.length) return null;
  return (
    <div className="mt-5" data-testid="steam-screenshots">
      <h3 className="text-[0.6rem] font-semibold uppercase tracking-[0.26em] text-gold/85">My screenshots · {result.data.count}</h3>
      <ul className="mt-2 grid grid-cols-2 gap-2">
        {result.data.shots.map((x) => (
          <li key={x.id}>
            <a href={x.url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-xl bg-white/[0.04] hover:ring-1 hover:ring-[#66c0f4]/60" data-testid="steam-screenshot">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={x.image} alt={x.game ? `Screenshot from ${x.game}` : "Screenshot"} loading="lazy" className="aspect-video w-full object-cover" />
              {x.game && <span className="block truncate px-2 py-1 text-[0.65rem] text-cream/60">{x.game}</span>}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── The library ──────────────────────────────────────────────────────────────

type Sort = "played" | "recent" | "name";
const PAGE = 20;

function Library() {
  return (
    <Part<SteamLibrary> path="library" what="The game library">
      {(lib) => <LibraryList lib={lib} />}
    </Part>
  );
}

function LibraryList({ lib }: { lib: SteamLibrary }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("played");
  const [page, setPage] = useState(0);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? lib.games.filter((g) => g.name.toLowerCase().includes(q)) : lib.games.slice();
    if (sort === "played") list.sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name));
    else if (sort === "recent") list.sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || b.minutes - a.minutes);
    else list.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
    return list;
  }, [lib.games, query, sort]);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const at = Math.min(page, pages - 1);
  const slice = shown.slice(at * PAGE, at * PAGE + PAGE);
  const partial = lib.complete === false;
  return (
    <div data-testid="steam-library">
      <dl className="grid grid-cols-2 gap-2">
        <Stat label="Games" value={lib.count.toLocaleString("en-GB")} />
        {partial ? <Stat label="Shown here" value={lib.games.length} /> : <Stat label="Hours played" value={Math.round(lib.totalMinutes / 60).toLocaleString("en-GB")} />}
      </dl>
      {partial && (
        <p className="mt-2 text-xs text-cream/60" data-testid="steam-library-partial">
          Steam lists a whole library only to signed-in visitors, so these are the {lib.games.length} games my public profile names — played lately, showcased, reviewed or screenshotted.
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Search the library</span>
          <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-cream/50" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
            placeholder="Search…"
            className="w-full rounded-full border border-white/15 bg-white/[0.05] py-1.5 pl-8 pr-3 text-sm text-cream placeholder:text-cream/40 focus:border-[#66c0f4]/70 focus:outline-none"
            data-testid="steam-search"
          />
        </label>
        <label>
          <span className="sr-only">Sort by</span>
          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as Sort);
              setPage(0);
            }}
            className="h-full rounded-full border border-white/15 bg-[#1b2440] px-3 text-sm text-cream focus:border-[#66c0f4]/70 focus:outline-none"
            data-testid="steam-sort"
          >
            <option value="played">Most played</option>
            <option value="recent">Recently played</option>
            <option value="name">A–Z</option>
          </select>
        </label>
      </div>
      <p className="mt-2 text-xs text-cream/55" aria-live="polite" data-testid="steam-library-count">
        {partial ? (query ? `${shown.length} of the ${lib.games.length} shown` : `${lib.games.length} of ${lib.count} games`) : query ? `${shown.length} of ${lib.count} games` : `${lib.count} games`}
      </p>
      <ul className="mt-2 divide-y divide-white/[0.06]">
        {slice.map((g) => (
          <GameRow key={g.appid} game={g} sort={sort} />
        ))}
      </ul>
      {!slice.length && <p className="py-4 text-center text-sm text-cream/60">No games match “{query}”.</p>}
      {pages > 1 && (
        <nav className="mt-3 flex items-center justify-between text-sm" aria-label="Library pages">
          <button type="button" onClick={() => setPage(at - 1)} disabled={at === 0} className="astra-button astra-button--quiet !py-1 !text-xs disabled:opacity-40" data-testid="steam-prev">
            <ChevronLeft aria-hidden="true" className="h-3.5 w-3.5" />
            Previous
          </button>
          <span className="text-xs text-cream/70" data-testid="steam-page">
            Page {at + 1} of {pages}
          </span>
          <button type="button" onClick={() => setPage(at + 1)} disabled={at >= pages - 1} className="astra-button astra-button--quiet !py-1 !text-xs disabled:opacity-40" data-testid="steam-next">
            Next
            <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        </nav>
      )}
    </div>
  );
}

function GameRow({ game: g, sort }: { game: SteamGame; sort: Sort }) {
  const notes = [g.lastPlayed ? `Last played ${ago(g.lastPlayed)}` : g.minutes ? "Played" : g.recommended != null || g.progress ? null : "Not played yet", g.progress ? `${g.progress.unlocked}/${g.progress.total} achievements` : null].filter(Boolean);
  return (
    <li className="flex items-center gap-3 py-2" data-testid="steam-game">
      {g.icon ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={g.icon} alt="" width={32} height={32} loading="lazy" className="h-8 w-8 shrink-0 rounded-md" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={g.header} alt="" loading="lazy" className="h-8 w-[68px] shrink-0 rounded-md bg-white/10 object-cover" />
      )}
      <div className="min-w-0 flex-1">
        <a href={`https://store.steampowered.com/app/${g.appid}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-sm font-semibold hover:text-[#9fd4f7]">
          <span className="truncate">{g.name}</span>
          {g.recommended === true && <ThumbsUp aria-label="Reviewed: recommended" className="h-3 w-3 shrink-0 text-[#66c0f4]" />}
          {g.recommended === false && <ThumbsDown aria-label="Reviewed: not recommended" className="h-3 w-3 shrink-0 text-[#d07a6a]" />}
        </a>
        {notes.length > 0 && <p className="text-[0.65rem] text-cream/55">{notes.join(" · ")}</p>}
      </div>
      <span className={cn("shrink-0 text-sm tabular-nums", sort === "played" ? "text-cream" : "text-cream/70")}>{hours(g.minutes)}</span>
    </li>
  );
}

// ── Achievements ─────────────────────────────────────────────────────────────

function Achievements() {
  const [game, setGame] = useState<number | null>(null);
  if (game !== null) return <GameDetail appid={game} back={() => setGame(null)} />;
  return (
    <Part<SteamAchievements> path="achievements" what="Achievements">
      {(a) => (
        <div data-testid="steam-achievements">
          {a.overall ? (
            <dl className="grid grid-cols-3 gap-2">
              <Stat label="Unlocked" value={a.overall.unlocked.toLocaleString("en-GB")} />
              {a.overall.games !== null && <Stat label="In games" value={a.overall.games} />}
              {a.overall.rare !== null && <Stat label="Rare" value={a.overall.rare} />}
            </dl>
          ) : (
            <dl className="grid grid-cols-3 gap-2">
              <Stat label="Unlocked" value={a.unlocked.toLocaleString("en-GB")} />
              <Stat label="Of" value={a.total.toLocaleString("en-GB")} />
              <Stat label="Perfect games" value={a.perfect} />
            </dl>
          )}
          {a.overall && a.overall.rare !== null && <p className="mt-2 text-xs text-cream/55">Rare: unlocked by fewer than 10% of players.</p>}
          {a.rarest && a.rarest.length > 0 && (
            <>
              <h3 className="mt-4 text-[0.6rem] font-semibold uppercase tracking-[0.26em] text-gold/85">Rarest</h3>
              <ul className="mt-2 space-y-1.5" data-testid="steam-rarest">
                {a.rarest.map((x, i) => (
                  <li key={`${x.appid}-${x.name}-${i}`} className="flex items-center gap-2.5 rounded-xl bg-white/[0.04] p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {x.icon ? <img src={x.icon} alt="" width={36} height={36} loading="lazy" className="h-9 w-9 shrink-0 rounded-md ring-1 ring-gold/60" /> : <Trophy aria-hidden="true" className="h-5 w-5 shrink-0 text-gold" />}
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{x.name}</span>
                      <span className="block truncate text-[0.65rem] text-cream/60">
                        {x.game}
                        {x.rarity !== null && <span className="text-gold/90"> · {x.rarity}% of players</span>}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="mt-3 text-xs text-cream/55">{a.overall ? `Progress in the ${a.games.length} games my profile names:` : `Across my ${a.games.length} most played games with achievements.`}</p>
          <h3 className="mt-4 text-[0.6rem] font-semibold uppercase tracking-[0.26em] text-gold/85">By game</h3>
          <ul className="mt-2 space-y-2">
            {a.games.map((g) => (
              <li key={g.appid}>
                <button type="button" onClick={() => setGame(g.appid)} className="w-full rounded-xl bg-white/[0.04] p-2.5 text-left transition-colors hover:bg-white/[0.08]" data-testid="steam-ach-game">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-semibold">{g.name}</span>
                    <span className="shrink-0 text-xs tabular-nums text-cream/70">
                      {g.unlocked}/{g.total}
                    </span>
                  </span>
                  <span className="mt-1.5 block">
                    <Bar value={g.total ? g.unlocked / g.total : 0} label={`${g.name}: ${g.unlocked} of ${g.total}`} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {a.recent.length > 0 && (
            <>
              <h3 className="mt-4 text-[0.6rem] font-semibold uppercase tracking-[0.26em] text-gold/85">Latest unlocks</h3>
              <ul className="mt-2 space-y-1.5">
                {a.recent.map((u) => (
                  <li key={`${u.appid}-${u.name}-${u.unlockedAt}`} className="flex items-start gap-2 text-sm">
                    <Trophy aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" />
                    <span className="min-w-0">
                      <span className="font-semibold">{u.name}</span> <span className="text-cream/60">· {u.game}</span>
                      <span className="block text-[0.65rem] text-cream/50">{date(u.unlockedAt)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </Part>
  );
}

function GameDetail({ appid, back }: { appid: number; back: () => void }) {
  return (
    <div data-testid="steam-ach-detail">
      <button type="button" onClick={back} className="astra-button astra-button--quiet mb-3 !py-1 !text-xs">
        <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
        All games
      </button>
      <Part<GameAchievements> path={`achievements/${appid}`} what="This game's achievements">
        {(g) => (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={g.header} alt="" className="aspect-[460/215] w-full rounded-xl object-cover" />
            <p className="mt-2 font-display text-lg font-extrabold">{g.name}</p>
            <p className="mb-1.5 text-xs text-cream/70">
              {g.unlocked} of {g.total} unlocked
            </p>
            <Bar value={g.total ? g.unlocked / g.total : 0} label={`${g.unlocked} of ${g.total} unlocked`} />
            <ul className="mt-3 space-y-2">
              {g.achievements.map((a) => {
                const secret = a.hidden && a.unlockedAt === null;
                const img = a.unlockedAt !== null ? a.icon : a.iconLocked;
                return (
                  <li key={a.id} className={cn("flex items-start gap-3 rounded-xl p-2", a.unlockedAt !== null ? "bg-white/[0.05]" : "opacity-70")}>
                    {img ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={img} alt="" width={40} height={40} loading="lazy" className="h-10 w-10 shrink-0 rounded-md" />
                    ) : (
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-white/10">
                        <Trophy aria-hidden="true" className="h-4 w-4 text-cream/50" />
                      </span>
                    )}
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{secret ? "Hidden achievement" : a.name}</span>
                      {!secret && a.description && <span className="block text-xs text-cream/65">{a.description}</span>}
                      <span className="block text-[0.65rem] text-cream/50">
                        {a.unlockedAt !== null ? (a.unlockedAt ? `Unlocked ${date(a.unlockedAt)}` : "Unlocked") : "Locked"}
                        {a.rarity !== null && ` · ${a.rarity}% of players`}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Part>
    </div>
  );
}

// ── Friends ──────────────────────────────────────────────────────────────────

const FRIENDS_SHOWN = 40;

function Friends() {
  const [all, setAll] = useState(false);
  return (
    <Part<SteamFriends> path="friends" what="The friends list">
      {(f) => {
        const list = all ? f.friends : f.friends.slice(0, FRIENDS_SHOWN);
        const online = f.friends.filter((x) => x.status !== "offline").length;
        return (
          <div data-testid="steam-friends">
            <dl className="grid grid-cols-2 gap-2">
              <Stat label="Friends" value={f.count} />
              <Stat label="Online now" value={online} />
            </dl>
            <ul className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {list.map((x) => (
                <li key={x.steamId} className="flex items-center gap-2.5 rounded-xl bg-white/[0.04] p-2" data-testid="steam-friend">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {x.avatar ? <img src={x.avatar} alt="" width={32} height={32} loading="lazy" className="h-8 w-8 shrink-0 rounded-md" /> : <span className="h-8 w-8 shrink-0 rounded-md bg-white/10" />}
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{x.name}</span>
                    <span className={cn("block truncate text-[0.65rem]", x.playing ? "text-[#a3cf06]" : x.status !== "offline" ? "text-[#9fd4f7]" : "text-cream/50")}>
                      {x.playing ? `Playing ${x.playing}` : STATUS_TEXT[x.status]}
                      {x.since && !x.playing && x.status === "offline" ? ` · since ${new Date(x.since).getFullYear()}` : ""}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            {!all && f.friends.length > FRIENDS_SHOWN && (
              <button type="button" onClick={() => setAll(true)} className="astra-button astra-button--quiet mt-3 !py-1.5 !text-xs">
                Show all {f.friends.length}
              </button>
            )}
            {f.count > f.friends.length && <p className="mt-2 text-xs text-cream/50">Showing the first {f.friends.length} of {f.count}.</p>}
          </div>
        );
      }}
    </Part>
  );
}

// ── Recent activity ──────────────────────────────────────────────────────────

function Recent() {
  return (
    <Part<SteamRecent> path="recent" what="Recent activity">
      {(r, res) => (
        <div data-testid="steam-recent">
          <dl className="grid grid-cols-2 gap-2">
            <Stat label="Last 2 weeks" value={r.minutes2Weeks ? hours(r.minutes2Weeks) : "0 h"} />
            <Stat label="Games" value={r.games.length} />
          </dl>
          {r.games.length === 0 ? (
            <p className="mt-4 text-sm text-cream/70">Nothing played in the last two weeks.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {r.games.map((g) => (
                <li key={g.appid} className="overflow-hidden rounded-xl bg-white/[0.04]" data-testid="steam-recent-game">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={g.header} alt="" loading="lazy" className="aspect-[460/215] w-full object-cover" />
                  <div className="flex items-baseline justify-between gap-2 px-3 pt-2">
                    <span className="truncate text-sm font-semibold">{g.name}</span>
                    <span className="shrink-0 text-xs tabular-nums text-cream/70">
                      {g.minutes2Weeks > 0 ? `${hours(g.minutes2Weeks)} lately${g.minutes ? ` · ${hours(g.minutes)} total` : ""}` : g.minutes ? `${hours(g.minutes)} total` : ""}
                    </span>
                  </div>
                  <p className="px-3 pb-2 text-[0.65rem] text-cream/55">
                    {[g.lastPlayed ? `Last played ${date(g.lastPlayed)}` : null, g.progress ? `${g.progress.unlocked}/${g.progress.total} achievements` : null].filter(Boolean).join(" · ") || " "}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {res.source !== "api" && <p className="mt-3 text-xs text-cream/50">From Steam&apos;s public profile.</p>}
        </div>
      )}
    </Part>
  );
}
