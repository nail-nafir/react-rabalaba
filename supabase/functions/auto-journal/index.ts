/**
 * auto-journal — autonomous server-side trade journal (Supabase Edge Function).
 *
 * Triggered by pg_cron (~every 30 min), independent of any browser session:
 *   1. fetch the swing window (60d of 1h candles) for the full universe — the
 *      SAME timeframe the app shows by default, so the journal mirrors it
 *   2. runAutoJournal() — PURE, unit-tested core (src/core/automation/auto-journal-core):
 *      emit new long/short-with-plan signals + close open trades that hit TP/SL
 *   3. apply the resulting INSERTs / UPDATEs to journal_trades
 *
 * Engine/tracker/decision-core are the SAME pure code the app uses, bundled to
 * ./_engine.mjs by `npm run build:edge`. Writes use the service-role key
 * (bypasses RLS); Supabase auto-injects SUPABASE_URL / SERVICE_ROLE_KEY.
 */
import { createClient } from "@supabase/supabase-js";
import { authorizeCronRequest } from "../_shared/cron-auth.ts";
// Bundled from src/ (pure, unit-tested).
import {
  DEFAULT_COMMODITY_TICKERS,
  DEFAULT_FOREX_TICKERS,
  ALL_BENCHMARK_SYMBOLS,
  adaptYahooChart,
  buildEngineContexts,
  historyNeeded,
  normalizeYahooCandles,
  runAutoJournal,
  signalEpisodeKey,
  buildAutoJournalAlerts,
  formatAlertBatchesForDiscord,
} from "./_engine.mjs";

const RANGE = "60d";
const INTERVAL = "1h";
const FETCH_TIMEOUT_MS = 12_000;
const STATE_PAGE_SIZE = 1_000;
// Route through the app's OWN Cloudflare proxy (functions/api/yahoo) by default —
// the SAME edge/IP the browser uses, so cron and app see byte-identical data
// (single source of truth). The old direct `query1` path hit Yahoo from the
// Supabase-datacenter IP and occasionally got a corrupt candle bar, which faked
// an SL/TP touch and phantom-closed open trades. Override `YAHOO_PROXY_BASE`
// (e.g. back to the direct query1 URL) for a graceful fallback if the proxy is
// down — journaling keeps running instead of halting.
const YAHOO =
  Deno.env.get("YAHOO_PROXY_BASE") ??
  "https://rabalaba.pages.dev/api/yahoo/v8/finance/chart";
// Yahoo wants a real UA but no browser Origin/Referer (mirrors functions/api/yahoo).
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";
const FETCH_CONCURRENCY = 8;

async function fetchChart(symbol: string) {
  // Cache-bust + no-cache so Yahoo's CDN can't hand the cron a STALE snapshot.
  // A hours-old regularMarketPrice journals a trade off dead data (wrong
  // direction AND wrong entry); a unique query param defeats edge caching by URL.
  const url = `${YAHOO}/${encodeURIComponent(symbol)}?range=${RANGE}&interval=${INTERVAL}&includePrePost=false&_=${Date.now()}`;
  const res = await fetch(url, {
    headers: {
      "User-Agent": UA,
      "Cache-Control": "no-cache",
      Pragma: "no-cache",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) return null;
  const json = await res.json();
  return json?.chart?.result?.[0] ?? null;
}

/** 1h candles since `sinceMs`, for a position older than the 60d window.
 *  Yahoo may silently coarsen a long span, so anything but 1h is rejected. */
async function fetchHistorySince(symbol: string, sinceMs: number) {
  try {
    const period1 = Math.floor(sinceMs / 1000) - 2 * 3600;
    const period2 = Math.floor(Date.now() / 1000);
    const url = `${YAHOO}/${encodeURIComponent(symbol)}?period1=${period1}&period2=${period2}&interval=${INTERVAL}&includePrePost=false&_=${Date.now()}`;
    const res = await fetch(url, {
      headers: { "User-Agent": UA, "Cache-Control": "no-cache", Pragma: "no-cache" },
      cache: "no-store",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const chart = (await res.json())?.chart?.result?.[0];
    if (chart?.meta?.dataGranularity !== INTERVAL) return null;
    return normalizeYahooCandles(chart.indicators?.quote?.[0], chart.timestamp, {
      requireTimestamps: true,
      requirePhysical: true,
    });
  } catch {
    return null;
  }
}

/** Fetch + adapt one symbol → UnifiedAsset. Per-symbol errors never fail the run. */
async function loadAsset(symbol: string) {
  try {
    const chart = await fetchChart(symbol);
    return chart ? adaptYahooChart(chart) : null;
  } catch {
    return null;
  }
}

/** Bounded-concurrency map so we don't fire ~114 fetches at once. */
async function mapPool<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
  return out;
}

/** Is the asset's market open right now? Crypto is 24/7; equities use their
 *  exchange's local session (DST-correct via Intl timeZone); forex & commodity
 *  are ~24/5 so we just skip weekends. Only consulted when market_hours_only. */
function isMarketOpen(assetType: string | null): boolean {
  if (!assetType || assetType === "crypto") return true;
  if (assetType === "us-stock")
    return isOpenInTz("America/New_York", 9 * 60 + 30, 16 * 60);
  if (assetType === "id-stock")
    return isOpenInTz("Asia/Jakarta", 9 * 60, 15 * 60);
  // forex & commodity: ~24/5 → conservative weekend skip (UTC).
  const utcDay = new Date().getUTCDay();
  return utcDay !== 0 && utcDay !== 6;
}

/** Weekday session check (open..close minutes-of-day) in an exchange timezone.
 *  Uses Intl so DST is handled automatically. */
function isOpenInTz(tz: string, openMin: number, closeMin: number): boolean {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const weekday = get("weekday");
  if (weekday === "Sat" || weekday === "Sun") return false;
  const mins = Number(get("hour")) * 60 + Number(get("minute"));
  return mins >= openMin && mins < closeMin;
}

/** CORS for browser invokes (admin "Scan Sekarang"); pg_cron ignores these. */
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req: Request) => {
  // Browser preflight (admin manual scan). pg_cron sends POST and skips this.
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) {
    return jsonResponse(
      { error: "Missing SUPABASE_URL / SERVICE_ROLE_KEY" },
      500,
    );
  }
  const db = createClient(url, key, { auth: { persistSession: false } });
  let pendingSlotStart: string | null = null;

  // Manual on-demand run from the admin UI sends { force: true }: it bypasses the
  // DUE gate (runs regardless of interval) but still respects pause. Admin-gated
  // here because a full scan is expensive and may broadcast to Discord.
  const { force } = (await req.json().catch(() => ({}))) as { force?: boolean };
  const auth = await authorizeCronRequest(req, url, key, force === true);
  if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status);

  // ── Schedule gate (journal_settings — admin-editable, data-driven) ──
  // The cron ticks at a fixed BASE cadence (*/30); we decide HERE whether this
  // tick should actually run, honoring the admin's pause flag + interval. So
  // changing the cadence or pausing is pure data — no cron edit, no redeploy.
  // Automated runs are CLOCK-ALIGNED to WIB midnight (interval 60 → every :00,
  // 360 → 00/06/12/18 WIB, 720 → 00/12 WIB), so they never drift.
  // (null settings = pre-migration → behave as before: always run.)
  const { data: settings, error: settingsError } = await db
    .from("journal_settings")
    .select("*")
    .eq("id", true)
    .maybeSingle();
  if (settingsError) {
    return jsonResponse({ error: settingsError.message }, 500);
  }
  if (settings) {
    // Pause is honored even for a manual force run (admin must enable first).
    if (!settings.enabled) {
      return jsonResponse({ ok: true, skipped: "disabled" });
    }
    // The alignment gate only applies to automated ticks; a manual force run
    // scans immediately regardless of the clock. "Aligned" = minutes-since-WIB-
    // midnight is a multiple of the interval, so interval 360 fires at 00:00/
    // 06:00/12:00/18:00 WIB with no drift. The tick minute is floored to the
    // */30 base cadence so a slightly-late tick still maps to its slot.
    if (!force) {
      const WIB_OFFSET_MS = 7 * 60 * 60 * 1000; // WIB = UTC+7, no DST
      const TICK_MIN = 30; // cron base cadence (*/30)
      const nowMs = Date.now();
      const wib = new Date(nowMs + WIB_OFFSET_MS);
      const minsSinceWibMidnight = wib.getUTCHours() * 60 + wib.getUTCMinutes();
      const slotMin = Math.floor(minsSinceWibMidnight / TICK_MIN) * TICK_MIN;
      if (slotMin % settings.interval_minutes !== 0) {
        return jsonResponse({
          ok: true,
          skipped: "not-aligned",
          slot_min: slotMin,
        });
      }
      // Dedup: don't re-run the same slot (retried/duplicate tick). The slot's
      // WIB start as a UTC instant; a stamp at/after it means we already ran it.
      const wibMidnightUtcMs =
        Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate()) -
        WIB_OFFSET_MS;
      const slotStartMs = wibMidnightUtcMs + slotMin * 60_000;
      pendingSlotStart = new Date(slotStartMs).toISOString();
    }
  }
  const marketHoursOnly = settings?.market_hours_only ?? false;

  // Currently-open trades — both the dedup set and the sync targets.
  const { data: openRows, error: openErr } = await db
    .from("journal_trades")
    .select("*")
    .eq("status", "open");
  if (openErr) return jsonResponse({ error: openErr.message }, 500);
  // Paged past PostgREST's 1000-row cap: a state missing from this read loses
  // its blocked_signal and lets the same episode open a second trade.
  const signalStateByKey = new Map<string, Record<string, unknown>>();
  for (let from = 0; ; from += STATE_PAGE_SIZE) {
    const { data, error } = await db
      .from("journal_signal_states")
      .select("*")
      .order("symbol")
      .order("timeframe")
      .range(from, from + STATE_PAGE_SIZE - 1);
    if (error) return jsonResponse({ error: error.message }, 500);
    for (const row of data ?? []) {
      signalStateByKey.set(signalEpisodeKey(row.symbol, row.timeframe), row);
    }
    if ((data ?? []).length < STATE_PAGE_SIZE) break;
  }
  const signalStates = [...signalStateByKey.values()];

  // Universe is DATA-DRIVEN for crypto/US/ID stocks: the active rows in
  // journal_assets (managed via the in-app admin UI) — adding/removing a symbol
  // needs NO redeploy. Commodity & forex are CONSTANT-driven (not the DB
  // universe) and appended below, deduped. A read failure is fatal: falling
  // back to a bundled universe would journal symbols the browser does not show.
  const { data: assetRows, error: assetError } = await db
    .from("journal_assets")
    .select("symbol, asset_type")
    .eq("active", true);
  if (assetError || assetRows == null) {
    return jsonResponse(
      { error: assetError?.message ?? "journal_assets returned no data" },
      500,
    );
  }
  const constantRows = [
    ...DEFAULT_COMMODITY_TICKERS.map((symbol) => ({
      symbol,
      asset_type: "commodity",
    })),
    ...DEFAULT_FOREX_TICKERS.map((symbol) => ({
      symbol,
      asset_type: "forex",
    })),
  ];
  const seen = new Set<string>();
  let universeRows = [
    ...(assetRows as { symbol: string; asset_type: string | null }[]),
    ...constantRows,
  ].filter((r) => {
    if (seen.has(r.symbol)) return false;
    seen.add(r.symbol);
    return true;
  });
  // When market_hours_only, drop symbols whose exchange is currently closed —
  // also dodges journaling equities off a stale weekend/overnight last price.
  if (marketHoursOnly) {
    universeRows = universeRows.filter((r) => isMarketOpen(r.asset_type));
  }
  const universe: string[] = universeRows.map((r) => r.symbol);
  const universeSet = new Set(universe);
  // An open trade stays monitored after its symbol leaves the active universe
  // (deactivated or pruned); only the universe may open new trades.
  const monitored = new Set([
    ...universe,
    ...(openRows ?? [])
      .filter((r) => !marketHoursOnly || isMarketOpen(r.asset_type))
      .map((r) => r.symbol as string),
  ]);

  // Context/benchmark symbols (BTC / IHSG+USDIDR / S&P+VIX+DXY) drive the
  // top-down de-rate so each asset is judged against its OWN index. Some are
  // already journaled (BTC, USDIDR); the rest (^JKSE, ^GSPC, ^VIX, DX-Y.NYB) are
  // CONTEXT-ONLY — fetched for the regime read but never journaled themselves.
  const contextOnly = ALL_BENCHMARK_SYMBOLS.filter(
    (s: string) => !monitored.has(s),
  );

  // Fetch + adapt the monitored + context-only symbols (batched, fault-tolerant).
  const fetched = (
    await mapPool([...monitored, ...contextOnly], FETCH_CONCURRENCY, loadAsset)
  ).filter((a) => a != null);
  const assetBySymbol = new Map(fetched.map((a) => [a.symbol, a]));

  // Context-only benchmarks are excluded so an index can never become a
  // journaled trade.
  const assets = fetched.filter((a) => monitored.has(a.symbol));
  if (assets.length === 0) {
    return jsonResponse({ error: "No fresh market data fetched" }, 502);
  }

  // Top-down contexts, computed once (same derive* the app uses).
  const contexts = buildEngineContexts(assetBySymbol);

  // Positions older than the 60d window replay from their entry bar. After a
  // failed fetch the core leaves that trade untouched until a later run.
  const historyBySymbol: Record<string, unknown[]> = {};
  await mapPool(
    Object.entries(historyNeeded(assets, openRows ?? [])),
    FETCH_CONCURRENCY,
    async ([symbol, sinceMs]) => {
      const candles = await fetchHistorySince(symbol, sinceMs as number);
      if (candles?.length) historyBySymbol[symbol] = candles;
    },
  );

  // Claim only after market-data IO succeeds. A transient proxy outage can now
  // retry the same slot instead of burning it before any decision was possible.
  if (pendingSlotStart) {
    const { data: claimed, error: claimError } = await db.rpc(
      "claim_auto_journal_slot",
      {
        p_slot_start: pendingSlotStart,
        p_claimed_at: new Date().toISOString(),
      },
    );
    if (claimError) return jsonResponse({ error: claimError.message }, 500);
    if (claimed !== true) {
      return jsonResponse({ ok: true, skipped: "already-ran-slot" });
    }
  }

  // Pure decision core (unit-tested): what to INSERT and what to CLOSE.
  const { inserts, closures, progressUpdates, signalStateUpdates } = runAutoJournal(
    assets,
    openRows ?? [],
    {
      contexts,
      signalStates: signalStates ?? [],
      historyBySymbol,
      eligibleSymbols: universeSet,
    },
  );

  let emitError: string | null = null;
  // Persist TP milestones even while a trade remains open. The conditional
  // update keeps progress monotonic across concurrent/retried runs, and only
  // an applied milestone earns a checkpoint alert, so retries never resend.
  let progressed = 0;
  const appliedProgress = [] as typeof progressUpdates;
  for (const update of progressUpdates) {
    const { data, error } = await db
      .from("journal_trades")
      .update({
        highest_tp_reached: update.highest_tp_reached,
        evaluation_checkpoint: update.evaluation_checkpoint,
      })
      .eq("id", update.id)
      .eq("status", "open")
      .lt("highest_tp_reached", update.highest_tp_reached)
      .select("id")
      .maybeSingle();
    if (!error && data) {
      progressed++;
      appliedProgress.push(update);
    } else if (error && !emitError) emitError = error.message;
  }

  // Apply CLOSEs.
  let closed = 0;
  const appliedClosures = [] as typeof closures;
  const stateConflictKeys = new Set<string>();
  for (const c of closures) {
    const { data, error } = await db
      .from("journal_trades")
      .update({
        status: c.status,
        close_price: c.close_price,
        closed_at: c.closed_at,
        highest_tp_reached: c.highest_tp_reached,
        exit_reason: c.exit_reason,
        reversed: (c as typeof c & { reversed?: boolean }).reversed ?? false,
      })
      .eq("id", c.id)
      .eq("status", "open")
      .select("id")
      .maybeSingle();
    if (!error && data) {
      closed++;
      appliedClosures.push(c);
    } else if (error && !emitError) {
      emitError = error.message;
    } else if (!data) {
      const row = (openRows ?? []).find((item) => item.id === c.id);
      stateConflictKeys.add(signalEpisodeKey(c.symbol, row?.timeframe));
    }
  }

  // Apply EMITs after closures so an opposite episode can flip immediately;
  // same-direction repeats were already blocked by the shared episode state.
  let emitted = 0;
  const inserted = [] as typeof inserts;
  for (const item of inserts) {
    const { error } = await db.from("journal_trades").insert(item);
    if (!error) {
      inserted.push(item);
      emitted++;
    } else if (error.code === "23505") {
      stateConflictKeys.add(signalEpisodeKey(item.symbol, item.timeframe));
    } else if (!emitError) {
      emitError = error.message;
    }
  }

  // State follows only journal writes that actually succeeded. This keeps a
  // retry able to emit when an insert failed, while still reconciling from any
  // pre-existing open row.
  const closedIds = new Set(appliedClosures.map((closure) => closure.id));
  const activeByKey = new Map(
    [
      ...(openRows ?? []).filter((row) => !closedIds.has(row.id)),
      ...inserted,
    ].map((row) => [signalEpisodeKey(row.symbol, row.timeframe), row]),
  );
  const previousStateByKey = new Map(
    (signalStates ?? []).map((state) => [
      signalEpisodeKey(state.symbol, state.timeframe),
      state,
    ]),
  );
  const reconciledStates = signalStateUpdates
    .filter(
      (state) =>
        !stateConflictKeys.has(signalEpisodeKey(state.symbol, state.timeframe)),
    )
    .map((state) => {
      const key = signalEpisodeKey(state.symbol, state.timeframe);
      const active = activeByKey.get(key);
      const previous = previousStateByKey.get(key);
      return {
        ...state,
        active_signal: active?.signal ?? null,
        active_trend: active
          ? (active.trend_at_entry ?? state.active_trend ?? null)
          : null,
        active_strength: active
          ? active.strength_at_entry != null
            ? Math.round(active.strength_at_entry)
            : (state.active_strength ?? null)
          : null,
        active_tier: active ? (active.grade ?? state.active_tier ?? null) : null,
        blocked_signal:
          active && state.blocked_signal === active.signal
            ? previous?.blocked_signal ?? null
            : state.blocked_signal,
        decision_candle_open_at:
          active?.decision_candle_open_at ?? state.decision_candle_open_at,
        decision_candle_closed_at:
          active?.decision_candle_closed_at ??
          state.decision_candle_closed_at,
        entry_price: active?.entry_price ?? state.entry_price,
        stop_loss: active?.stop_loss ?? state.stop_loss,
        take_profits: active?.take_profits ?? state.take_profits,
        risk_reward_ratio:
          active?.risk_reward_ratio ?? state.risk_reward_ratio,
      };
    });
  if (reconciledStates.length > 0) {
    const { error } = await db
      .from("journal_signal_states")
      .upsert(reconciledStates, { onConflict: "symbol,timeframe" });
    if (error && !emitError) emitError = error.message;
  }

  // Broadcast alerts to Discord (new signal / TP checkpoint / outcome). Best
  // effort — a webhook failure must NEVER fail the journal run, and an unset
  // DISCORD_WEBHOOK_URL simply means alerts are off (no-op).
  let alerted = 0;
  let alertsTotal = 0;
  try {
    const alerts = buildAutoJournalAlerts({
      inserts: inserted,
      closures: appliedClosures,
      progressUpdates: appliedProgress,
    });
    alertsTotal = alerts.length;
    for (const batch of formatAlertBatchesForDiscord(alerts)) {
      if (!(await sendDiscord(batch.content))) break;
      alerted += batch.alertCount;
    }
  } catch {
    // swallow — alerts are non-critical
  }

  // A failed journal write is a failed run: 500 makes pg_net / cron logs
  // show it instead of a quiet 200 with ok:false.
  return jsonResponse({
    ok: emitError == null,
    forced: force === true,
    universe: universe.length,
    fetched: assets.length,
    open_before: (openRows ?? []).length,
    emitted,
    progressed,
    closed,
    alerts_total: alertsTotal,
    alerted,
    ...(emitError ? { emitError } : {}),
  }, emitError == null ? 200 : 500);
});

/** POST a plain-content message to the configured Discord webhook. Returns true
 *  on success. No webhook configured → returns false (alerts simply off). */
async function sendDiscord(content: string): Promise<boolean> {
  const webhook = Deno.env.get("DISCORD_WEBHOOK_URL");
  if (!webhook) return false;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(webhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (res.ok) return true;
      if (res.status !== 429 || attempt > 0) return false;

      const header = res.headers.get("Retry-After");
      const body = (await res.json().catch(() => null)) as {
        retry_after?: unknown;
      } | null;
      const headerSeconds = header == null ? NaN : Number(header);
      const bodySeconds = Number(body?.retry_after);
      const retrySeconds = Number.isFinite(headerSeconds)
        ? headerSeconds
        : bodySeconds;
      const retryMs = Math.ceil(retrySeconds * 1000);
      // Never retry early; skip a long retry so this scan stays inside its own
      // HTTP timeout budget.
      if (!Number.isFinite(retryMs) || retryMs < 0 || retryMs > FETCH_TIMEOUT_MS) {
        return false;
      }
      await new Promise((resolve) => setTimeout(resolve, retryMs));
    } catch {
      return false;
    }
  }
  return false;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  });
}
