import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { QueriesObserver, QueryClient } from "@tanstack/react-query";
import { createServer } from "vite";

const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

let server;
test.before(async () => {
  server = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true, watch: null },
  });
});
test.after(() => server?.close());

test("asset-name migration only backfills blank names", () => {
  const sql = read(
    "supabase/migrations/20260728125625_backfill_journal_asset_names.sql",
  );

  assert.match(sql, /from public\.journal_trades/i);
  assert.match(sql, /nullif\(btrim\(asset\.name\), ''\) is null/i);
  assert.match(sql, /'DCII\.JK'[\s\S]*'GOTO\.JK'[\s\S]*'SINI\.JK'/);
  assert.doesNotMatch(
    sql,
    /\b(?:delete\s+from|insert\s+into)\s+public\.journal_assets/i,
  );
});

test("asset table waits for every initial source and has aligned skeletons", () => {
  const table = read(
    "src/features/management/components/journal-assets-table.tsx",
  );
  const skeletons = read("src/components/shared/skeleton-card.tsx");
  const skeletonRow = skeletons.match(
    /export function SkeletonJournalAssetRow\(\)[\s\S]*?\n}\n/,
  )?.[0];

  assert.match(
    table,
    /isTableLoading\s*=\s*!hasShownList && \(isLoading \|\| isLoadingUsers \|\| isMarketDataLoading\)/,
  );
  assert.match(table, /\{isTableLoading \? \(/);
  assert.match(
    table,
    /\{!isTableLoading && \([\s\S]*?<DataTablePagination/,
  );
  assert.equal(skeletonRow?.match(/<TableCell>/g)?.length, 8);
});

test("a batch notifies the asset table on completion, not for each price", async () => {
  const { combineMarketStatus, marketDataQuery } = await server.ssrLoadModule(
    "/src/services/queries/use-market-data.ts",
  );
  const client = new QueryClient();
  const deferred = Array.from({ length: 40 }, () => Promise.withResolvers());
  const queries = deferred.map(({ promise }, i) => ({
    ...marketDataQuery("TEST" + i),
    queryFn: () => promise,
    retry: false,
  }));
  const observer = new QueriesObserver(client, queries);
  observer.setQueries(queries, { combine: combineMarketStatus });
  const events = [];
  const unsubscribe = observer.subscribe((results) => events.push(combineMarketStatus(results)));
  try {
    assert.deepEqual(combineMarketStatus(observer.getCurrentResult()), {
      isLoading: true,
      isFetching: true,
    });
    events.length = 0;
    deferred.slice(0, -1).forEach((entry, i) => entry.resolve({ price: i }));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(client.isFetching(), 1);
    assert.deepEqual(events, []);
    deferred.at(-1).reject(new Error("missing price"));
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(events, [{ isLoading: false, isFetching: false }]);

    // Cached updates belong to the visible cells, never the batch status.
    for (const { queryKey } of queries) client.setQueryData(queryKey, { price: 99 });
    assert.equal(events.length, 1);
    assert.equal(client.getQueryData(marketDataQuery("TEST1").queryKey).price, 99);
  } finally {
    unsubscribe();
    client.clear();
  }
});

test("admin charts use local calendar days and preserve the lifetime total", async () => {
  const { monthlyActivity } = await server.ssrLoadModule(
    "/src/features/management/model/monthly-activity.ts",
  );
  const start = new Date(2024, 1, 1).getTime();
  const end = new Date(2024, 2, 1).getTime();
  const iso = (time) => new Date(time).toISOString();
  const days = monthlyActivity(
    [start, end - 1, end].map((time) => ({ opened_at: iso(time) })),
    start,
    123,
  );
  assert.equal(days.length, 29);
  assert.deepEqual(days[0], { date: "2024-02-01", daily: 1, cumulative: 124, active: 0 });
  assert.deepEqual(days.at(-1), { date: "2024-02-29", daily: 1, cumulative: 125, active: 0 });
  assert.deepEqual(monthlyActivity([], start), []);
  assert.equal(monthlyActivity([], start, 123).at(-1).cumulative, 123);

  const users = monthlyActivity([
    { created_at: iso(start - 1), last_active_at: iso(start) },
    { created_at: iso(start), last_active_at: null },
    { created_at: iso(end - 1), last_active_at: iso(end) },
  ], start);
  assert.deepEqual(users[0], { date: "2024-02-01", daily: 1, cumulative: 2, active: 1 });
  assert.equal(users.at(-1).active, 0);
  assert.equal(users.at(-1).cumulative, 3);
});

test("short codes stay masked and publication slots match the SQL constraint", async () => {
  const { maskCode } = await server.ssrLoadModule("/src/features/management/model/admin-utils.ts");
  assert.equal(maskCode("X"), "●");
  assert.equal(maskCode("ABCD"), "●●●●");
  assert.equal(maskCode("ABCDE"), "●BCDE");

  const { MAX_TESTIMONIAL_SLOTS } = await server.ssrLoadModule("/src/features/testimonials/constants.ts");
  const sql = read("supabase/migrations/20260713093413_user_testimonials.sql");
  assert.ok(sql.includes(`check (slot between 1 and ${MAX_TESTIMONIAL_SLOTS})`));
});
