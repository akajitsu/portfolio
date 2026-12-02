// The expanded universe: node universe.mjs <baseUrl> <outDir>
// Star systems (regions), cruising through open space, the two-level map
// with fast travel, optional discoveries, worlds you can orbit, the
// illustrated ship, and the Montserrat typography.
import { flying, launch, universe } from "./browser.mjs";

const [base, outDir] = process.argv.slice(2);
const browser = await launch();
let failures = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
  if (!ok) failures++;
};
const IGNORE = /GPU stall|THREE\.Clock|glBlitFramebuffer/;

async function open(query, { viewport = { width: 960, height: 600 } } = {}) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const logs = [];
  const fontRequests = [];
  page.on("console", (m) => {
    if ((m.type() === "error" || m.type() === "warning") && !IGNORE.test(m.text())) logs.push(`[${m.type()}] ${m.text().slice(0, 200)}`);
  });
  page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));
  page.on("request", (r) => {
    if (r.resourceType() === "font") fontRequests.push(r.url());
  });
  await page.goto(universe(base, query), { waitUntil: "load" });
  await flying(page, 180000);
  // Software rendering struggles with large backdrop blurs; they're decoration only.
  if (process.env.ASTRA_SOFTWARE) await page.addStyleTag({ content: "*, *::before, *::after { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }" });
  await page.waitForTimeout(1500);
  return { page, logs, context, fontRequests };
}
const st = (page) =>
  page.evaluate(() => {
    const s = window.__astra.store();
    const sh = window.__astra.ship;
    return { phase: s.phase, region: s.region, visited: s.visited, found: s.found, orbit: s.orbit, nearWorld: s.nearWorld, panel: s.panel, travel: s.travel, near: s.nearDestination, x: sh.x, z: sh.z, speed: sh.speed };
  });
const until = (page, fn, arg, timeout = 240000) => page.waitForFunction(fn, arg, { timeout, polling: 100 });
const place = (page, x, z, heading = 0) =>
  page.evaluate(
    ([x, z, h]) => {
      const a = window.__astra;
      a.ship.x = x;
      a.ship.z = z;
      a.ship.heading = h;
      a.ship.vx = a.ship.vz = a.ship.speed = 0;
      a.director.snapFollow = true;
    },
    [x, z, heading],
  );
const layout = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__astra.layout)));

// ── 1. Systems, cruising, the arrival banner, distant labels ──
{
  // Laptop-sized: the status bar shows the location from 1280 px wide.
  const { page, logs, context, fontRequests } = await open("?debug&quality=low&focus=welcome", { viewport: { width: 1280, height: 720 } });
  const L = await layout(page);
  check("five star systems", L.regions.length === 5 && L.regions.map((r) => r.name).join() === "Origin System,Project Nebula,Constellation Frontier,Knowledge System,Outer Reach", L.regions.map((r) => r.name).join(", "));
  let s = await st(page);
  check("the journey starts in the Origin System", s.region === "origin" && s.visited.includes("origin"), `region ${s.region}, visited ${s.visited}`);
  // A calm interface: no objective or distance read-outs (the destinations' names say where things are).
  const hud = await page.evaluate(() => document.body.innerText);
  check("no objective or distance read-outs over the universe", !/Next ·|Open space|\d+ units/i.test(hud), "none");

  // Far labels name the other systems: just the name, no distance.
  const far = await page.evaluate(() => [...document.querySelectorAll('.astra-label[data-far="true"] [data-system]')].map((e) => e.textContent));
  check("distant systems are labelled by name only", far.includes("Project Nebula") && far.every((t) => !/\d/.test(t)), JSON.stringify(far));

  // Open space: cruise much faster than near landmarks.
  const nebula = L.regions.find((r) => r.id === "nebula");
  const origin = L.regions.find((r) => r.id === "origin");
  const mx = (origin.center[0] + nebula.center[0]) / 2;
  const mz = (origin.center[1] + nebula.center[1]) / 2;
  const heading = Math.atan2(-(nebula.center[0] - mx), -(nebula.center[1] - mz));
  await place(page, mx, mz, heading);
  await until(page, () => window.__astra.store().region === null, undefined, 30000);
  check("between systems: open space", (await st(page)).region === null, "region: none");
  await page.keyboard.down("KeyW");
  await until(page, () => window.__astra.ship.speed > 24);
  s = await st(page);
  check("cruising in open space is much faster than near landmarks (12)", s.speed > 24, `speed ${s.speed.toFixed(1)}`);
  await page.screenshot({ path: `${outDir}/1-open-space.png`, timeout: 120000 });
  // Fly on into the Project Nebula: the banner announces it.
  await until(page, () => window.__astra.store().region === "nebula");
  await page.keyboard.up("KeyW");
  await page.waitForTimeout(600);
  const banner = await page.evaluate(() => [...document.querySelectorAll('[role="status"]')].map((e) => e.textContent).join(" | "));
  check("entering a system announces it", /Region 02/.test(banner) && /Project Nebula/.test(banner), JSON.stringify(banner.slice(0, 160)));
  await page.screenshot({ path: `${outDir}/2-banner.png`, timeout: 120000 });
  await until(page, () => window.__astra.ship.speed < 14);
  s = await st(page);
  check("and the ship eases back to landmark speed inside it", s.speed < 14 && s.visited.includes("nebula"), `speed ${s.speed.toFixed(1)}, visited ${s.visited}`);

  // Typography: Montserrat everywhere, and only Montserrat is downloaded.
  const fonts = await page.evaluate(() => ({
    body: getComputedStyle(document.body).fontFamily,
    loaded: [...document.fonts].filter((f) => f.status === "loaded").map((f) => `${f.family}/${f.weight}/${f.style}`),
  }));
  check("Montserrat is the site font", /Montserrat/i.test(fonts.body), fonts.body.slice(0, 80));
  check("no italics or other families loaded", fonts.loaded.every((f) => /Montserrat/i.test(f) && /normal/.test(f)), JSON.stringify(fonts.loaded));
  check("font files come from this site (no Google request)", fontRequests.length > 0 && fontRequests.every((u) => u.startsWith(base)), `${fontRequests.length} font file(s)`);
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 2. The map: galaxy and system views, fast travel to visited systems ──
{
  const { page, logs, context } = await open("?debug&quality=low&focus=welcome");
  await page.keyboard.press("KeyM");
  await until(page, () => window.__astra.store().mapOpen);
  await page.waitForTimeout(1300);
  await page.getByRole("button", { name: /Constellation Frontier/ }).click();
  let aside = await page.evaluate(() => document.querySelector('[role="dialog"] aside').innerText);
  check("an unvisited system offers no fast travel", !/Fast travel/.test(aside) && /Travel here/.test(aside) && /Home of The Constellation of Experience/i.test(aside), JSON.stringify(aside.slice(0, 160)));
  await page.getByRole("button", { name: "View system" }).click();
  await page.waitForTimeout(900);
  aside = await page.evaluate(() => document.querySelector('[role="dialog"] aside').innerText);
  const svg = await page.evaluate(() => document.querySelector('[role="dialog"] svg[viewBox^="-360"]').textContent);
  check("View system zooms into it (its world is charted there)", /System chart/i.test(aside) && /CONSTELLATION WORLD/.test(svg), JSON.stringify(svg.slice(0, 120)));
  await page.screenshot({ path: `${outDir}/3-system-view.png`, timeout: 120000 });
  await page.getByRole("button", { name: "All systems" }).click();
  await page.waitForTimeout(700);
  // Autopilot there (a real flight), then fast travel back home.
  await page.getByRole("button", { name: "Travel here" }).click();
  await until(page, () => !!window.__astra.store().travel);
  let s = await st(page);
  check("Travel here flies on autopilot (not a jump)", s.travel?.destination === "experience" && !s.travel.jump, JSON.stringify(s.travel));
  await until(page, () => !window.__astra.store().travel);
  await page.waitForTimeout(1200);
  s = await st(page);
  check("arrives in the Constellation Frontier, now visited", s.region === "frontier" && s.visited.includes("frontier") && s.near === "experience", `region ${s.region}, near ${s.near}`);
  await page.keyboard.press("KeyM");
  await until(page, () => window.__astra.store().mapOpen);
  await page.waitForTimeout(1200);
  await page.getByRole("button", { name: /Origin System/ }).click();
  await page.getByRole("button", { name: "Fast travel" }).click();
  await until(page, () => window.__astra.store().travel?.jump === true, undefined, 20000);
  await until(page, () => !window.__astra.store().travel);
  await page.waitForTimeout(800);
  s = await st(page);
  check("Fast travel jumps straight back to a visited system", s.region === "origin" && s.near === "welcome", `region ${s.region}, near ${s.near}`);
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 3. Optional discoveries ──
{
  const { page, logs, context } = await open("?debug&quality=low&focus=welcome");
  const L = await layout(page);
  const star = L.discoveries.find((d) => d.kind === "star" && d.region === "origin");
  await place(page, star.position[0], star.position[2] + 12);
  await page.keyboard.down("KeyW");
  await until(page, (id) => window.__astra.store().found.includes(id), star.id, 120000);
  await page.keyboard.up("KeyW");
  await page.waitForTimeout(500);
  const toast = await page.evaluate(() => [...document.querySelectorAll('[role="status"]')].map((e) => e.textContent).join(" | "));
  check("flying through a hidden star finds it", /Hidden star found · 1 of 15/.test(toast), JSON.stringify(toast.slice(0, 160)));
  await page.screenshot({ path: `${outDir}/4-found-star.png`, timeout: 120000 });
  check("rare objects and secret landmarks exist (3 + 2)", L.discoveries.filter((d) => d.kind === "rare").length === 3 && L.discoveries.filter((d) => d.kind === "landmark").length === 2, "3 rare, 2 landmarks");
  // Discoveries never gate content: the map reaches every section regardless.
  const viaMap = async (button) => {
    await page.keyboard.press("KeyM");
    await until(page, () => window.__astra.store().mapOpen);
    await page.waitForTimeout(900);
    await page.getByRole("dialog").getByRole("button", { name: /Outer Reach/ }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: button }).click();
  };
  await viaMap("Travel here");
  await until(page, () => !!window.__astra.store().travel);
  await until(page, () => !window.__astra.store().travel);
  await viaMap("Open Contact");
  await until(page, () => window.__astra.store().panel?.destination === "contact");
  check("portfolio content never needs a discovery", true, "Contact reached from the map with 1 of 20 found");
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 4. Worlds: approach, orbit, landmarks, back to the portfolio ──
{
  const { page, logs, context } = await open("?debug&quality=low&focus=welcome");
  const L = await layout(page);
  check("four explorable worlds", L.worlds.map((w) => w.name).join() === "Creative World,Project World,Constellation World,Knowledge World", L.worlds.map((w) => w.name).join(", "));
  const w = L.worlds.find((q) => q.id === "creative");
  const r = L.regions.find((q) => q.id === w.region);
  await place(page, r.center[0] + w.offset[0], r.center[1] + w.offset[2] + w.radius * 2.2);
  await until(page, () => window.__astra.store().nearWorld === "creative", undefined, 60000);
  const prompt = page.getByRole("button", { name: /Orbit\s*Creative World/ });
  check("near a world, the prompt offers its orbit", (await prompt.count()) === 1, "Orbit · Creative World");
  await page.keyboard.press("KeyE");
  await until(page, () => window.__astra.store().orbit === "creative");
  await page.waitForTimeout(2600);
  const dlg = page.getByRole("dialog", { name: "Creative World" });
  check("E enters orbit, with the world's landmarks", (await dlg.count()) === 1 && (await dlg.getByRole("button", { pressed: false }).count()) >= 3, "orbit panel open");
  await page.screenshot({ path: `${outDir}/5-orbit.png`, timeout: 120000 });
  const before = await page.evaluate(() => window.__astra.camera().clone());
  await page.keyboard.down("ArrowRight");
  await page.waitForTimeout(1500);
  await page.keyboard.up("ArrowRight");
  const after = await page.evaluate(() => window.__astra.camera().clone());
  check("arrow keys circle the world", Math.hypot(after.x - before.x, after.z - before.z) > 1, `camera moved ${Math.hypot(after.x - before.x, after.z - before.z).toFixed(1)}`);
  await dlg.getByRole("button", { name: /Marketplace Rings/ }).click();
  await page.waitForTimeout(400);
  let s = await st(page);
  check("choosing a landmark charts it", s.found.includes("site-creative-marketplace-rings"), JSON.stringify(s.found));
  const card = await dlg.innerText();
  check("its card is real portfolio content", /laptop-selling business/.test(card) && /Open About me/.test(card), JSON.stringify(card.slice(-200)));
  await page.waitForTimeout(2200);
  await page.screenshot({ path: `${outDir}/6-landmark.png`, timeout: 120000 });
  await dlg.getByRole("button", { name: "Open About me" }).click();
  await until(page, () => window.__astra.store().panel?.destination === "welcome");
  s = await st(page);
  check("and leads on to it (leaving orbit)", s.panel?.destination === "welcome" && s.orbit === null, `panel ${JSON.stringify(s.panel)}, orbit ${s.orbit}`);
  await page.keyboard.press("Escape");
  await until(page, () => !window.__astra.store().panel);
  await page.keyboard.press("KeyE");
  await until(page, () => window.__astra.store().orbit === "creative");
  await page.keyboard.press("Escape");
  await until(page, () => window.__astra.store().orbit === null, undefined, 10000);
  check("Escape leaves orbit", true, "left");
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 5. The ship: engines respond to the throttle ──
{
  const { page, logs, context } = await open("?debug&quality=low&focus=welcome");
  const engine = () =>
    page.evaluate(() => {
      let v = null;
      window.__astra.scene().traverse((o) => {
        const u = o.material?.uniforms;
        if (u?.uEngine && u?.uEngineZ) v = u.uEngine.value;
      });
      return v;
    });
  const idle = await engine();
  await page.keyboard.down("KeyD");
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(2500);
  const thrust = await engine();
  await page.keyboard.down("Space");
  await until(page, () => window.__astra.ship.boosting);
  await page.waitForTimeout(500);
  const boost = await engine();
  await page.keyboard.up("Space");
  await page.keyboard.up("KeyW");
  await page.keyboard.up("KeyD");
  check("the cel-shaded ship is in the scene", idle !== null, `engine light ${idle?.toFixed(2)}`);
  check("engine glow follows the throttle and flares on boost", idle < thrust && thrust < boost, `idle ${idle?.toFixed(2)} → thrust ${thrust?.toFixed(2)} → boost ${boost?.toFixed(2)}`);
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

await browser.close();
console.log(failures ? `\n${failures} FAILED` : "\nall passed");
process.exit(failures ? 1 : 0);
