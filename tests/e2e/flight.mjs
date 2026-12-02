// Scripted flight test: node flight.mjs <baseUrl> <outDir>
// Holds real keys in a headless browser and checks the live ship state
// exposed on window.__astra (only present with ?debug).
import { flying, launch, universe } from "./browser.mjs";

const [base, outDir] = process.argv.slice(2);
const browser = await launch();
let failures = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
  if (!ok) failures++;
};

async function open(query) {
  const page = await browser.newPage({ viewport: { width: 720, height: 450 } });
  const logs = [];
  page.on("console", (m) => {
    if ((m.type() === "error" || m.type() === "warning") && !/GPU stall|THREE.Clock|glBlitFramebuffer/.test(m.text())) logs.push(`[${m.type()}] ${m.text()}`);
  });
  page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));
  await page.goto(universe(base, `debug&quality=low${query}`), { waitUntil: "load" });
  await flying(page);
  await page.waitForTimeout(1500);
  return { page, logs };
}
const ship = (page) => page.evaluate(() => ({ ...window.__astra.ship, near: window.__astra.store().nearDestination }));
const until = (page, fn, arg, timeout = 180000) => page.waitForFunction(fn, arg, { timeout, polling: 100 });

// ── 1. Spawn, accelerate, turn, boost ──
{
  const { page, logs } = await open("&focus=welcome"); // straight in, skipping the hyperspace arrival
  const s0 = await ship(page);
  await page.screenshot({ path: `${outDir}/1-spawn.png` });
  check("spawns south of the Welcome Star, facing north", Math.abs(s0.x) < 1e-6 && s0.z > 46 && s0.heading === 0 && s0.speed === 0, `x ${s0.x.toFixed(2)} z ${s0.z.toFixed(2)} heading ${s0.heading}`);

  // Turn east first so we have open space, then fly.
  await page.keyboard.down("KeyD");
  await until(page, () => window.__astra.ship.heading < -1.2);
  await page.keyboard.up("KeyD");
  const s1 = await ship(page);
  check("D turns right in place", s1.heading < -1.2 && Math.hypot(s1.x - s0.x, s1.z - s0.z) < 0.5, `heading ${((s1.heading * 180) / Math.PI).toFixed(0)}°, drift ${Math.hypot(s1.x - s0.x, s1.z - s0.z).toFixed(2)}`);

  await page.keyboard.down("KeyW");
  await until(page, () => window.__astra.ship.speed > 11.5);
  const s2 = await ship(page);
  check("W accelerates to cruise", s2.speed > 11.5 && s2.speed <= 12 + 1e-6, `speed ${s2.speed.toFixed(2)}`);
  const mx = s2.x - s1.x, mz = s2.z - s1.z, ml = Math.hypot(mx, mz);
  const align = (mx * -Math.sin(s2.heading) + mz * -Math.cos(s2.heading)) / ml;
  check("flies where the nose points", ml > 3 && align > 0.97, `moved ${ml.toFixed(1)} units, alignment with nose ${align.toFixed(3)}`);

  await page.keyboard.down("KeyA");
  await until(page, () => Math.abs(window.__astra.ship.yawRate) > 1.2);
  await page.screenshot({ path: `${outDir}/2-banking.png` });
  await page.keyboard.up("KeyA");

  await page.keyboard.down("Space");
  await until(page, () => window.__astra.ship.speed > 20);
  const s3 = await ship(page);
  await page.screenshot({ path: `${outDir}/3-boost.png` });
  check("Space boosts", s3.boosting && s3.speed > 20, `boosting ${s3.boosting}, speed ${s3.speed.toFixed(1)}`);
  // Unlimited: still boosting after several seconds held (there's no fuel to run out).
  await page.waitForTimeout(5000);
  const held = await ship(page);
  check("boost holds while the key is held (no fuel)", held.boosting && held.speed > 20, `after 5 s more: boosting ${held.boosting}, speed ${held.speed.toFixed(1)}`);
  await page.keyboard.up("Space");
  await page.keyboard.up("KeyW");
  await until(page, () => window.__astra.ship.speed < 1);
  const s4 = await ship(page);
  check("glides to a stop on release", s4.speed < 1 && !s4.boosting, `speed ${s4.speed.toFixed(2)}`);
  // The world's edge, from the live layout (WORLD_CENTER 0, −330; hard edge radius 498).
  check("stayed inside the world", Math.hypot(s4.x - 0, s4.z + 330) <= 498 + 1e-6, `radius ${Math.hypot(s4.x, s4.z + 330).toFixed(1)}`);
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await page.close();
}

// ── 2. Head-on into the Welcome Star: collides, never enters ──
{
  const { page, logs } = await open("&focus=welcome");
  await page.keyboard.down("KeyW");
  let minDist = Infinity;
  for (let i = 0; i < 120; i++) {
    const s = await ship(page);
    minDist = Math.min(minDist, Math.hypot(s.x - 0, s.z - 46));
    if (s.z < 53.5 && Math.hypot(s.vx, s.vz) < 0.6) break;
    await page.waitForTimeout(250);
  }
  await page.screenshot({ path: `${outDir}/4-welcome-contact.png` });
  const s = await ship(page);
  check("stops at the Welcome Star's surface", minDist >= 5.4 + 1.1 - 1e-3, `closest ${minDist.toFixed(3)} (limit 6.5)`);
  check("proximity: Welcome Star is near", s.near === "welcome", `near = ${s.near}`);
  // Within reach, its floating name gives way to the interaction prompt.
  await page.waitForTimeout(900);
  const handover = await page.evaluate(() => ({
    label: [...document.querySelectorAll(".astra-label")].find((e) => e.textContent.includes("Welcome Star"))?.style.opacity,
    prompt: [...document.querySelectorAll("button[data-label-avoid]")].some((b) => /Welcome Star/.test(b.textContent)),
  }));
  check("its name gives way to the interaction prompt", handover.label === "0" && handover.prompt, `label opacity ${handover.label}, prompt shown ${handover.prompt}`);
  await page.keyboard.up("KeyW");
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await page.close();
}

// ── 3. Fly through the Final Destination gate ──
{
  const { page, logs } = await open("&focus=contact");
  const s0 = await ship(page);
  check("starts outside the gate's reach", s0.near === null, `near = ${s0.near}`);
  // Record the exact frame the ship crosses the gate plane, in-page:
  // polling from outside is too coarse when software rendering is this slow.
  const gate = await page.evaluate(() => window.__astra.layout.destinations.find((d) => d.id === "contact").position);
  await page.evaluate((gz) => {
    const tick = () => {
      const s = window.__astra.ship;
      if (s.z < gz && !window.__crossed) window.__crossed = { x: s.x, z: s.z, speed: s.speed };
      if (!window.__crossed) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, gate[2]);
  await page.keyboard.down("KeyW");
  await until(page, () => window.__astra.store().nearDestination === "contact");
  await page.screenshot({ path: `${outDir}/5-gate.png` });
  await until(page, () => !!window.__crossed);
  await page.keyboard.up("KeyW");
  const c = await page.evaluate(() => window.__crossed);
  check("flies straight through the gate", Math.abs(c.x - gate[0]) < 0.05 && c.speed > 10, `crossed at x ${c.x.toFixed(3)} (gate centre ${gate[0]}), speed ${c.speed.toFixed(1)}`);
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await page.close();
}

await browser.close();
console.log(failures ? `\n${failures} FAILED` : "\nall passed");
process.exit(failures ? 1 : 0);
