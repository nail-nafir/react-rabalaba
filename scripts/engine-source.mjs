// Hash of the engine sources that decide journal behaviour. Baked into the
// browser (vite define) and edge (build-edge) bundles as ENGINE_REVISION so
// every journal trade records the exact code that opened it.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

export function engineSourceHash(dirs = ["src/core", "src/constants", "src/types"]) {
  const hash = createHash("sha256");
  for (const dir of dirs) {
    const files = readdirSync(join(ROOT, dir), { recursive: true })
      .filter((file) => file.endsWith(".ts"))
      .sort();
    for (const file of files) hash.update(`${dir}/${file}\n`).update(readFileSync(join(ROOT, dir, file)));
  }
  return hash.digest("hex").slice(0, 16);
}
