import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { createServer } from "vite";

let server;

async function loadModel() {
  server ??= await createServer({
    appType: "custom",
    configFile: "vite.config.ts",
    logLevel: "silent",
    server: { middlewareMode: true, watch: null },
  });
  return server.ssrLoadModule(
    "/src/features/console/model/console-settings-model.ts",
  );
}

test.after(async () => {
  await server?.close();
});

test("admin settings model resolves URL tabs, disclaimer languages, and per-tab status badges", async () => {
  const {
    SETTINGS_TABS,
    resolveSettingsTab,
    resolveSettingsTabBadge,
    resolveDisclaimerLang,
    resolveConsoleAccountProfile,
  } = await loadModel();

  assert.deepEqual(SETTINGS_TABS, ["journal", "selection", "period", "summary"]);
  assert.equal(resolveSettingsTab("journal"), "journal");
  assert.equal(resolveSettingsTab("selection"), "selection");
  assert.equal(resolveSettingsTab("period"), "period");
  assert.equal(resolveSettingsTab("summary"), "summary");
  assert.equal(resolveSettingsTab("unknown"), "journal");
  assert.equal(resolveSettingsTab(null), "journal");

  assert.equal(resolveDisclaimerLang("id"), "id");
  assert.equal(resolveDisclaimerLang("en"), "en");
  assert.equal(resolveDisclaimerLang("fr"), "id");
  assert.equal(resolveDisclaimerLang(null), "id");

  const sampleSettings = {
    enabled: true,
    interval_minutes: 30,
    market_hours_only: true,
    discovery_enabled: false,
    discovery_max_per_market: 10,
    discovery_prune_days: 7,
    journal_period_months: 3,
    daily_summary_enabled: false,
    weekly_summary_enabled: true,
    monthly_summary_enabled: false,
    daily_summary_hour: 23,
  };
  assert.deepEqual(resolveSettingsTabBadge("journal", sampleSettings), {
    tab: "journal",
    active: true,
    intervalMinutes: 30,
    marketHoursOnly: true,
  });
  assert.deepEqual(resolveSettingsTabBadge("selection", sampleSettings), {
    tab: "selection",
    active: false,
    maxPerMarket: 10,
    pruneDays: 7,
  });
  assert.deepEqual(resolveSettingsTabBadge("period", sampleSettings), {
    tab: "period",
    active: true,
    periodMonths: 3,
    rolloverHourWib: 0,
  });
  assert.deepEqual(resolveSettingsTabBadge("summary", sampleSettings), {
    tab: "summary",
    active: true,
    hourWib: 23,
    enabledCount: 1,
    totalCount: 3,
  });
  assert.deepEqual(
    resolveSettingsTabBadge("summary", {
      ...sampleSettings,
      weekly_summary_enabled: false,
    }),
    {
      tab: "summary",
      active: false,
      hourWib: 23,
      enabledCount: 0,
      totalCount: 3,
    },
  );

  assert.deepEqual(
    resolveConsoleAccountProfile({
      email: "nailul@rabalaba.id",
      user_metadata: {
        full_name: "Nailul Firdaus",
        avatar_url: "https://example.com/avatar.png",
      },
    }),
    {
      displayName: "Nailul Firdaus",
      email: "nailul@rabalaba.id",
      avatarUrl: "https://example.com/avatar.png",
      initials: "NF",
    },
  );
  assert.deepEqual(
    resolveConsoleAccountProfile({
      email: "nf.nailulfirdaus@gmail.com",
      user_metadata: { avatar_url: "javascript:alert(1)" },
    }),
    {
      displayName: "nf.nailulfirdaus",
      email: "nf.nailulfirdaus@gmail.com",
      avatarUrl: null,
      initials: "NN",
    },
  );
  assert.deepEqual(resolveConsoleAccountProfile(null), {
    displayName: "Admin",
    email: "",
    avatarUrl: null,
    initials: "AD",
  });
});

test("journal settings live on dedicated /console/settings route with 3-group sidebar order", () => {
  const routerSource = readFileSync(resolve("src/app/router/index.tsx"), "utf8");
  const layoutSource = readFileSync(resolve("src/app/layouts/console-layout.tsx"), "utf8");
  const assetsTableSource = readFileSync(
    resolve("src/features/console/components/journal-assets-table.tsx"),
    "utf8",
  );

  assert.match(routerSource, /path:\s*"\/console"/);
  assert.match(routerSource, /path:\s*"settings"/);
  assert.match(routerSource, /LegacyAdminRedirect/);
  assert.match(layoutSource, /nav_group_system/);
  assert.match(layoutSource, /\/console\/assets[\s\S]*\/console\/testimonials[\s\S]*\/console\/codes/);
  assert.match(layoutSource, /systemItems[\s\S]*\/console\/disclaimer[\s\S]*\/console\/settings/);
  assert.match(layoutSource, /resolveConsoleAccountProfile\(user\)/);
  assert.match(layoutSource, /<Avatar\b/);
  assert.match(layoutSource, /\{consoleTitle\}[\s\S]*\{account\.displayName\}/);
  assert.match(layoutSource, /<AlertDialogTrigger asChild>[\s\S]*group-data-\[collapsible=icon\]:hidden/);
  assert.match(layoutSource, /bg-primary\/15 border-primary\/30 text-primary/);
  assert.match(layoutSource, /bg-amber-500\/15 border-amber-500\/30 text-amber-400/);
  assert.match(layoutSource, /console\.users_role_owner/);
  assert.match(layoutSource, /console\.users_role_admin/);
  const dropdownBlock =
    layoutSource.match(
      /<DropdownMenuContent[\s\S]*?<\/DropdownMenuContent>/,
    )?.[0] ?? "";
  assert.doesNotMatch(dropdownBlock, /to="\/terminal"/);
  assert.doesNotMatch(dropdownBlock, /to="\/console\/settings"/);
  assert.match(assetsTableSource, /to="\/console\/settings\?tab=selection"/);
  assert.doesNotMatch(assetsTableSource, /JournalSettingsDialog/);
});

test("Sistem pages (journal settings & risk disclaimer) share unified Option 1 Card + FilterGroup shell", () => {
  const settingsPanel = readFileSync(
    resolve("src/features/console/components/journal-settings-panel.tsx"),
    "utf8",
  );
  const disclaimerEditor = readFileSync(
    resolve("src/features/console/components/disclaimer-editor.tsx"),
    "utf8",
  );

  for (const source of [settingsPanel, disclaimerEditor]) {
    assert.match(source, /<Card className="border border-border bg-card shadow-xs">/);
    assert.match(source, /FilterGroup/);
    assert.match(source, /useSearchParams/);
    assert.match(source, /ManualActionCard/);
    assert.match(source, /settings_unsaved_changes/);
    assert.match(source, /settings_discard_btn/);
    assert.match(source, /<Skeleton/);
    assert.doesNotMatch(source, /<CardContent className="pt-6/);
    assert.doesNotMatch(source, /<DialogContent/);
    assert.doesNotMatch(source, /<Spinner/);
    assert.doesNotMatch(source, /—/);
  }

  assert.match(
    settingsPanel,
    /value:\s*"period"[\s\S]*value:\s*"summary"/,
  );
  assert.match(
    settingsPanel,
    /resolveSettingsTabBadge\(activeTab,\s*settings\)/,
  );
  assert.doesNotMatch(settingsPanel, /summary_last_sent_title/);
});
