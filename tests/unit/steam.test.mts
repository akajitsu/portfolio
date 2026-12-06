// Unit tests for the Steam server code (src/lib/steam): what each section answers with and without
// the API key, the public profile's pages (no key), private parts, Steam's errors, caching, the
// visitor limit — and that the key never appears in an answer. Steam itself is stubbed (no network;
// the pages below copy the shape of Steam's markup, with test values only): npm test
const { answer, readSection, allow, resetSteamCache, STEAM_ID } = await import("../../src/lib/steam/server.ts");
const { parseProfileFeed, plain } = await import("../../src/lib/steam/feed.ts");
const { steamDate, parseReviewsPage } = await import("../../src/lib/steam/community.ts");

let failures = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`);
};

// ── A stand-in Steam (shapes as the Steam Web API documents them; test values only) ──
const FEED = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<profile>
	<steamID64>${STEAM_ID}</steamID64>
	<steamID><![CDATA[TestPlayer]]></steamID>
	<onlineState>in-game</onlineState>
	<stateMessage><![CDATA[In-Game<br/>Test Game One]]></stateMessage>
	<privacyState>public</privacyState>
	<avatarFull><![CDATA[https://avatars.fastly.steamstatic.com/test_full.jpg]]></avatarFull>
	<memberSince>September 12, 2017</memberSince>
	<hoursPlayed2Wk>3.5</hoursPlayed2Wk>
	<summary><![CDATA[&quot;Hello&quot; <br> world &amp; more]]></summary>
	<mostPlayedGames>
		<mostPlayedGame><gameName><![CDATA[Test Game One]]></gameName><gameLink><![CDATA[https://steamcommunity.com/app/111]]></gameLink><gameIcon><![CDATA[https://example.test/i.jpg]]></gameIcon><hoursPlayed>3.5</hoursPlayed><hoursOnRecord>1,204.5</hoursOnRecord><statsName><![CDATA[TestOne]]></statsName></mostPlayedGame>
	</mostPlayedGames>
	<groups><group><groupName><![CDATA[A Group]]></groupName><avatarFull><![CDATA[https://example.test/group.jpg]]></avatarFull><summary><![CDATA[group summary]]></summary></group></groups>
</profile>`;

// The public profile's pages, in the shape Steam renders them (test values only).
const PROFILE_PAGE = `<html><head></head><body>
<script>g_rgProfileData = {"url":"https:\\/\\/steamcommunity.com\\/profiles\\/${STEAM_ID}\\/","steamid":"${STEAM_ID}","personaname":"TestPlayer","summary":"Page summary"};</script>
<div class="profile_header_bg"><div class="playerAvatarAutoSizeInner"><div class="profile_avatar_frame"><img src="https://shared.fastly.steamstatic.com/frame.png"></div><img src="https://avatars.fastly.steamstatic.com/abc123_full.jpg"></div>
<div class="persona_name persona_level">Level <div class="friendPlayerLevel lvl_10"><span class="friendPlayerLevelNum">12</span></div></div>
<div class="profile_header_badge"><a href="x" class="favorite_badge"><div class="favorite_badge_icon"><img src="https://community.fastly.steamstatic.com/badge.png" class="badge_icon small"></div><div class="favorite_badge_description"><div class="name ellipsis">Years of Service</div><div class="xp">450 XP</div></div></a></div>
</div><div class="profile_content">
<div class="profile_in_game persona online"><div class="profile_in_game_header">Currently Online</div></div>
<a href="x"><span class="count_link_label">Badges</span>&nbsp;<span class="profile_count_link_total">
 8 </span></a>
<a href="x"><span class="count_link_label">Games</span>&nbsp;<span class="profile_count_link_total">
 38 </span></a>
<a href="x"><span class="count_link_label">Screenshots</span>&nbsp;<span class="profile_count_link_total">
 2 </span></a>
<a href="x"><span class="count_link_label">Friends</span>&nbsp;<span class="profile_count_link_total">
 3 </span></a>
<div class="profile_group profile_primary_group"><div class="profile_group_avatar"><a href="https://steamcommunity.com/groups/testgroup"><img src="https://avatars.fastly.steamstatic.com/g_medium.jpg"></a></div><a class="whiteLink" href="https://steamcommunity.com/groups/testgroup"> Test Group </a><div class="profile_group_membercount">1,215 Members</div></div>
<div class="profile_topfriends profile_count_link_preview">
<div class="friendBlock persona in-game" data-miniprofile="1"><a class="friendBlockLinkOverlay" href="https://steamcommunity.com/id/one"></a><div class="friendPlayerLevel lvl_50"><span class="friendPlayerLevelNum">54</span></div><div class="playerAvatar in-game"><img src="https://avatars.fastly.steamstatic.com/f1_medium.jpg"></div><div class="friendBlockContent">
 Friend One<br><span class="friendSmallText"><span class="linkFriend_in-game">In-Game<br/>Test Game Two</span></span></div></div>
</div>
<div class="profile_customization_area"><div class="profile_customization"><div class="profile_customization_header">Rarest Achievement Showcase</div>
<div class="achievement_showcase"><div class="showcase_content_bg">
<div class="showcase_achievement first rare" data-tooltip-html="&lt;div class=&quot;achievement_tooltip_icon rare&quot;&gt;&lt;img src=&quot;https://shared.fastly.steamstatic.com/community_assets/images/apps/111/rare.jpg&quot;&gt;&lt;/div&gt;&lt;div class=&quot;achievement_tooltip_name&quot;&gt;Party&amp;#39;s Over&lt;/div&gt;&lt;div class=&quot;achievement_tooltip_desc&quot;&gt;Be quick&lt;/div&gt;&lt;img class=&quot;achievement_tooltip_capsule&quot; src=&quot;https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/111/capsule_184x69.jpg&quot; alt=&quot;Test Game One&quot;&gt;&lt;div class=&quot;achievement_tooltip_percent rare&quot;&gt;0.5% of players have this&lt;/div&gt;"><a href="https://steamcommunity.com/profiles/${STEAM_ID}/achievements/111"><img src="x"></a></div>
</div><div class="showcase_content_bg showcase_stats_row"><div class="showcase_stat" data-tooltip-text="642 achievements in 41 different games."><div class="value">642</div><div class="label">Achievements</div></div><div class="showcase_stat"><div class="value">63</div><div class="label">Rare Achievements</div></div></div></div></div>
<div class="profile_customization"><div class="profile_recentgame_header profile_customization_header"><div>Recent Activity</div><div class="recentgame_quicklinks recentgame_recentplaytime"><div>3.5 hours past 2 weeks</div></div></div>
<div class="recent_games">
<div class="recent_game"><div class="recent_game_content"><div class="game_info"><div class="game_info_cap "><a href="https://steamcommunity.com/app/111"><img class="game_capsule" src="x"></a></div><div class="game_info_details">
 1,204.5 hrs on record<br>
 last played on 5 Dec </div><div class="game_name"><a class="whiteLink" href="https://steamcommunity.com/app/111">Test Game One</a></div></div>
<div class="game_info_stats"><span class="game_info_achievement_summary"><a class="whiteLink" href="x">2 / 3 Achievements</a></span></div></div></div>
<div class="recent_game"><div class="recent_game_content"><div class="game_info"><div class="game_info_cap "><a href="https://steamcommunity.com/app/222"><img class="game_capsule" src="x"></a></div><div class="game_info_details">
 5 hrs on record<br>
 last played on 18 Sep </div><div class="game_name"><a class="whiteLink" href="https://steamcommunity.com/app/222">Test Game Two</a></div></div></div></div>
</div><div class="recentgame_quicklinks recentgame_bottom"></div></div></div>
</div></body></html>`;

const FRIENDS_PAGE = `<div class="profile_friends search_results" id="search_results">
<div class="selectable friend_block_v2 persona offline  " id="fr_3" data-steamid="7650000000000003" data-miniprofile="3"><a class="selectable_overlay" data-container="#fr_3" href="https://steamcommunity.com/id/three"></a><div class="player_avatar friend_block_link_overlay offline"><img src="https://avatars.fastly.steamstatic.com/f3_medium.jpg"></div><div class="friend_block_content">Friend &amp; Three<br><span class="friend_small_text">Last Online 3 days ago</span></div></div>
<div class="selectable friend_block_v2 persona in-game  " id="fr_1" data-steamid="76561197960265729" data-miniprofile="1"><a class="selectable_overlay" data-container="#fr_1" href="https://steamcommunity.com/id/one"></a><div class="player_avatar friend_block_link_overlay in-game"><img src="https://avatars.fastly.steamstatic.com/f1_medium.jpg"></div><div class="friend_block_content">Friend One<br><span class="friend_small_text"><span class="friend_game_link">Test Game Two</span></span></div></div>
<div class="selectable friend_block_v2 persona online  " id="fr_2" data-steamid="7650000000000002" data-miniprofile="2"><a class="selectable_overlay" data-container="#fr_2" href="https://steamcommunity.com/id/two"></a><div class="player_avatar friend_block_link_overlay online"><img src="https://avatars.fastly.steamstatic.com/f2_medium.jpg"></div><div class="friend_block_content">Friend Two<br><span class="friend_small_text">Online</span></div></div>
</div>`;

const BADGES_PAGE = `<div class="profile_xp_block"><div class="profile_xp_block_left"><span class="profile_xp_block_level">Level <span class="friendPlayerLevel lvl_10"><span class="friendPlayerLevelNum">12</span></span></span><span class="profile_xp_block_xp">XP 1,196</span></div><div class="profile_xp_block_mid"><div class="profile_xp_block_remaining">4 XP to reach Level 13</div></div></div>
<div id="badge_badge_1" class="badge_row is_link"><a class="badge_row_overlay" href="https://steamcommunity.com/profiles/${STEAM_ID}/badges/1"></a><div class="badge_info"><div class="badge_info_image"><img src="https://community.fastly.steamstatic.com/trans.gif" data-delayed-image="https://community.fastly.steamstatic.com/public/images/badges/02_years/steamyears9_80.png" class="badge_icon"></div><div class="badge_info_description"><div class="badge_info_title">Years of Service</div><div>
 450 XP </div><div class="badge_info_unlocked">
 Unlocked 12 Sep, 2026 @ 7:06am </div></div></div></div>
<div id="badge_game" class="badge_row is_link"><a class="badge_row_overlay" href="https://steamcommunity.com/profiles/${STEAM_ID}/gamecards/3027110/"></a><div class="badge_info"><div class="badge_info_image"><img src="https://community.fastly.steamstatic.com/trans.gif" data-delayed-image="https://shared.fastly.steamstatic.com/game_badge.png" class="badge_icon"></div><div class="badge_info_description"><div class="badge_info_title">Summer Collection</div><div>
 Level 1, 100 XP </div><div class="badge_info_unlocked">
 Unlocked 10 Dec, 2024 @ 6:05am </div></div></div></div>`;

const REVIEWS_PAGE = `<div class="review_stat">Showing 1-2 of 2 entries</div>
<div class="review_box"><div class="review_box_content"><div class="leftcol"><a href="https://steamcommunity.com/app/444" class="game_capsule_ctn "><img class="game_capsule" src="x"></a></div>
<div class="rightcol"><div class="vote_header"><div class="thumb"><a href="https://steamcommunity.com/profiles/${STEAM_ID}/recommended/444/"><img src="x"></a></div><div class="title"><a href="https://steamcommunity.com/profiles/${STEAM_ID}/recommended/444/">Recommended</a></div><div class="hours">
 323.9 hrs on record (26.5 hrs at review time) </div></div>
<div class="content "><br>Again and again<br>Again and again<br>Again and again<br>Again and again</div>
<div class="posted">Posted 10 December, 2024. </div></div></div></div>
<div class="review_box"><div class="review_box_content"><div class="leftcol"><a href="https://steamcommunity.com/app/222" class="game_capsule_ctn "><img class="game_capsule" src="x"></a></div>
<div class="rightcol"><div class="vote_header"><div class="thumb"><a href="https://steamcommunity.com/profiles/${STEAM_ID}/recommended/222/"><img src="x"></a></div><div class="title"><a href="https://steamcommunity.com/profiles/${STEAM_ID}/recommended/222/">Not Recommended</a></div><div class="hours">
 5.0 hrs on record </div></div>
<div class="content ">Not for me &amp; that's fine</div>
<div class="posted">Posted 6 December, 2024. </div></div></div></div>`;

const SHOTS_PAGE = `<div class="popup_block"><a class="popup_menu_item" id="sharedfiles_filterselect_app_option_0" onclick="javascript:SelectSharedFilesContentFilter({ 'appid': '0' });">All games</a><a class="popup_menu_item" onclick="javascript:SelectSharedFilesContentFilter({ 'appid': '555' });">Test Shots Game</a></div>
<div class="imageWallRow"><a href="https://steamcommunity.com/sharedfiles/filedetails/?id=901"
 onclick="return OnScreenshotClicked( 901 );" class="profile_media_item modalContentLink   ugc" data-appid="555" data-publishedfileid="901"><div style="background-image: url('https://images.steamusercontent.com/ugc/1/AAA/');" class="imgWallItem"></div></a></div>
<div class="imageWallRow"><a href="https://steamcommunity.com/sharedfiles/filedetails/?id=902"
 onclick="return OnScreenshotClicked( 902 );" class="profile_media_item modalContentLink  auto_height ugc" data-appid="555" data-publishedfileid="902"><div style="" class="imgWallItem"><img style="width: 100%" src="https://images.steamusercontent.com/ugc/2/BBB/?imw=5000"></div></a></div>`;

const ssr = (queries: unknown[]) => `<script type="application/json" id="valve-ssr-data" nonce="n">${JSON.stringify({ route: "/profiles/:steamid/achievements/:appid", renderContext: { queryData: JSON.stringify({ queries }) } }).replace(/</g, "\\u003c")}</script>`;
const ACH_PAGE = ssr([
  { queryKey: ["achievements", 111, "user_achievements", STEAM_ID], state: { data: { achievements: { "0": { internal_key: 0, unlocked: true, unlock_time: 1700000100 }, "1": { internal_key: 1, unlocked: true, unlock_time: 1700000200 }, "2": { internal_key: 2, progress: 3 } } } } },
  { queryKey: ["achievements", 111, "schema_v2"], state: { data: { groups: [{ achievements: [{ internal_key: 0, api_name: "A", name: "First", description: "Do the first thing", icon_achieved: "a.jpg", icon_unachieved: "a_g.jpg" }, { internal_key: 1, api_name: "B", name: "Second", description: "" }, { internal_key: 2, api_name: "C", name: "Third", description: "Hard one", hidden: true }, { internal_key: 3, api_name: "OLD", name: "Archived", archived: true }] }] } } },
  { queryKey: ["achievements", 111, "globalpercentages"], state: { data: { percentages: { "0": 61.25, "1": 12.04, "2": 1.9 } } } },
  { queryKey: ["StoreItem", "app_111", "default_info"], state: { data: { name: "Test Game One" } } },
]);

const KEY = "TESTKEY-0123456789ABCDEF";
type Reply = { status?: number; json?: unknown; text?: string };
let routes: Record<string, (u: URL) => Reply> = {};
const calls: string[] = [];
globalThis.fetch = (async (input: string | URL) => {
  const u = new URL(String(input));
  calls.push(u.pathname + u.search);
  if (u.searchParams.has("key") && u.searchParams.get("key") !== KEY) return new Response("bad key in test", { status: 500 });
  // The most specific route first (the table's order), matched anywhere in the address.
  const route = Object.keys(routes).find((p) => u.href.includes(p));
  if (!route) return new Response("not stubbed", { status: 500 });
  const r = routes[route](u);
  return r.json !== undefined ? Response.json(r.json, { status: r.status ?? 200 }) : new Response(r.text ?? "", { status: r.status ?? 200 });
}) as typeof fetch;

const steamApi: Record<string, (u: URL) => Reply> = {
  "xml=1": () => ({ text: FEED }),
  "/friends/": () => ({ text: FRIENDS_PAGE }),
  "/badges/": () => ({ text: BADGES_PAGE }),
  "/recommended/": () => ({ text: REVIEWS_PAGE }),
  "/screenshots/": () => ({ text: SHOTS_PAGE }),
  "/achievements/": (u) => (u.pathname.includes("/achievements/111") ? { text: ACH_PAGE } : { text: ssr([]) }),
  appdetails: (u) => ({ json: { [u.searchParams.get("appids")!]: { success: true, data: { name: `Store Name ${u.searchParams.get("appids")}` } } } }),
  "/profiles/": () => ({ text: PROFILE_PAGE }),
  GetPlayerSummaries: (u) => ({
    json: {
      response: {
        players: u.searchParams
          .get("steamids")!
          .split(",")
          .map((id, i) => (id === STEAM_ID ? { steamid: id, personaname: "TestPlayer", avatarfull: "https://avatars.fastly.steamstatic.com/me.jpg", profileurl: "https://steamcommunity.com/id/test/", personastate: 1, timecreated: 1505200000, loccountrycode: "GB" } : { steamid: id, personaname: `Friend ${i}`, avatarfull: `https://avatars.fastly.steamstatic.com/f${i}.jpg`, personastate: i === 1 ? 1 : 0, gameextrainfo: i === 2 ? "Test Game Two" : undefined })),
      },
    },
  }),
  GetSteamLevel: () => ({ json: { response: { player_level: 27 } } }),
  GetOwnedGames: () => ({
    json: {
      response: {
        game_count: 3,
        games: [
          { appid: 222, name: "Test Game Two", playtime_forever: 300, img_icon_url: "abc", has_community_visible_stats: true, rtime_last_played: 1700000000 },
          { appid: 111, name: "Test Game One", playtime_forever: 72270, playtime_2weeks: 210, img_icon_url: "def", has_community_visible_stats: true },
          { appid: 333, name: "No Stats", playtime_forever: 50 },
        ],
      },
    },
  }),
  GetRecentlyPlayedGames: () => ({ json: { response: { total_count: 1, games: [{ appid: 111, name: "Test Game One", playtime_2weeks: 210, playtime_forever: 72270 }] } } }),
  GetFriendList: () => ({ json: { friendslist: { friends: [{ steamid: "7650000000000001", friend_since: 1600000000 }, { steamid: "7650000000000002", friend_since: 1610000000 }, { steamid: "7650000000000003" }] } } }),
  GetPlayerAchievements: (u) =>
    u.searchParams.get("appid") === "111"
      ? { json: { playerstats: { gameName: "Test Game One", success: true, achievements: [{ apiname: "A", achieved: 1, unlocktime: 1700000100, name: "First", description: "Do the first thing" }, { apiname: "B", achieved: 1, unlocktime: 1700000200, name: "Second", description: "" }, { apiname: "C", achieved: 0, unlocktime: 0, name: "Third", description: "Hard one" }] } } }
      : { status: 400, json: { playerstats: { error: "Requested app has no stats", success: false } } },
  GetSchemaForGame: () => ({ json: { game: { availableGameStats: { achievements: [{ name: "A", displayName: "First", icon: "https://example.test/a.jpg", icongray: "https://example.test/a_g.jpg" }, { name: "C", displayName: "Third", hidden: 1 }] } } } }),
  GetGlobalAchievementPercentagesForApp: (u) => (u.searchParams.has("key") ? { status: 500 } : { json: { achievementpercentages: { achievements: [{ name: "A", percent: "61.25" }, { name: "B", percent: 12.04 }, { name: "C", percent: "1.9" }] } } }),
};

const req = (ip = "203.0.113.7") => new Request("https://example.test/api/steam/x", { headers: { "x-forwarded-for": ip } });
const fresh = (env: string | undefined, table = steamApi) => {
  resetSteamCache();
  routes = { ...table };
  calls.length = 0;
  if (env === undefined) delete process.env.STEAM_API_KEY;
  else process.env.STEAM_API_KEY = env;
};

// ── The public feed ──
const parsed = parseProfileFeed(FEED, STEAM_ID);
check("the feed: name, avatar (the profile's, not a group's), playing, member since", parsed?.profile.name === "TestPlayer" && parsed.profile.avatar.endsWith("test_full.jpg") && parsed.profile.playing?.name === "Test Game One" && parsed.profile.memberSince === "September 12, 2017");
check("…its summary as plain text (entities decoded, tags dropped; not a group's)", parsed?.profile.summary === '"Hello" world & more', String(parsed?.profile.summary));
check("…the last two weeks' games, hours to minutes (1,204.5 h)", parsed?.recent.length === 1 && parsed.recent[0].appid === 111 && parsed.recent[0].minutes2Weeks === 210 && parsed.recent[0].minutes === 72270);
check("a feed for someone else, or not a profile, is refused", parseProfileFeed(FEED.replace(STEAM_ID, "123"), STEAM_ID) === null && parseProfileFeed("<html>private</html>", STEAM_ID) === null);
check("plain() keeps text, drops markup", plain("a<br/>b <a href='x'>c</a> &#39;d&#x27;") === "a b c 'd'");

// ── Steam's dates ──
const NOW = Date.UTC(2026, 11, 6);
const iso = (t: string) => new Date(steamDate(t, NOW) ?? 0).toISOString().slice(0, 16);
check("dates as Steam writes them (day first, month first, with a time, without a year)", iso("12 September, 2017") === "2017-09-12T00:00" && iso("Sep 12, 2017") === "2017-09-12T00:00" && iso("11 Aug, 2022 @ 5:53pm") === "2022-08-11T17:53" && iso("5 Dec") === "2026-12-05T00:00", [iso("12 September, 2017"), iso("11 Aug, 2022 @ 5:53pm"), iso("5 Dec")].join(" "));
check("…a day without a year that would be in the future is last year's; nonsense is null", iso("25 Dec") === "2025-12-25T00:00" && steamDate("soon", NOW) === null);
check("a review said over and over is said once", parseReviewsPage(REVIEWS_PAGE, NOW).reviews[0].text === "Again and again …", parseReviewsPage(REVIEWS_PAGE, NOW).reviews[0].text);

// ── No key: everything the public profile shows ──
fresh(undefined);
type R = { ok: boolean; source?: string; reason?: string; data?: any };
const p0 = (await readSection("profile")) as R;
check("no key: the profile, from the feed and the profile page", p0.ok && p0.source === "public-profile" && p0.data.name === "TestPlayer" && p0.data.memberSince === "September 12, 2017" && p0.data.level === 12 && p0.data.gameCount === 38, JSON.stringify(p0.data ?? p0).slice(0, 200));
check("…its counts, favourite badge, group and avatar frame", p0.data?.counts.badges === 8 && p0.data.counts.screenshots === 2 && p0.data.favoriteBadge?.name === "Years of Service" && p0.data.favoriteBadge.xp === 450 && p0.data.group?.name === "Test Group" && p0.data.group.members === 1215 && p0.data.avatarFrame === "https://shared.fastly.steamstatic.com/frame.png");
const r0 = (await readSection("recent")) as R;
check("no key: the recent activity, with the feed's two-week hours and the achievement progress", r0.ok && r0.source === "public-profile" && r0.data.minutes2Weeks === 210 && r0.data.games.length === 2 && r0.data.games[0].minutes2Weeks === 210 && r0.data.games[0].minutes === 72270 && r0.data.games[0].progress?.total === 3 && new Date(r0.data.games[1].lastPlayed).getUTCMonth() === 8, JSON.stringify(r0.data?.games?.[0]).slice(0, 220));
const l0 = (await readSection("library")) as R;
const l0names = (l0.data?.games ?? []).map((g: { name: string }) => g.name);
check("no key: the library's count, and the games the profile names (marked incomplete)", l0.ok && l0.data.count === 38 && l0.data.complete === false && l0names.includes("Test Game One") && l0names.includes("Test Game Two") && l0names.includes("Test Shots Game") && l0names.includes("Store Name 444"), l0names.join(", "));
check("…hours from reviews, and the review's verdict", l0.data?.games.find((g: { appid: number }) => g.appid === 444)?.minutes === 19434 && l0.data.games.find((g: { appid: number }) => g.appid === 222)?.recommended === false);
const f0 = (await readSection("friends")) as R;
check("no key: friends from the friends page, playing first, names decoded, levels where shown", f0.ok && f0.data.count === 3 && f0.data.friends[0].playing === "Test Game Two" && f0.data.friends[0].level === 54 && f0.data.friends[1].status === "online" && f0.data.friends[2].name === "Friend & Three", JSON.stringify(f0.data?.friends?.map((f: { name: string }) => f.name)));
const a0 = (await readSection("achievements")) as R;
check("no key: the showcase's totals and rarest, and progress from each game's page", a0.ok && a0.data.overall.unlocked === 642 && a0.data.overall.games === 41 && a0.data.overall.rare === 63 && a0.data.rarest[0].name === "Party's Over" && a0.data.rarest[0].rarity === 0.5 && a0.data.rarest[0].game === "Test Game One" && a0.data.games.length === 1 && a0.data.games[0].unlocked === 2 && a0.data.games[0].total === 3 && a0.data.recent[0].name === "Second", JSON.stringify(a0.data ?? a0).slice(0, 240));
const g0 = (await readSection("achievements", "111")) as R;
const g0a = g0.data?.achievements ?? [];
check("no key: one game's achievements from its page (icons on the CORS CDN, rarity, hidden, archived left out)", g0.ok && g0.data.name === "Test Game One" && g0a.length === 3 && g0a[0].id === "B" && g0a[1].icon === "https://shared.fastly.steamstatic.com/community_assets/images/apps/111/a.jpg" && g0a[1].rarity === 61.3 && g0a[2].unlockedAt === null && g0a[2].hidden === true, JSON.stringify(g0a.map((x: { id: string }) => x.id)));
const none = (await readSection("achievements", "777")) as R;
check("…a game without achievements: not found", !none.ok && none.reason === "not-found");
const b0 = (await readSection("badges")) as R;
check("no key: badges with XP, dates and pictures, and the level", b0.ok && b0.data.level === 12 && b0.data.xp === 1196 && b0.data.count === 8 && b0.data.badges.length === 2 && b0.data.badges[0].xp === 450 && b0.data.badges[0].icon.endsWith("steamyears9_80.png") && b0.data.badges[1].detail === "Level 1" && b0.data.badges[1].id === "game-3027110" && new Date(b0.data.badges[0].unlockedAt).toISOString().startsWith("2026-09-12T07:06"), JSON.stringify(b0.data?.badges?.[1]));
const v0 = (await readSection("reviews")) as R;
check("no key: reviews, named from the store when the page only shows art", v0.ok && v0.data.count === 2 && v0.data.reviews[0].name === "Store Name 444" && v0.data.reviews[0].minutesAtReview === 1590 && v0.data.reviews[1].name === "Test Game Two" && v0.data.reviews[1].recommended === false && v0.data.reviews[1].text === "Not for me & that's fine", JSON.stringify(v0.data?.reviews?.map((r: { name: string }) => r.name)));
const s0 = (await readSection("screenshots")) as R;
check("no key: screenshots (both kinds of tile), with their game, sized for showing", s0.ok && s0.data.count === 2 && s0.data.shots.length === 2 && s0.data.shots[0].game === "Test Shots Game" && s0.data.shots[1].image.startsWith("https://images.steamusercontent.com/ugc/2/BBB/?imw=1024"), JSON.stringify(s0.data?.shots?.[1]));
check("no key: no Web API calls at all", !calls.some((c) => c.startsWith("/I")), calls.filter((c) => c.startsWith("/I")).join(" "));
const before0 = calls.length;
await readSection("library");
await readSection("achievements");
await readSection("profile");
check("…and the pages are kept: asking again reads nothing new", calls.length === before0, `${calls.length - before0} new calls`);

// A private profile, or a page Steam keeps for signed-in visitors.
fresh(undefined, { ...steamApi, "xml=1": () => ({ text: "<html>private</html>" }), "/profiles/": () => ({ text: '<script>g_rgProfileData = {"steamid":"' + STEAM_ID + '"};</script><div class="profile_private_info">This profile is private.</div>' }) });
const pp = (await readSection("profile")) as R;
const pl = (await readSection("library")) as R;
check("a private profile: said so", !pp.ok && pp.reason === "private" && !pl.ok && pl.reason === "private", `${pp.reason} ${pl.reason}`);
{
  fresh(undefined);
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    if (String(input).includes("/friends/")) {
      const res = new Response("<html>Sign in</html>", { status: 200 });
      Object.defineProperty(res, "url", { value: "https://steamcommunity.com/login/home/?goto=friends" });
      return res;
    }
    return realFetch(input, init);
  }) as typeof fetch;
  const fl = (await readSection("friends")) as R;
  check("a page Steam keeps for signed-in visitors: private (not an error, nothing guessed)", !fl.ok && fl.reason === "private");
  globalThis.fetch = realFetch;
}

// ── With the key ──
fresh(KEY);
const bodies: string[] = [];
const ask = async (section: string, appid?: string) => {
  const res = await answer(req(), section, appid);
  const text = await res.text();
  bodies.push(text);
  return { res, json: JSON.parse(text) };
};
const prof = await ask("profile");
check("profile: from the API, with level, game count and hours", prof.json.ok && prof.json.source === "api" && prof.json.data.level === 27 && prof.json.data.gameCount === 3 && prof.json.data.hours2Weeks === 3.5 && prof.json.data.status === "online", JSON.stringify(prof.json.data).slice(0, 200));
check("…member since from the account's creation time", prof.json.data.memberSince === 1505200000 * 1000);
check("…and the CDN may keep it (s-maxage)", /s-maxage=600/.test(prof.res.headers.get("cache-control") ?? ""));
const lib = await ask("library");
check("library: every game, most played first, with art and icons", lib.json.ok && lib.json.data.count === 3 && lib.json.data.games[0].appid === 111 && lib.json.data.games[0].header.includes("/111/header.jpg") && lib.json.data.games[0].icon.includes("/111/def.jpg") && lib.json.data.totalMinutes === 72620);
const rec = await ask("recent");
check("recent: the last two weeks", rec.json.ok && rec.json.data.games[0].minutes2Weeks === 210 && rec.json.data.minutes2Weeks === 210);
const fr = await ask("friends");
check("friends: names and avatars, playing first, then online, then the rest", fr.json.ok && fr.json.data.count === 3 && fr.json.data.friends[0].playing === "Test Game Two" && fr.json.data.friends[1].status === "online" && fr.json.data.friends[0].since !== undefined, fr.json.data.friends.map((f: { name: string }) => f.name).join(", "));
const ach = await ask("achievements");
check("achievements: counted over the games that have them (2 of 3)", ach.json.ok && ach.json.data.games.length === 1 && ach.json.data.unlocked === 2 && ach.json.data.total === 3 && ach.json.data.perfect === 0, JSON.stringify(ach.json.data).slice(0, 160));
check("…the latest unlocks first", ach.json.data.recent[0].name === "Second" && ach.json.data.recent[1].name === "First");
const one = await ask("achievements", "111");
const a = one.json.data?.achievements ?? [];
check("one game: each achievement with icon, rarity (string or number), unlocked first", one.json.ok && a.length === 3 && a[0].id === "B" && a[0].rarity === 12 && a[1].icon === "https://example.test/a.jpg" && a[1].rarity === 61.3 && a[2].unlockedAt === null && a[2].hidden === true, JSON.stringify(a.map((x: { id: string; rarity: number }) => [x.id, x.rarity])));
const notMine = await ask("achievements", "999");
check("a game that isn't in the library: not found (no Steam call for it)", !notMine.json.ok && notMine.json.reason === "not-found" && !calls.some((c) => c.includes("999")));
const junk = await answer(req(), "achievements", "12; drop");
const nope = await answer(req(), "wallet");
check("anything else: 404", junk.status === 404 && nope.status === 404);
check("the key appears in no answer", bodies.every((b) => !b.includes(KEY)) && !(await junk.text()).includes(KEY));

// Kept: asking again doesn't go back to Steam.
const before = calls.length;
await ask("library");
await ask("friends");
await Promise.all([ask("profile"), ask("profile")]);
check("answers are kept: asking again makes no new Steam calls", calls.length === before, `${calls.length - before} new calls`);

// Steam goes down after an answer was kept: the kept one stands in.
{
  const realNow = Date.now;
  const later = realNow() + 2 * 60 * 60_000;
  Date.now = () => later;
  routes.GetOwnedGames = () => ({ status: 502 });
  const stale = (await readSection("library")) as { ok: boolean; fetchedAt?: number };
  check("Steam down: the last good library stands in (marked with when it was read)", stale.ok && (stale.fetchedAt ?? later) < later);
  Date.now = realNow;
}

// ── Private parts, refused keys, "slow down" ──
fresh(KEY, { ...steamApi, GetFriendList: () => ({ status: 401, text: "<html><head><title>401 Unauthorized</title></head></html>" }), GetOwnedGames: () => ({ json: { response: {} } }) });
const priv = (await readSection("friends")) as { ok: boolean; reason?: string };
const privLib = (await readSection("library")) as { ok: boolean; reason?: string };
check("a private friends list or library: said so", !priv.ok && priv.reason === "private" && !privLib.ok && privLib.reason === "private");

fresh(KEY, { ...steamApi, GetPlayerSummaries: () => ({ status: 403, text: "<html><body><h1>Forbidden</h1>Access is denied. Retrying will not help. Please verify your <pre>key=</pre> parameter.</body></html>" }), GetOwnedGames: () => ({ status: 403, text: "Please verify your <pre>key=</pre> parameter." }) });
const badKeyProfile = (await readSection("profile")) as { ok: boolean; source?: string };
const badKeyLib = (await readSection("library")) as { ok: boolean; reason?: string; message?: string };
check("a key Steam refuses: the profile still shows (from the public profile)…", badKeyProfile.ok && badKeyProfile.source !== "api");
check("…and the rest says the key wasn't accepted", !badKeyLib.ok && badKeyLib.reason === "unavailable" && /key/.test(badKeyLib.message ?? ""));

fresh(KEY, { ...steamApi, GetOwnedGames: () => ({ status: 429 }) });
const busy = (await readSection("library")) as { ok: boolean; reason?: string };
const n429 = calls.length;
await readSection("friends");
check("Steam says slow down: rate-limited, and no more calls for a while", !busy.ok && busy.reason === "rate-limited" && calls.length === n429, `${calls.length - n429} calls after`);

// ── Each visitor, so often ──
fresh(KEY);
let allowed = 0;
for (let i = 0; i < 45; i++) if (allow("198.51.100.1", 1_000_000 + i).ok) allowed++;
const blocked = allow("198.51.100.1", 1_000_100);
const other = allow("198.51.100.2", 1_000_100);
const later = allow("198.51.100.1", 1_000_000 + 61_000);
check("40 asks a minute per visitor, then wait (others unaffected)", allowed === 40 && !blocked.ok && blocked.retryAfter > 0 && other.ok && later.ok);
for (let i = 0; i < 40; i++) await answer(req("192.0.2.9"), "profile");
const limited = await answer(req("192.0.2.9"), "profile");
check("…the route answers 429 with Retry-After", limited.status === 429 && Number(limited.headers.get("retry-after")) > 0 && limited.headers.get("cache-control") === "no-store");

delete process.env.STEAM_API_KEY;
console.log(failures ? `${failures} FAILED` : "all passed");
process.exit(failures ? 1 : 0);
