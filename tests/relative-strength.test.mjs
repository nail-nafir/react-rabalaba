import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

process.on("unhandledRejection", () => {});

let server;
async function loadModule(path) {
  if (!server) {
    server = await createServer({
      appType: "custom",
      configFile: "vite.config.ts",
      logLevel: "silent",
      server: { middlewareMode: true, watch: null },
    });
  }
  return server.ssrLoadModule(path);
}
test.after(async () => {
  try {
    if (server) await server.close();
  } catch {
    /* vite SSR teardown can reject; not a test failure */
  }
});

const RS = "/src/core/engine/relative-strength.ts";

/** Daily closes whose ~1m (21-session) return is about +`pct1m`%. */
function closesWith1mReturn(pct1m, len = 25) {
  const closes = new Array(len).fill(100);
  closes[len - 1] = 100 * (1 + pct1m / 100);
  return closes;
}

test("deriveRelativeStrength: excess return + label vs the benchmark", async () => {
  const { deriveRelativeStrength } = await loadModule(RS);
  // Asset +10% over 1m, benchmark +3% → excess +7% → outperform.
  const rs = deriveRelativeStrength(closesWith1mReturn(10), { r1w: 1, r1m: 3 }, "IHSG");
  assert.equal(rs.benchmark, "IHSG");
  assert.ok(Math.abs(rs.r1m - 7) < 1e-6, "1m excess ≈ +7%");
  assert.equal(rs.label, "outperform");

  // Asset −2% vs benchmark +4% → excess −6% → underperform.
  const rs2 = deriveRelativeStrength(closesWith1mReturn(-2), { r1m: 4 }, "S&P 500");
  assert.equal(rs2.label, "underperform");

  // Within the inline band → inline.
  const rs3 = deriveRelativeStrength(closesWith1mReturn(3.5), { r1m: 3 }, "BTC");
  assert.equal(rs3.label, "inline");

  // No overlapping window → null.
  assert.equal(deriveRelativeStrength([100, 101], {}, "BTC"), null);
});

