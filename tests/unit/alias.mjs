// Lets unit tests import app modules that use the "@/…" alias (→ src/…), as
// Next.js resolves it from tsconfig's paths: "@/x/y" → src/x/y.ts (or
// y/index.ts). Loaded with `node --import ./tests/unit/alias.mjs`
// (tests/unit/run.mjs does this).
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

const src = new URL("../../src/", import.meta.url);

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("@/")) {
      const base = new URL(specifier.slice(2), src).href;
      for (const candidate of [`${base}.ts`, `${base}/index.ts`]) {
        if (existsSync(fileURLToPath(candidate))) return next(candidate, context);
      }
    }
    return next(specifier, context);
  },
});
