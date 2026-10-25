import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
    // Vite SSR server teardown reject is ignored.
  }
});

test("public success-rate rows are indexed and bigint-like values normalized", async () => {
  const { indexPublicJournalSuccessRates } = await loadModule(
    "/src/features/market/model/public-journal-success-rates.ts",
  );

  assert.deepEqual(
    indexPublicJournalSuccessRates([
      { symbol: "BTC-USD", wins: "7", total: "10" },
      { symbol: "GC=F", wins: 3, total: 4 },
    ]),
    {
      "BTC-USD": { wins: 7, total: 10 },
      "GC=F": { wins: 3, total: 4 },
    },
  );
});

test("migration exposes only the aggregate RPC and keeps privileges explicit", () => {
  const sql = readFileSync(
    new URL(
      "../supabase/migrations/20260722025846_public_journal_success_rates.sql",
      import.meta.url,
    ),
    "utf8",
  );

  assert.match(sql, /get_public_journal_success_rates\(\)/);
  assert.match(sql, /security definer/i);
  assert.match(sql, /set search_path = ''/i);
  assert.match(sql, /from public\.journal_trades as jt/i);
  assert.match(sql, /where jt\.status <> 'open'/i);
  assert.match(
    sql,
    /revoke all on function public\.get_public_journal_success_rates\(\) from public/i,
  );
  assert.match(
    sql,
    /grant execute on function public\.get_public_journal_success_rates\(\)[\s\S]*to anon, authenticated/i,
  );
  assert.doesNotMatch(sql, /create policy/i);
});

test("engine-hardening migration defines wins from strict direction-aware PnL", () => {
  const sql = readFileSync(
    new URL(
      "../supabase/migrations/20260822000001_engine_hardening.sql",
      import.meta.url,
    ),
    "utf8",
  );

  assert.match(sql, /signal = 'long' and jt\.close_price > jt\.entry_price/i);
  assert.match(sql, /signal = 'short' and jt\.close_price < jt\.entry_price/i);
  assert.match(sql, /engine_version text/i);
  assert.match(sql, /decision_candle_at timestamptz/i);
});

test("engine-v5 migration stores close time and makes episode state service-write-only", () => {
  const sql = readFileSync(
    new URL(
      "../supabase/migrations/20260901000001_engine_v5_signal_episodes.sql",
      import.meta.url,
    ),
    "utf8",
  );

  assert.match(sql, /decision_candle_closed_at timestamptz/i);
  assert.match(
    sql,
    /rename column decision_candle_at to decision_candle_open_at/i,
  );
  assert.match(sql, /create table if not exists public\.journal_signal_states/i);
  assert.match(sql, /entry_price double precision/i);
  assert.match(sql, /take_profits double precision\[\]/i);
  assert.match(sql, /primary key \(symbol, timeframe\)/i);
  assert.match(sql, /grant select[\s\S]*to anon, authenticated/i);
  assert.match(sql, /grant all[\s\S]*to service_role/i);
  assert.doesNotMatch(sql, /for (insert|update|delete)[\s\S]*to (anon|authenticated)/i);
});

test("latest success-rate migration excludes breakeven from the denominator", () => {
  const sql = readFileSync(
    new URL(
      "../supabase/migrations/20260830095557_exclude_breakeven_from_public_win_rate.sql",
      import.meta.url,
    ),
    "utf8",
  );

  assert.match(sql, /get_public_journal_success_rates\(\)/i);
  assert.match(sql, /count\(\*\) filter \([\s\S]*close_price <> jt\.entry_price/i);
  assert.match(sql, /security definer/i);
  assert.match(sql, /set search_path = ''/i);
  assert.match(sql, /from public\.journal_trades jt/i);
  assert.match(
    sql,
    /revoke all on function public\.get_public_journal_success_rates\(\) from public/i,
  );
  assert.match(
    sql,
    /grant execute on function public\.get_public_journal_success_rates\(\)[\s\S]*to anon, authenticated/i,
  );
});

test("engine-v7 success-rate migration blends scale-out legs with a breakeven tolerance", () => {
  const sql = readFileSync(
    new URL(
      "../supabase/migrations/20260930000001_scale_out_public_win_rate.sql",
      import.meta.url,
    ),
    "utf8",
  );

  assert.match(sql, /create or replace function public\.get_public_journal_success_rates\(\)/i);
  assert.match(sql, /returns table \(symbol text, wins bigint, total bigint\)/i);
  assert.match(sql, /security definer/i);
  assert.match(sql, /set search_path = ''/i);
  assert.match(sql, /from public\.journal_trades as jt/i);
  assert.match(sql, /where jt\.status <> 'open'/i);
  // Only engine-v7+ rows bank the 50% / 30% legs (mirrors computePnl).
  assert.match(sql, /substring\(jt\.engine_version from '\^engine-v\(\\d\+\)\$'\)::int, 0\) >= 7/i);
  assert.match(sql, /0\.5 \* \(take_profits\[1\] - entry_price\)/i);
  assert.match(sql, /0\.3 \* \(take_profits\[2\] - entry_price\)/i);
  // Float noise inside 1e-9 of entry stays breakeven (out of the sample).
  assert.match(sql, /filter \(where move > entry_price \* 1e-9\)/i);
  assert.match(sql, /filter \(where abs\(move\) > entry_price \* 1e-9\)/i);
  assert.match(
    sql,
    /revoke all on function public\.get_public_journal_success_rates\(\) from public/i,
  );
  assert.match(
    sql,
    /grant execute on function public\.get_public_journal_success_rates\(\)[\s\S]*to anon, authenticated/i,
  );
  assert.doesNotMatch(sql, /create policy/i);
});

test("engine-v8 migration lets the runner climb past TP3 and banks only TP1", () => {
  const sql = readFileSync(
    new URL(
      "../supabase/migrations/20261019000001_engine_v8_runner.sql",
      import.meta.url,
    ),
    "utf8",
  );

  assert.match(sql, /drop constraint if exists journal_trades_highest_tp_check/i);
  assert.match(sql, /check \(highest_tp_reached >= 0\) not valid/i);
  assert.match(sql, /create or replace function public\.get_public_journal_success_rates\(\)/i);
  // v8 banks one 25% leg; v7 keeps its 50/30 legs; older rows exit whole.
  assert.match(sql, /when version >= 8 then least\(highest_tp_reached, 1\)/i);
  assert.match(sql, /when version = 7 then greatest\(0, least\(/i);
  assert.match(sql, /when version >= 8 then 0\.25 else 0\.5 end\s+\* \(take_profits\[1\] - entry_price\)/i);
  assert.match(sql, /when version >= 8 then 0\.75/i);
  assert.match(sql, /filter \(where move > entry_price \* 1e-9\)/i);
  assert.match(
    sql,
    /revoke all on function public\.get_public_journal_success_rates\(\) from public/i,
  );
  assert.match(
    sql,
    /grant execute on function public\.get_public_journal_success_rates\(\)[\s\S]*to anon, authenticated/i,
  );
  assert.doesNotMatch(sql, /create policy/i);
});
