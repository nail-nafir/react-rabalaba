// Bundles the shared engine for the three edge functions, with the engine
// source hash baked in as ENGINE_REVISION.
import { build } from "esbuild";
import { engineSourceHash } from "./engine-source.mjs";

const define = { __ENGINE_SOURCE_HASH__: JSON.stringify(engineSourceHash()) };
for (const fn of ["auto-journal", "daily-summary", "asset-discovery"]) {
  await build({
    entryPoints: ["src/core/edge-engine.ts"],
    bundle: true,
    format: "esm",
    platform: "neutral",
    alias: { "@": "./src" },
    define,
    outfile: `supabase/functions/${fn}/_engine.mjs`,
    logLevel: "warning",
  });
}
