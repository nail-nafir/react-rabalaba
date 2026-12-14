import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createServer } from "vite";

let server;

async function loadModule(path) {
  if (!server) {
    server = await createServer({
      appType: "custom",
      configFile: "vite.config.ts",
      logLevel: "silent",
      server: { middlewareMode: true },
    });
  }
  return server.ssrLoadModule(path);
}

test.after(async () => {
  if (server) await server.close();
});

const ROUTING_SRC = "/src/features/learn/model/learn-routing.ts";

test("getLearnTabPath maps each tab to its canonical path route", async () => {
  const { getLearnTabPath } = await loadModule(ROUTING_SRC);
  assert.equal(getLearnTabPath("patterns"), "/learn/patterns");
  assert.equal(getLearnTabPath("strategies"), "/learn/strategies");
  assert.equal(getLearnTabPath("quiz"), "/learn/quiz");
});

test("resolveLearnRoute resolves canonical paths and redirects legacy query URLs", async () => {
  const { resolveLearnRoute } = await loadModule(ROUTING_SRC);

  assert.deepEqual(resolveLearnRoute("/learn", ""), {
    activeTab: "patterns",
    redirectTo: null,
  });
  assert.deepEqual(resolveLearnRoute("/learn/patterns", ""), {
    activeTab: "patterns",
    redirectTo: null,
  });
  assert.deepEqual(resolveLearnRoute("/learn/patterns/", ""), {
    activeTab: "patterns",
    redirectTo: null,
  });
  assert.deepEqual(resolveLearnRoute("/learn/strategies", ""), {
    activeTab: "strategies",
    redirectTo: null,
  });
  assert.deepEqual(resolveLearnRoute("/learn/strategies/", ""), {
    activeTab: "strategies",
    redirectTo: null,
  });
  assert.deepEqual(resolveLearnRoute("/learn/quiz", ""), {
    activeTab: "quiz",
    redirectTo: null,
  });
  assert.deepEqual(resolveLearnRoute("/learn/quiz/", ""), {
    activeTab: "quiz",
    redirectTo: null,
  });

  assert.deepEqual(resolveLearnRoute("/learn", "?tab=patterns"), {
    activeTab: "patterns",
    redirectTo: "/learn/patterns",
  });
  assert.deepEqual(
    resolveLearnRoute("/learn", "?tab=strategies&strategy=ema-cross"),
    {
      activeTab: "strategies",
      redirectTo: "/learn/strategies?strategy=ema-cross",
    },
  );
  assert.deepEqual(
    resolveLearnRoute("/learn", "?tab=patterns&pattern=hammer"),
    {
      activeTab: "patterns",
      redirectTo: "/learn/patterns?pattern=hammer",
    },
  );
  assert.deepEqual(resolveLearnRoute("/learn", "?tab=quiz"), {
    activeTab: "quiz",
    redirectTo: "/learn/quiz",
  });
  assert.deepEqual(resolveLearnRoute("/learn", "?strategy=ema-cross"), {
    activeTab: "strategies",
    redirectTo: "/learn/strategies?strategy=ema-cross",
  });
  assert.deepEqual(resolveLearnRoute("/learn", "?pattern=hammer"), {
    activeTab: "patterns",
    redirectTo: null,
  });
  assert.deepEqual(resolveLearnRoute("/learn", "?tab=unknown"), {
    activeTab: "patterns",
    redirectTo: "/learn/patterns",
  });
});

test("router registers /learn and its three one-word tab subroutes", () => {
  const routerSource = readFileSync("src/app/router/index.tsx", "utf8");
  for (const path of [
    '"/learn"',
    '"/learn/patterns"',
    '"/learn/strategies"',
    '"/learn/quiz"',
  ]) {
    assert.ok(routerSource.includes(path), `Missing router path ${path}`);
  }
});

test("Learn tab labels in ID and EN are strictly one word each", () => {
  for (const localePath of [
    "src/assets/locales/id.json",
    "src/assets/locales/en.json",
  ]) {
    const locale = JSON.parse(readFileSync(localePath, "utf8"));
    const tabs = locale.learn?.overview?.tabs;
    assert.ok(tabs, `${localePath}: missing learn.overview.tabs`);
    for (const key of ["patterns", "strategies", "quiz"]) {
      const label = tabs[key];
      assert.equal(typeof label, "string", `${localePath}: ${key} must be string`);
      assert.ok(label.trim().length > 0, `${localePath}: ${key} non-empty`);
      assert.equal(
        /\s/.test(label.trim()),
        false,
        `${localePath}: ${key} ("${label}") must be one word`,
      );
    }
  }
});

test("TradeDetailDialog executionFooter uses the table-style dot separator instead of vertical Separator", () => {
  const source = readFileSync(
    "src/features/follow-trade/components/trade-detail-dialog.tsx",
    "utf8",
  );
  const start = source.indexOf("const executionFooter = (");
  assert.notEqual(start, -1, "executionFooter must exist");
  const end = source.indexOf("return (", start);
  const footerBlock = source.slice(start, end);

  assert.match(
    footerBlock,
    /<span aria-hidden="true" className="text-muted-foreground\/40">\s*•\s*<\/span>/,
  );
  assert.doesNotMatch(footerBlock, /<Separator\b/);
});
