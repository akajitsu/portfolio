// Shared by the browser suites.
import { chromium } from "playwright";

/**
 * Launches Chromium on the computer's own graphics card by default: quick,
 * light on the processor, and what visitors actually see. ASTRA_SOFTWARE=1
 * draws in software instead (SwiftShader): the same result on any machine,
 * but slow, and it keeps the processor busy.
 */
export function launch(extraArgs = []) {
  const gpu = [...(process.platform === "win32" ? ["--use-angle=d3d11"] : []), "--enable-gpu", "--ignore-gpu-blocklist"];
  const software = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
  return chromium.launch({ headless: true, args: [...(process.env.ASTRA_SOFTWARE ? software : gpu), ...extraArgs] });
}

/** The 3D universe lives at /explore (the portfolio's own pages are at /). */
export const universe = (base, query = "") => `${base}/explore${query ? `?${query.replace(/^[?&]/, "")}` : ""}`;

/** Ready to fly: out of the arrival (or straight in with ?focus=) and drawing. */
export const flying = (page, timeout = 120000) =>
  page.waitForFunction(() => window.__astra?.store().phase === "exploring" && window.__astra.frameCount() > 3, null, { timeout, polling: 100 });
