// Runs the browser suites one at a time against a running production build.
//
//   npm run build && npm start -- -p 3210     (in a second terminal)
//   npm run test:e2e                          every functional suite
//   npm run test:e2e -- journey mobile        just some
//   npm run test:perf                         performance
//
// The suites open the universe at /explore and draw it on this machine's
// graphics card. ASTRA_SOFTWARE=1 draws in software instead (the same on any
// machine, but much slower). Another address: ASTRA_URL=http://localhost:3000
// Screenshots land in tests/e2e/output/<suite>/.
//
// One at a time on purpose: each suite drives a full 3D page, and running
// several together starves the machine (and fails on timeouts).
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const FUNCTIONAL = ["flight", "journey", "navigation", "universe", "polish", "mobile", "readiness"];
const ALL = [...FUNCTIONAL, "performance"];
const url = (process.env.ASTRA_URL ?? "http://localhost:3210").replace(/\/$/, "");
const asked = process.argv.slice(2);
const unknown = asked.filter((s) => !ALL.includes(s));
if (unknown.length) {
  console.error(`Unknown suite(s): ${unknown.join(", ")}. Choose from: ${ALL.join(", ")}`);
  process.exit(2);
}
const suites = asked.length ? asked : FUNCTIONAL;

try {
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(String(res.status));
} catch {
  console.error(`Nothing is answering at ${url}.\nStart a production build first:  npm run build && npm start -- -p 3210`);
  process.exit(2);
}

const results = [];
for (const suite of suites) {
  const out = join(here, "output", suite);
  mkdirSync(out, { recursive: true });
  console.log(`\n══ ${suite} ══`);
  const started = Date.now();
  const counts = { pass: 0, fail: 0 };
  const code = await new Promise((resolve) => {
    const child = spawn(process.execPath, [join(here, `${suite}.mjs`), url, out], { stdio: ["ignore", "pipe", "pipe"] });
    const relay = (stream, target) => {
      let buf = "";
      stream.on("data", (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 1);
          if (line.startsWith("PASS")) counts.pass++;
          if (line.startsWith("FAIL")) counts.fail++;
          target.write(line + "\n");
        }
      });
      stream.on("end", () => buf && target.write(buf + "\n"));
    };
    relay(child.stdout, process.stdout);
    relay(child.stderr, process.stderr);
    child.on("close", resolve);
  });
  results.push({ suite, code, ...counts, minutes: (Date.now() - started) / 60000 });
}

console.log("\n── Summary");
for (const r of results) {
  const status = r.code === 0 ? "ok    " : r.fail ? "FAILED" : "ERROR ";
  console.log(`${status} ${r.suite.padEnd(12)} ${String(r.pass).padStart(3)} passed  ${String(r.fail).padStart(2)} failed  ${r.minutes.toFixed(1)} min`);
}
process.exit(results.every((r) => r.code === 0) ? 0 : 1);
