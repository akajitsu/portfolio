// Getting around the universe: the map (open a section, travel, fast travel,
// set a course), the autopilot and taking it back, phones, reduced motion.
// There's deliberately no navbar inside the universe: the map is the way to
// every destination. node navigation.mjs <baseUrl> <outDir>
import { flying, launch, universe } from "./browser.mjs";

const [base, outDir] = process.argv.slice(2);
const browser = await launch();
let failures = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
  if (!ok) failures++;
};
const IGNORE = /GPU stall|THREE\.Clock|glBlitFramebuffer/;

async function open(query, { viewport = { width: 1280, height: 760 }, reducedMotion = "no-preference", mobile = false } = {}) {
  const context = await browser.newContext({ viewport, reducedMotion, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  const logs = [];
  page.on("console", (m) => {
    if ((m.type() === "error" || m.type() === "warning") && !IGNORE.test(m.text())) logs.push(`[${m.type()}] ${m.text().slice(0, 200)}`);
  });
  page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));
  await page.goto(universe(base, query), { waitUntil: "load" });
  await flying(page, 180000);
  await page.waitForTimeout(1200);
  return { page, logs, context };
}
const st = (page) =>
  page.evaluate(() => {
    const s = window.__astra.store();
    const sh = window.__astra.ship;
    return { phase: s.phase, discovered: s.discovered, visited: s.visited, panel: s.panel, travel: s.travel, course: s.course, mapOpen: s.mapOpen, near: s.nearDestination, x: sh.x, z: sh.z, speed: sh.speed, alt: window.__astra.override.altitude, override: window.__astra.override.active };
  });
const until = (page, fn, arg, timeout = 240000) => page.waitForFunction(fn, arg, { timeout, polling: 100 });
const openMap = async (page) => {
  await page.keyboard.press("KeyM");
  await until(page, () => window.__astra.store().mapOpen);
  await page.waitForTimeout(900);
};
const pick = (page, system) => page.getByRole("dialog").getByRole("button", { name: new RegExp(system) }).first().click();
/** Records, in-page, the jump's flash and the travel status while a trip lasts. */
const watchTrip = (page) =>
  page.evaluate(() => {
    window.__trip = { peak: 0, status: "" };
    const tick = () => {
      window.__trip.peak = Math.max(window.__trip.peak, window.__astra.director.warp);
      const txt = [...document.querySelectorAll('[role="status"]')].map((e) => e.textContent).join(" | ");
      if (/Autopilot|Fast travel/.test(txt)) window.__trip.status = txt;
      if (window.__astra.store().travel || !window.__trip.started) {
        if (window.__astra.store().travel) window.__trip.started = true;
        requestAnimationFrame(tick);
      }
    };
    tick();
  });

// ── 1. No navbar in the universe: the map is the way around ──
{
  const { page, logs, context } = await open("debug&quality=low&focus=welcome");
  const chrome = await page.evaluate(() => ({ nav: !!document.querySelector('nav[aria-label="Destinations"]'), menu: [...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Menu") }));
  check("no navigation bar or menu over the universe", !chrome.nav && !chrome.menu, JSON.stringify(chrome));

  // ── 2. The map: open with M (five systems), focus inside ──
  await openMap(page);
  const dlg = await page.evaluate(() => {
    const d = document.querySelector('[role="dialog"]');
    return { label: d && document.getElementById(d.getAttribute("aria-labelledby"))?.textContent, focusInside: !!d?.contains(document.activeElement), markers: d ? d.querySelectorAll("button[aria-pressed]").length : 0 };
  });
  check("M opens the universe map (five systems)", dlg.label === "Universe map" && dlg.markers === 5, JSON.stringify(dlg));
  check("focus moves into the map", dlg.focusInside, `focus inside: ${dlg.focusInside}`);
  await page.screenshot({ path: `${outDir}/1-map.png`, timeout: 120000 });

  // Not yet in reach (the ship starts a little way off): the map offers the trip, not the section.
  await pick(page, "Origin System");
  const offered = await page.getByRole("dialog").getByRole("button").allTextContents();
  check("out of reach: the map offers to travel there", offered.some((t) => /Travel here/.test(t)) && !offered.some((t) => /Open About me/.test(t)), offered.map((t) => t.trim()).filter(Boolean).slice(-4).join(" | "));
  await page.keyboard.press("Escape");
  await until(page, () => !window.__astra.store().mapOpen, undefined, 10000);
  // Within reach: the map offers to open it.
  await page.keyboard.down("KeyW");
  await until(page, () => window.__astra.store().nearDestination === "welcome", undefined, 60000);
  await page.keyboard.up("KeyW");
  await openMap(page);
  await pick(page, "Origin System");
  await page.getByRole("dialog").getByRole("button", { name: "Open About me" }).click();
  await until(page, () => window.__astra.store().panel?.destination === "welcome", undefined, 20000);
  check("from the map: open the section you're at", true, "About me opened");
  await page.keyboard.press("Escape");
  await until(page, () => !window.__astra.store().panel, undefined, 10000);
  await page.waitForTimeout(1200);

  // ── 3. Travel here: an autopilot flight to another system ──
  await openMap(page);
  await pick(page, "Project Nebula");
  const card = await page.evaluate(() => document.querySelector('[role="dialog"] aside')?.innerText ?? "");
  check("choosing a destination shows its card", /Planet of Projects/.test(card) && /Not yet discovered/i.test(card) && /units away/i.test(card), JSON.stringify(card.slice(0, 140)));
  check("fast travel isn't offered to an unvisited system", !(await page.getByRole("dialog").getByRole("button", { name: "Fast travel" }).count()), "only Travel here / Set course");
  await watchTrip(page);
  await page.getByRole("dialog").getByRole("button", { name: "Travel here" }).click();
  await until(page, () => !!window.__astra.store().travel);
  let s = await st(page);
  check("Travel here sets off on autopilot", s.travel?.destination === "projects" && !s.travel.jump && !s.mapOpen, `travel ${JSON.stringify(s.travel)}`);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${outDir}/2-autopilot.png`, timeout: 120000 });
  await until(page, () => !window.__astra.store().travel);
  await page.waitForTimeout(1500);
  s = await st(page);
  const trip = await page.evaluate(() => window.__trip);
  check("the trip shows where it's bound", /Autopilot/.test(trip.status) && /Planet of Projects/.test(trip.status), JSON.stringify(trip.status.slice(0, 120)));
  check("arrives at the Planet of Projects, discovered on arrival", s.near === "projects" && s.discovered.includes("projects"), `near ${s.near}, discovered ${s.discovered}`);
  check("lands level, back under manual flight", !s.override && Math.abs(s.alt) < 0.05, `override ${s.override}, altitude ${s.alt.toFixed(3)}`);

  // ── 4. Fast travel back to a visited system: the jump ──
  await openMap(page);
  await pick(page, "Origin System");
  await watchTrip(page);
  await page.getByRole("dialog").getByRole("button", { name: "Fast travel" }).click();
  await until(page, () => window.__trip.started);
  await until(page, () => !window.__astra.store().travel);
  await page.waitForTimeout(1500);
  s = await st(page);
  const jump = await page.evaluate(() => window.__trip);
  check("fast travel jumps (the view stretches into it)", jump.peak > 0.3 && /Fast travel/.test(jump.status), `peak warp ${jump.peak.toFixed(2)}; status ${JSON.stringify(jump.status.slice(0, 80))}`);
  check("and arrives back in the Origin system", s.near === "welcome" || Math.hypot(s.x, s.z - 46) < 25, `(${s.x.toFixed(1)}, ${s.z.toFixed(1)}), near ${s.near}`);
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 5. Set a course: a waypoint, then travel there; Escape closes the map ──
{
  const { page, logs, context } = await open("debug&quality=low&focus=welcome");
  await openMap(page);
  await pick(page, "Knowledge System");
  await page.getByRole("dialog").getByRole("button", { name: "Set course" }).click();
  await until(page, () => !window.__astra.store().mapOpen);
  await page.waitForTimeout(1200);
  let s = await st(page);
  const wp = await page.evaluate(() => {
    const el = document.querySelector(".astra-waypoint");
    return el ? { visible: el.style.visibility, state: el.dataset.state, text: el.textContent } : null;
  });
  // On screen the waypoint shows the distance; off screen, the name and distance.
  const wpOk = wp?.visible === "visible" && (wp.state === "on" ? /^\d+ units$/i.test(wp.text) : /Nebula of Knowledge · \d+/i.test(wp.text));
  check("Set course marks a waypoint (only when asked for)", s.course === "knowledge" && wpOk, `course ${s.course}, waypoint ${JSON.stringify(wp)}`);
  await page.screenshot({ path: `${outDir}/3-waypoint.png`, timeout: 120000 });

  await openMap(page);
  await page.getByRole("dialog").getByRole("button", { name: "Travel here" }).click();
  await until(page, () => !!window.__astra.store().travel);
  await until(page, () => !window.__astra.store().travel);
  await page.waitForTimeout(1500);
  s = await st(page);
  check("Travel here flies there (no panel), course done", s.near === "knowledge" && s.panel === null && s.course === null && s.discovered.includes("knowledge"), `near ${s.near}, panel ${s.panel}, course ${s.course}`);

  await openMap(page);
  await page.keyboard.press("Escape");
  await until(page, () => !window.__astra.store().mapOpen, undefined, 10000);
  check("Escape closes the map", true, "closed");

  // ── 6. Taking the controls back mid-trip ──
  await page.evaluate(() => window.__astra.store().goTo("experience"));
  await until(page, () => window.__astra.override.altitude > 1.5);
  await page.keyboard.down("KeyW");
  await until(page, () => !window.__astra.store().travel, undefined, 20000);
  await page.waitForTimeout(1500);
  s = await st(page);
  check("a flight key stops the autopilot", s.travel === null && !s.override, `travel ${JSON.stringify(s.travel)}, override ${s.override}`);
  check("and the ship flies on under your control", s.speed > 3, `speed ${s.speed.toFixed(1)} holding W`);
  await page.keyboard.up("KeyW");
  await until(page, () => Math.abs(window.__astra.override.altitude) < 0.05, undefined, 60000);
  check("it settles back down to flight altitude", true, "altitude ~0");
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 7. Phones: the map button, travel, then open the section ──
{
  const { page, logs, context } = await open("debug&quality=low&focus=welcome", { viewport: { width: 390, height: 844 }, mobile: true });
  await page.getByRole("button", { name: /^Map/ }).tap();
  await until(page, () => window.__astra.store().mapOpen);
  await page.waitForTimeout(1300);
  await page.screenshot({ path: `${outDir}/4-mobile-map.png`, timeout: 120000 });
  await pick(page, "Knowledge System");
  await page.getByRole("dialog").getByRole("button", { name: "Travel here" }).tap();
  await until(page, () => !!window.__astra.store().travel);
  await until(page, () => !window.__astra.store().travel);
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: /^Map/ }).tap();
  await until(page, () => window.__astra.store().mapOpen);
  await page.waitForTimeout(900);
  await pick(page, "Knowledge System");
  await page.getByRole("dialog").getByRole("button", { name: "Open Skills" }).tap();
  await until(page, () => window.__astra.store().panel?.destination === "knowledge", undefined, 20000);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${outDir}/5-mobile-skills.png`, timeout: 120000 });
  check("phone: the map takes you to Skills and opens it", true, "Skills open");
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 8. Reduced motion: no flight, an instant arrival ──
{
  const { page, logs, context } = await open("debug&quality=low&focus=welcome", { reducedMotion: "reduce" });
  await openMap(page);
  await pick(page, "Constellation Frontier");
  await page.getByRole("dialog").getByRole("button", { name: "Travel here" }).click();
  await until(page, () => !window.__astra.store().travel, undefined, 20000);
  await page.waitForTimeout(600);
  const s = await st(page);
  check("reduced motion: arrives at once", s.near === "experience" || Math.hypot(s.x - 120, s.z + 320) < 20, `(${s.x.toFixed(1)}, ${s.z.toFixed(1)}), near ${s.near}`);
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

await browser.close();
console.log(failures ? `\n${failures} FAILED` : "\nall passed");
process.exit(failures ? 1 : 0);
