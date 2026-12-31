import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";

const ROOT = resolve("src");
const APP_EXTENSIONS = new Set([".ts", ".tsx"]);

function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return APP_EXTENSIONS.has(extname(entry.name)) ? [path] : [];
  });
}

const files = sourceFiles(ROOT).filter(
  (path) => !relative(ROOT, path).startsWith("components/ui/"),
);
const sources = files.map((path) => ({
  path: relative(ROOT, path),
  source: readFileSync(path, "utf8"),
}));
const source = sources.map((file) => file.source).join("\n");

function count(pattern, value = source) {
  return value.match(pattern)?.length ?? 0;
}

test("every application overlay root has a matching Trigger", () => {
  for (const primitive of [
    "Dialog",
    "AlertDialog",
    "Popover",
    "Sheet",
    "Select",
    "DropdownMenu",
    "Tooltip",
  ]) {
    const roots = count(new RegExp(`<${primitive}(?=[\\s>])`, "g"));
    const triggers = count(new RegExp(`<${primitive}Trigger(?=[\\s>])`, "g"));
    const nonPrimitiveRoots = primitive === "Tooltip"
      ? count(/<Tooltip\s+formatter=\{/g)
      : 0;
    // testimonials-table opens programmatically; ManualActionCard shares one AlertDialogTrigger across two roots.
    const externallyTriggeredRoots = primitive === "AlertDialog" ? 2 : 0;
    // The terminal's trade and asset dialogs open from the URL
    // (?trade= / ?symbol=), so rows and links write the URL instead of
    // wrapping a Trigger; focus still returns to the clicked row.
    const urlDrivenRoots = primitive === "Dialog" ? 2 : 0;
    assert.equal(
      triggers,
      roots - externallyTriggeredRoots - nonPrimitiveRoots - urlDrivenRoots,
      `${primitive}: ${roots} roots, ${triggers} triggers`,
    );
  }
  assert.match(
    sources.find(({ path }) => path === "features/console/components/testimonials-table.tsx")?.source ?? "",
    /setDeleteOpen\(true\)/,
  );
});

test("controlled visibility supports local async and on-demand detail dialogs", () => {
  const primitiveTags = Object.fromEntries(
    [
      "Dialog",
      "AlertDialog",
      "Popover",
      "Sheet",
      "Select",
      "DropdownMenu",
      "Tooltip",
    ].map((primitive) => [
      primitive,
      source.match(new RegExp(`<${primitive}(?=[\\s>])[\\s\\S]*?>`, "g")) ?? [],
    ]),
  );

  for (const tags of Object.values(primitiveTags)) {
    for (const tag of tags) {
      assert.equal(/\bopen=/.test(tag), /\bonOpenChange=/.test(tag), tag);
    }
  }

  assert.equal(
    primitiveTags.AlertDialog.filter((tag) => /\bopen=/.test(tag)).length,
    primitiveTags.AlertDialog.length,
  );
  assert.equal(
    primitiveTags.Dialog.filter((tag) => /\bopen=/.test(tag)).length,
    17, // 13 mutation workflows + URL-driven trade, asset, pattern and strategy detail.
  );
  for (const primitive of [
    "Sheet",
    "Select",
    "DropdownMenu",
  ]) {
    for (const tag of primitiveTags[primitive]) {
      assert.doesNotMatch(tag, /\bopen=/, tag);
    }
  }
  for (const file of sources) {
    const tooltips = file.source.match(/<Tooltip(?=[\s>])[\s\S]*?>/g) ?? [];
    for (const tag of tooltips) {
      if (file.path === "components/shared/page-help.tsx") {
        assert.match(tag, /\bopen=/, "Page help opens the same tooltip on click or tap");
      } else assert.doesNotMatch(tag, /\bopen=/, `${file.path}: ${tag}`);
    }
  }
});

test("every AlertDialogAction uses a local success-only async close handler", () => {
  const hiddenCloses = (
    source.match(/<AlertDialogCancel\b[\s\S]*?>/g) ?? []
  ).filter((tag) => tag.includes('className="hidden"'));
  const controlledAlerts = (
    source.match(/<AlertDialog(?=[\s>])[\s\S]*?>/g) ?? []
  ).filter((tag) => /\bopen=/.test(tag));

  assert.equal(hiddenCloses.length, 0);
  let actionCount = 0;

  for (const file of sources) {
    const actions = file.source.match(/<AlertDialogAction\b[\s\S]*?>/g) ?? [];
    actionCount += actions.length;
    for (const action of actions) {
      const handler = action.match(
        /\bonClick=\{(handle[A-Za-z]*Action)\}/,
      )?.[1];
      assert.ok(handler, `${file.path}: ${action}`);
      assert.match(action, /\bdisabled=/, `${file.path}: ${action}`);
      assert.match(action, /\baria-busy=/, `${file.path}: ${action}`);

      const handlerStart = file.source.indexOf(`const ${handler} = async`);
      assert.ok(handlerStart >= 0, `${file.path}: ${handler}`);
      const handlerSource = file.source.slice(
        handlerStart,
        handlerStart + 1800,
      );
      assert.match(handlerSource, /event\.preventDefault\(\)/, file.path);
      assert.match(
        handlerSource,
        /(?:if\s*\(await\s+[^)]+\)|await\s+[^;]+;)[\s\S]*(?:set[A-Za-z]*Open|onOpenChange)\(false\)/,
        file.path,
      );
    }
  }

  assert.ok(actionCount > 0);
  assert.equal(controlledAlerts.length, actionCount);
});

test("every AlertDialog footer has one disabled-aware Cancel and Action", () => {
  let footerCount = 0;

  for (const file of sources) {
    const footers =
      file.source.match(/<AlertDialogFooter\b[\s\S]*?<\/AlertDialogFooter>/g) ??
      [];
    for (const footer of footers) {
      footerCount += 1;
      const cancels =
        footer.match(/<AlertDialogCancel\b[\s\S]*?<\/AlertDialogCancel>/g) ??
        [];
      const actions = footer.match(/<AlertDialogAction\b[\s\S]*?>/g) ?? [];
      assert.equal(cancels.length, 1, file.path);
      assert.equal(actions.length, 1, file.path);
      assert.match(cancels[0], /\bdisabled=/, file.path);
      assert.match(cancels[0], /common\.cancel/, file.path);
      assert.match(actions[0], /\bdisabled=/, file.path);
    }
  }

  assert.ok(footerCount > 0);
});

test("dialog primary actions share canonical icon, label, and pending content", () => {
  let footerCount = 0;

  for (const file of sources) {
    for (const footer of [
      ...(file.source.match(/<DialogFooter\b[\s\S]*?<\/DialogFooter>/g) ?? []),
      ...(file.source.match(
        /<AlertDialogFooter\b[\s\S]*?<\/AlertDialogFooter>/g,
      ) ?? []),
    ]) {
      footerCount += 1;
      assert.match(footer, /<ActionButtonContent\b/, file.path);
      assert.doesNotMatch(footer, /<(?:Loader2|Spinner)\b/, file.path);
    }
  }

  assert.ok(footerCount > 0);

  const helper = readFileSync(
    resolve(ROOT, "components/shared/action-button-content.tsx"),
    "utf8",
  );
  assert.match(helper, /<Spinner\b/);
  assert.match(helper, /<span>\{label\}<\/span>/);
});

test("canonical dialog action labels are one word in every locale", () => {
  const expectedActions = [
    "add",
    "save",
    "create",
    "confirm",
    "delete",
    "activate",
    "deactivate",
    "publish",
    "replace",
    "submit",
    "login",
    "logout",
    "upgrade",
    "reject",
    "show",
    "hide",
  ];

  for (const locale of ["id", "en"]) {
    const translations = JSON.parse(
      readFileSync(resolve(ROOT, `assets/locales/${locale}.json`), "utf8"),
    );
    assert.deepEqual(
      Object.keys(translations.common.actions).sort(),
      [...expectedActions].sort(),
      locale,
    );
    for (const [key, label] of Object.entries(translations.common.actions)) {
      assert.equal(label.trim().split(/\s+/).length, 1, `${locale}.${key}`);
    }
  }
});

test("overlay composition has no shared or imperative close workarounds", () => {
  const dialogSources = sources.filter(({ source: fileSource }) =>
    /<Dialog(?=[\s>])/.test(fileSource),
  );
  const hiddenDialogCloses = (
    source.match(/<DialogClose\b[\s\S]*?>/g) ?? []
  ).filter((tag) => tag.includes('className="hidden"'));
  const removedPaths = [
    "components/shared/symbol-search-dialog.tsx",
    "hooks/use-dialog-close.ts",
    "hooks/use-async-alert-dialog-action.ts",
  ];

  for (const path of removedPaths) {
    assert.equal(existsSync(resolve(ROOT, path)), false, path);
  }
  assert.equal(hiddenDialogCloses.length, 0);
  assert.doesNotMatch(
    source,
    /SymbolSearchDialog|useDialogClose|useAsyncAlertDialogAction/,
  );
  assert.doesNotMatch(source, /\.current\?\.click\(\)/);
  for (const file of dialogSources) {
    assert.doesNotMatch(file.source, /document\.getElementById/);
  }

  for (const path of [
    "features/console/components/journal-asset-dialog.tsx",
    "features/market/components/signal-asset-dialog.tsx",
  ]) {
    const file = sources.find((candidate) => candidate.path === path);
    assert.ok(file, path);
    assert.match(file.source, /\buseYahooSearch\(/);
    assert.match(file.source, /\bpendingSymbols\b/);
    assert.match(file.source, /<Dialog open=\{open\}/);
  }
});

test("overlay fades stay on the compositor and URL detail dialogs animate out", () => {
  // tw-animate-css animates filter: blur() in enter/exit, which Chrome won't
  // composite; index.css redefines both without it.
  const css = readFileSync(resolve(ROOT, "index.css"), "utf8");
  for (const name of ["enter", "exit"]) {
    const keyframes = css.match(
      new RegExp(`@keyframes ${name}\\s*\\{[\\s\\S]*?\\}\\s*\\}`),
    )?.[0];
    assert.ok(keyframes, name);
    assert.doesNotMatch(keyframes, /filter/, name);
  }

  // Root stays mounted with `open` from the URL; Radix unmounts the body only
  // after the exit animation.
  const read = (path) => sources.find((file) => file.path === path).source;
  for (const path of [
    "features/market/components/asset-signal-table.tsx",
    "features/journal/components/journal-terminal-content.tsx",
  ]) {
    assert.doesNotMatch(read(path), /&&\s*\(\s*<(?:Asset|Trade)DetailDialog\b/, path);
  }
  for (const path of [
    "features/trading-plan/components/asset-detail-dialog.tsx",
    "features/follow-trade/components/trade-detail-dialog.tsx",
  ]) {
    assert.doesNotMatch(read(path), /\{open && </, path);
  }

  // Stable cards keep the memoized Sparklines from replaying on every navigation.
  assert.match(
    read("features/market/components/market-summary-row.tsx"),
    /const cards = useMemo\(/,
  );
});
