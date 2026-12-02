// Runs every unit test (tests/unit/*.test.mts) with Node's built-in
// TypeScript support. No browser, no server: `npm test`.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const files = readdirSync(here).filter((f) => f.endsWith(".test.mts")).sort();
const flags = ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--disable-warning=ExperimentalWarning"];
let failed = 0;

for (const file of files) {
  console.log(`\n── ${file}`);
  const r = spawnSync(process.execPath, [...flags, join(here, file)], { stdio: "inherit" });
  if (r.status !== 0) failed++;
}
console.log(failed ? `\n${failed} of ${files.length} unit suites failed` : `\nall ${files.length} unit suites passed`);
process.exit(failed ? 1 : 0);
