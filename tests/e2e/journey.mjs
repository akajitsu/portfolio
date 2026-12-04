// The visit end to end: the arrival, every panel, phones, and the portfolio's
// own pages. node journey.mjs <baseUrl> <outDir>
import { flying, launch, universe } from "./browser.mjs";

const [base, outDir] = process.argv.slice(2);
const browser = await launch();
let failures = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
  if (!ok) failures++;
};
const IGNORE = /GPU stall|THREE\.Clock|glBlitFramebuffer/;

/** The universe (with a query), or one of the portfolio's own pages (path). */
async function open(query, { viewport = { width: 1100, height: 690 }, reducedMotion = "no-preference", path } = {}) {
  const context = await browser.newContext({ viewport, reducedMotion });
  const page = await context.newPage();
  const logs = [];
  page.on("console", (m) => {
    if ((m.type() === "error" || m.type() === "warning") && !IGNORE.test(m.text())) logs.push(`[${m.type()}] ${m.text().slice(0, 200)}`);
  });
  page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));
  await page.goto(path !== undefined ? `${base}${path}` : universe(base, query), { waitUntil: "load" });
  return { page, logs, context };
}
const state = (page) => page.evaluate(() => {
  const s = window.__astra.store();
  return { phase: s.phase, discovered: s.discovered, target: s.target, panel: s.panel, near: s.nearDestination, speed: window.__astra.ship.speed };
});
const until = (page, fn, arg, timeout = 180000) => page.waitForFunction(fn, arg, { timeout, polling: 100 });

// ── 1. The arrival: darkness, hyperspace, the ship comes to rest — controls live at once ──
{
  const { page, logs, context } = await open("debug&quality=low");
  await page.waitForTimeout(600);
  const loading = await page.evaluate(() => ({
    status: [...document.querySelectorAll('[role="status"]')].some((e) => /Loading the universe/.test(e.textContent)),
    title: /ASTRA|Start exploring/i.test(document.body.innerText),
  }));
  await page.screenshot({ path: `${outDir}/1-loading.png` });
  check("opens on a dark, starry sky (no title screen)", loading.status && !loading.title, JSON.stringify(loading));
  // Watch every frame of the arrival in the page.
  await until(page, () => window.__astra?.store().phase === "intro");
  await page.evaluate(() => {
    window.__seen = { maxSpeed: 0, phases: new Set() };
    const f = () => {
      const a = window.__astra;
      window.__seen.maxSpeed = Math.max(window.__seen.maxSpeed, a.director.hyperspace.speed);
      window.__seen.phases.add(a.store().phase);
      if (a.store().phase !== "exploring") requestAnimationFrame(f);
    };
    f();
  });
  await page.waitForTimeout(3200);
  await page.screenshot({ path: `${outDir}/2-hyperspace.png` });
  await until(page, () => window.__astra.store().phase === "exploring", undefined, 30000);
  const seen = await page.evaluate(() => ({ maxSpeed: window.__seen.maxSpeed, phases: [...window.__seen.phases] }));
  check("a hyperspace arrival plays, then hands over to flying", seen.maxSpeed > 0.9 && !seen.phases.includes("title"), `peak hyperspace speed ${seen.maxSpeed.toFixed(2)}; phases ${seen.phases.join(" → ")} → exploring`);
  const spawn = await page.evaluate(() => [window.__astra.ship.x, window.__astra.ship.z]);
  check("the ship comes to rest at its starting point", Math.abs(spawn[0]) < 0.01 && Math.abs(spawn[1] - 59) < 0.05, `x ${spawn[0].toFixed(2)} z ${spawn[1].toFixed(2)}`);
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(1200);
  await page.keyboard.up("KeyW");
  const moved = await state(page);
  check("control is immediate after the arrival", moved.speed > 3, `speed ${moved.speed.toFixed(1)} after 1.2 s of W`);
  // Fly on into the Welcome Star: its discovery is announced.
  await page.keyboard.down("KeyW");
  await until(page, () => window.__astra.store().discovered.includes("welcome"), undefined, 30000);
  await page.keyboard.up("KeyW");
  await page.waitForTimeout(900);
  const toast = await page.evaluate(() => [...document.querySelectorAll('[role="status"][aria-live="polite"]')].map((e) => e.textContent).join(" "));
  check("discovery card announces the Welcome Star", /1 of 5/i.test(toast) && /Welcome Star/.test(toast), JSON.stringify(toast.slice(0, 90)));
  await page.screenshot({ path: `${outDir}/4-exploring.png` });
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 2. Skip, and Escape: hurry the arrival along ──
for (const how of ["button", "Escape"]) {
  const { page, logs, context } = await open("debug&quality=low");
  await until(page, () => window.__astra?.store().phase === "intro");
  await page.waitForTimeout(800);
  const t0 = Date.now();
  if (how === "button") await page.getByRole("button", { name: /Skip/ }).click({ timeout: 10000 });
  else await page.keyboard.press("Escape");
  await until(page, () => window.__astra.store().phase === "exploring", undefined, 20000);
  const at = await page.evaluate(() => ({ z: window.__astra.ship.z, paused: window.__astra.store().paused }));
  check(`${how === "button" ? "Skip" : "Escape"} lands the ship at its starting point`, Math.abs(at.z - 59) < 0.05 && !at.paused, `${((Date.now() - t0) / 1000).toFixed(1)} s later, z ${at.z.toFixed(2)}, paused ${at.paused}`);
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 3. Reduced motion: a short, still arrival (no rush of stars) ──
{
  const { page, logs, context } = await open("debug&quality=low", { reducedMotion: "reduce" });
  await until(page, () => window.__astra?.store().phase === "intro", undefined, 120000);
  await page.evaluate(() => {
    window.__still = { maxSpeed: 0, z: new Set() };
    const f = () => {
      const a = window.__astra;
      window.__still.maxSpeed = Math.max(window.__still.maxSpeed, a.director.hyperspace.speed, a.director.hyperspace.stars);
      window.__still.z.add(a.ship.z.toFixed(2));
      if (a.store().phase === "intro") requestAnimationFrame(f);
    };
    f();
  });
  const t0 = Date.now();
  await until(page, () => window.__astra.store().phase === "exploring", undefined, 30000);
  const still = await page.evaluate(() => ({ maxSpeed: window.__still.maxSpeed, z: [...window.__still.z] }));
  check("reduced motion: no rush of stars, the ship already at rest", still.maxSpeed === 0 && still.z.length === 1 && still.z[0] === "59.00", `${((Date.now() - t0) / 1000).toFixed(1)} s; peak streaks ${still.maxSpeed}; ship z ${still.z.join(",")}`);
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 4. Projects: discovery, a planet, E, panel, switching, Escape ──
{
  const { page, logs, context } = await open("debug&quality=low&focus=projects");
  await flying(page);
  await page.keyboard.down("KeyW");
  await until(page, () => window.__astra.store().discovered.includes("projects"));
  await page.keyboard.up("KeyW");
  await until(page, () => window.__astra.ship.speed < 0.5);
  await page.waitForTimeout(1200);
  let s = await state(page);
  check("flying in discovers the Planet of Projects", s.discovered.join() === "welcome,projects" && s.near === "projects", `discovered ${s.discovered}, near ${s.near}`);
  const prompt = await page.evaluate(() => [...document.querySelectorAll("button")].map((b) => b.textContent).find((t) => /Explore|View project/.test(t ?? "")) ?? "");
  check("an interaction prompt appears", !!s.target && prompt.length > 0, `target ${JSON.stringify(s.target)}, prompt "${prompt}"`);
  await page.screenshot({ path: `${outDir}/5-prompt.png` });

  await page.keyboard.press("KeyE");
  await until(page, () => !!window.__astra.store().panel);
  await page.waitForTimeout(1800);
  s = await state(page);
  const dialog = await page.evaluate(() => {
    const d = document.querySelector('[role="dialog"]');
    return d ? { label: document.getElementById(d.getAttribute("aria-labelledby"))?.textContent, modal: d.getAttribute("aria-modal"), focusInside: d.contains(document.activeElement) } : null;
  });
  check("E opens the Projects panel", s.panel?.destination === "projects" && dialog?.label === "Projects", `panel ${JSON.stringify(s.panel)}, dialog ${JSON.stringify(dialog)}`);
  check("focus moves into the dialog", !!dialog?.focusInside && dialog.modal === "true", `focus inside: ${dialog?.focusInside}`);
  await page.screenshot({ path: `${outDir}/6-projects-panel.png` });

  // Flight is paused while reading.
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(1500);
  await page.keyboard.up("KeyW");
  s = await state(page);
  check("ship controls pause while a panel is open", Math.abs(s.speed) < 0.5, `speed ${s.speed.toFixed(2)} after holding W`);

  // Tab stays inside.
  let escaped = false;
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("Tab");
    if (!(await page.evaluate(() => document.querySelector('[role="dialog"]')?.contains(document.activeElement)))) escaped = true;
  }
  check("Tab is trapped inside the panel", !escaped, escaped ? "focus escaped" : "14 tabs stayed inside");

  // Switch project.
  await page.getByRole("button", { name: "Memory Shelf" }).click();
  await page.waitForTimeout(600);
  s = await state(page);
  const h3 = await page.evaluate(() => document.querySelector('[role="dialog"] h3')?.textContent);
  check("choosing Memory Shelf shows it (and re-aims the camera)", s.panel?.item === "memory-shelf" && h3 === "Memory Shelf", `item ${s.panel?.item}, heading ${h3}`);
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${outDir}/7-memory-shelf.png` });

  const links = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] a')].map((a) => a.getAttribute("href")));
  check("project links point at the live site", links.includes("https://memory-shelf-mocha.vercel.app"), JSON.stringify(links));

  await page.keyboard.press("Escape");
  await until(page, () => !window.__astra.store().panel, undefined, 10000);
  await page.waitForTimeout(800);
  const gone = await page.evaluate(() => !document.querySelector('[role="dialog"]'));
  check("Escape closes the panel", gone, gone ? "closed" : "still open");
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(1200);
  await page.keyboard.up("KeyW");
  s = await state(page);
  check("flight resumes after closing", Math.abs(s.speed) > 1, `speed ${s.speed.toFixed(2)}`);
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 5. Clicking a landmark (the Welcome Star) opens its panel ──
{
  const { page, logs, context } = await open("debug&quality=low&focus=welcome");
  await flying(page);
  await page.keyboard.down("KeyW");
  await until(page, () => window.__astra.store().nearDestination === "welcome");
  await page.keyboard.up("KeyW");
  await until(page, () => window.__astra.ship.speed < 0.3);
  const [x, y] = await page.evaluate(() => window.__astra.project(0, 0, 46));
  await page.mouse.click(x, y);
  await until(page, () => !!window.__astra.store().panel, undefined, 20000).catch(() => {});
  const s = await state(page);
  check("clicking the Welcome Star opens About", s.panel?.destination === "welcome", `clicked (${x.toFixed(0)}, ${y.toFixed(0)}) → panel ${JSON.stringify(s.panel)}`);
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${outDir}/8-about-panel.png` });
  const about = await page.evaluate(() => document.querySelector('[role="dialog"]')?.innerText ?? "");
  // Every About note is written now (unwritten ones would read "More soon.").
  check("About shows real content: philosophy, learning, no TODOs", about.includes("Hi, I'm Jared.") && about.includes("AI Accelerates Execution; Humans Own the Judgment") && about.includes("Large Language Models (LLMs) and Prompting Techniques") && !about.includes("TODO"), `${about.length} chars`);
  check("About includes Games I love", /Games I love/i.test(about) && about.includes("Hollow Knight"), /Games I love/i.test(about) ? "present" : "missing");
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 6. Experience: a star, then the timeline highlights it ──
{
  const { page, logs, context } = await open("debug&quality=low&focus=experience");
  await flying(page);
  // Press E in-page on the very frame a star is targeted (the ship can glide
  // past it between two checks from outside).
  await page.evaluate(() => {
    const tick = () => {
      const t = window.__astra.store().target;
      if (t?.destination === "experience" && t.item !== undefined) {
        window.__target = { ...t };
        window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyE", key: "e" }));
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.keyboard.down("KeyW");
  await until(page, () => !!window.__astra.store().panel);
  await page.keyboard.up("KeyW");
  const s0 = { target: await page.evaluate(() => window.__target) };
  await page.waitForTimeout(1800);
  const sel = await page.evaluate(() => document.querySelector('[role="dialog"] [aria-current="true"] h3')?.textContent);
  check("an experience star opens its entry, highlighted", sel === s0.target.label, `target "${s0.target.label}", highlighted "${sel}"`);
  await page.screenshot({ path: `${outDir}/9-experience-panel.png` });
  const placeholderLeak = await page.evaluate(() => document.querySelector('[role="dialog"]')?.innerText.includes("src/data"));
  check("no owner instructions leak into the panel", !placeholderLeak, placeholderLeak ? "leaked" : "clean");
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 6b. Skills on a phone: a crystal, then the bottom sheet ──
{
  const { page, logs, context } = await open("debug&quality=low&focus=knowledge", { viewport: { width: 390, height: 844 } });
  await flying(page);
  await page.keyboard.down("KeyW");
  await until(page, () => window.__astra.store().target?.destination === "knowledge" && window.__astra.store().target?.item !== undefined);
  await page.keyboard.up("KeyW");
  const s0 = await state(page);
  await page.keyboard.press("KeyE");
  await until(page, () => !!window.__astra.store().panel);
  await page.waitForTimeout(2000);
  const sel = await page.evaluate(() => document.querySelector('[role="dialog"] [aria-current="true"]')?.textContent);
  const box = await page.evaluate(() => {
    const r = document.querySelector('[role="dialog"]').getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: innerHeight };
  });
  check("a skill crystal opens its category, highlighted", sel === s0.target.label, `target "${s0.target.label}", highlighted "${sel}"`);
  check("on phones the panel is a bottom sheet", box.bottom > box.h - 20 && box.top > box.h * 0.25, JSON.stringify(box));
  await page.screenshot({ path: `${outDir}/11-skills-mobile.png` });
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 6c. Contact: through the gate, then the closing message ──
{
  const { page, logs, context } = await open("debug&quality=low&focus=contact");
  await flying(page);
  await page.keyboard.down("KeyW");
  await until(page, () => window.__astra.store().nearDestination === "contact");
  await page.keyboard.up("KeyW");
  await page.keyboard.press("KeyE");
  await until(page, () => !!window.__astra.store().panel);
  await page.waitForTimeout(1800);
  const c = await page.evaluate(() => {
    const d = document.querySelector('[role="dialog"]');
    return {
      text: d?.innerText.includes("The universe is vast. This is only the beginning."),
      mail: !!d?.querySelector('a[href="mailto:rekillers4@gmail.com"]'),
      github: !!d?.querySelector('a[href="https://github.com/akajitsu"]'),
      linkedinIsNotALink: !d?.querySelector('a[href=""]'),
    };
  });
  check("Contact: closing message, email, socials (no empty links)", c.text && c.mail && c.github && c.linkedinIsNotALink, JSON.stringify(c));
  await page.screenshot({ path: `${outDir}/12-contact.png` });
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 6d. The arrival on a phone, and on desktop at full quality ──
for (const [name, viewport, q] of [["13-arrival-mobile", { width: 390, height: 844 }, "medium"], ["14-arrival-desktop", { width: 1280, height: 800 }, "high"]]) {
  const { page, logs, context } = await open(`debug&quality=${q}`, { viewport });
  await until(page, () => window.__astra?.store().phase === "exploring", undefined, 120000);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${outDir}/${name}.png` });
  check(`${name}: no console errors`, logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 7. The portfolio's own pages: everything without the 3D, and a way in ──
{
  const { page, logs, context } = await open("", { viewport: { width: 1100, height: 900 }, path: "/" });
  await page.waitForTimeout(800);
  const info = await page.evaluate(() => ({
    h1: document.querySelector("h1")?.textContent?.replace(/\s+/g, " ").trim(),
    sections: ["work", "certificates", "about", "resume", "stack", "contact"].filter((id) => !document.getElementById(id)),
    projects: ["BeanZz", "Memory Shelf"].filter((p) => !document.body.innerText.includes(p)),
    mail: !!document.querySelector('a[href^="mailto:"]'),
    resume: !!document.querySelector('a[href="/resume.pdf"]'),
    // One way in, the hero's "Explore 3D Portfolio" beside the portrait; none in the header.
    explore: !document.querySelector('header a[href^="/explore"]') && document.querySelectorAll('a[href="/explore"]').length === 1 && document.querySelector('main a[href="/explore"]')?.textContent.trim() === "Explore 3D Portfolio",
    imgsBroken: [...document.images].filter((i) => i.complete && i.naturalWidth === 0).length,
  }));
  check("the portfolio has every section", info.sections.length === 0 && /Jared/.test(info.h1 ?? ""), info.sections.length ? `missing: ${info.sections.join(", ")}` : `h1 "${info.h1}"`);
  check("the portfolio lists both projects", info.projects.length === 0, info.projects.length ? `missing: ${info.projects}` : "BeanZz, Memory Shelf");
  check("email + resume links, one way into the universe (the hero's), no broken images", info.mail && info.resume && info.explore && info.imgsBroken === 0, JSON.stringify(info));
  await page.screenshot({ path: `${outDir}/10-portfolio.png`, fullPage: false });
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

await browser.close();
console.log(failures ? `\n${failures} FAILED` : "\nall passed");
process.exit(failures ? 1 : 0);
