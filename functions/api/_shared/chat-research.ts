import { DEFAULT_COMMODITY_TICKERS, DEFAULT_FOREX_TICKERS } from "../../../src/constants/assets";
import { groupUniverse, type UniverseRow } from "../../../src/features/market/model/screener-universe";
import { fetchEconomicCalendar } from "../../../src/services/api/calendar";
import {
  availableCalendarData, calendarDate, calendarWeekDates, releaseFamily,
} from "../../../src/features/economic-calendar/model/calendar";
import { getCurrencyCode } from "../../../src/lib/country";
import type { PageResearchContext } from "../../../src/features/chat/terminal-context";
import type { ChatSource } from "../../../src/features/chat/chat-stream";
import type { CalendarData } from "../../../src/types/calendar";
import id from "../../../src/assets/locales/id.json";
import en from "../../../src/assets/locales/en.json";
import { onRequest as calendarRequest } from "../calendar/[source]";
import { derivativeResponseSchema, sentimentResponseSchema, cotResponseSchema } from "../../../src/services/api/market-intelligence";
import { etfFlowResponse } from "../../../src/services/api/etf-flows";
import { summarizeEtfFlows } from "../../../src/features/market/model/etf-flows";
import { onRequest as derivatives } from "../crypto-derivatives";
import { onRequest as sentiment } from "../crypto-sentiment";
import { onRequest as cot } from "../cot";
import { onRequest as etf } from "../etf-flows";
import { mentionedSymbols } from "./chat-scope";

export type ChatContext = Parameters<PagesFunction<Env>>[0];

export function terminalReader(context: ChatContext, signal: AbortSignal) {
  // The caller's access token keeps RLS in force, including when a trial expires.
  return async function read<T>(path: string, params: Record<string, string>): Promise<T[]> {
    const url = new URL("/rest/v1/" + path, context.env.VITE_SUPABASE_URL);
    url.search = new URLSearchParams(params).toString();
    const response = await fetch(url, {
      headers: {
        apikey: context.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        Authorization: context.request.headers.get("Authorization")!,
      },
      signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
      redirect: "manual",
    });
    if (!response.ok) throw new Error("Terminal data unavailable");
    const data: unknown = await response.json();
    if (!Array.isArray(data)) throw new Error("Invalid terminal data");
    return data as T[];
  };
}

export type TerminalReader = ReturnType<typeof terminalReader>;

export async function readAccount(read: TerminalReader, userId: string, question: string, journal: boolean, symbol?: string) {
  const result: Record<string, unknown> = {};
  const [profile] = await read<{ tier: string; trial_expires_at: string | null; is_blocked: boolean }>(
    "profiles", { select: "tier,trial_expires_at,is_blocked", user_id: "eq." + userId, limit: "1" },
  );
  const premium = Boolean(profile && !profile.is_blocked && (profile.tier === "premium" ||
    (profile.tier === "trial" && Date.parse(profile.trial_expires_at ?? "") > Date.now())));
  if (/akun|account|profil|trial|premium|langganan|subscription/i.test(question)) {
    result.access = { premium, expires: profile?.trial_expires_at };
  }
  if (/favorit|watchlist/i.test(question)) {
    result.favorites = premium ? await read("user_favorites", {
      select: "symbol", user_id: "eq." + userId, order: "created_at.asc", limit: "50",
    }) : "restricted";
  }
  if (/langganan|subscription|paket|payment|bayar|premium/i.test(question)) {
    result.plans = await read("subscription_plans", {
      select: "name,price,features", active: "eq.true", order: "sort_order.asc", limit: "8",
    });
    if (/payment|bayar/i.test(question)) result.paymentMethods = await read("payment_methods", {
      select: "name,category", active: "eq.true", order: "sort_order.asc", limit: "12",
    });
  }
  if (journal) {
    const symbols = mentionedSymbols(question);
    if (!symbols.length && symbol) symbols.push(symbol);
    const filters: Record<string, string> = {};
    if (symbols.length) filters.symbol = "in.(" + symbols.slice(0, 3).join(",") + ")";
    if (/win ?rate|success rate|tingkat keberhasilan|rekam jejak|track record/i.test(question)) {
      result.publicLifetime = await read("rpc/get_public_journal_success_rates", {
        ...filters, select: "symbol,wins,total", limit: "20", order: "total.desc",
      });
    }
    if (/terbuka|\bopen\b|aktif/i.test(question)) filters.status = "eq.open";
    result.latestTrades = premium ? await read("journal_trades", {
      ...filters, select: "symbol,timeframe,signal,status,entry_price,stop_loss,take_profits,opened_at,closed_at,close_price,exit_reason",
      order: "opened_at.desc", limit: "12",
    }) : "restricted";
  }
  return { data: result, premium };
}

// The screener uses swing episodes. Select candidates here, then verify each plan and quote via lookupMarketData.
export async function screenSignals(read: TerminalReader, premium: boolean, question: string) {
  const [universe, states] = await Promise.all([
    premium ? read<UniverseRow>("journal_assets", { select: "symbol,asset_type,active", active: "eq.true" }) : undefined,
    read<{ symbol: string; active_signal: string }>("journal_signal_states", {
      select: "symbol,active_signal,active_strength", timeframe: "eq.swing", active_signal: "not.is.null",
      order: "active_strength.desc.nullslast,symbol.asc", limit: "1000",
    }),
  ]);
  const { crypto, idStock, usStock } = groupUniverse(universe);
  const categories = [
    { filter: /\b(kripto|crypto)\b/i, list: crypto },
    { filter: /\b(saham (?:id|indonesia)|idx|ihsg)\b/i, list: idStock },
    { filter: /\b(saham (?:as|amerika)|us stocks?|nasdaq)\b/i, list: usStock },
    { filter: /\b(valas|forex)\b/i, list: DEFAULT_FOREX_TICKERS },
    { filter: /\b(komoditas|commodit(?:y|ies))\b/i, list: DEFAULT_COMMODITY_TICKERS },
  ];
  const selected = categories.filter(({ filter }) => filter.test(question));
  const symbols = new Set((selected.length ? selected : categories).flatMap(({ list }) => list));
  const direction = question.match(/\b(long|short)\b/i)?.[1]?.toLowerCase();
  const candidates = states.filter((entry) =>
    symbols.has(entry.symbol) && (!direction || entry.active_signal === direction));
  return {
    symbols: candidates.slice(0, 3).map((entry) => entry.symbol),
    truncated: candidates.length > 3 || states.length === 1000 || universe?.length === 1000,
  };
}

// Use the same cache, provider adapters and response validation as the Terminal.
const feeds = [
  { path: "crypto-sentiment", label: "Alternative.me · DeFiLlama", handler: sentiment,
    topic: /\b(fear (?:and |& )?greed|stablecoins?|sentimen(?:t)? (?:kripto|crypto)|crypto sentiment|market pulse)\b/i,
    parse: (data: unknown) => sentimentResponseSchema.parse(data) },
  { path: "crypto-derivatives", label: "Hyperliquid", handler: derivatives,
    topic: /\b(funding(?: rate)?|open interest|perpetuals?|derivatif kripto)\b/i,
    parse: (data: unknown, symbols: string[]) => {
      const { checkedAt, items } = derivativeResponseSchema.parse(data);
      return { checkedAt, items: items.filter(({ coin }) => !symbols.length || symbols.includes(coin + "-USD")).slice(0, 10) };
    } },
  { path: "cot", label: "CFTC", handler: cot,
    topic: /\b(cot|cftc|commitments? of traders)\b/i,
    parse: (data: unknown, symbols: string[]) => {
      const { checkedAt, items } = cotResponseSchema.parse(data);
      return { checkedAt, items: items.filter(({ symbol }) => !symbols.length || symbols.includes(symbol)).slice(0, 16) };
    } },
  { path: "etf-flows", label: "TFTC · Bitcoin ETF", handler: etf,
    topic: /\betf\b.*\b(flows?|arus|btc|bitcoin)\b|\b(arus|flows?|bitcoin|btc)\b.*\betf\b/i,
    parse: (data: unknown) => {
      const { checkedAt, days } = etfFlowResponse.parse(data);
      return { checkedAt, flows: summarizeEtfFlows(days) };
    } },
];

export function marketFeeds(question: string) {
  return feeds.filter((feed) => feed.topic.test(question));
}

export async function readMarketFeeds(context: ChatContext, selected: typeof feeds, symbols: string[], signal: AbortSignal) {
  const sources: ChatSource[] = [];
  const data = await Promise.all(selected.map(async ({ path, label, handler, parse }) => {
    try {
      const url = new URL("/api/" + path, context.request.url);
      const response = await handler({ ...context, request: new Request(url, { signal }) });
      if (response.ok) {
        const values = parse(await response.json(), symbols);
        const stale = response.headers.get("X-Rabalaba-Cache") === "stale";
        sources.push({ kind: "market", label, timestamp: values.checkedAt, stale });
        return { label, stale, ...values };
      }
    } catch {
      signal.throwIfAborted();
    }
    return { label, status: "unavailable" };
  }));
  signal.throwIfAborted();
  return { data, sources };
}

type CalendarPage = Extract<PageResearchContext, { kind: "calendar" }>;
function requestedFamily(question: string) {
  return releaseFamily(question) ?? (/\bfomc\b/i.test(question) ? "fomc" : /\bgdp\b/i.test(question) ? "gdp" : null);
}

export function calendarRange(question: string, page?: CalendarPage, now = Date.now()) {
  const today = calendarDate(now);
  const date = question.match(/\b\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])\b/)?.[0];
  const offset = /\b(besok|tomorrow)\b/i.test(question) ? 1 : /\b(lusa)\b/i.test(question) ? 2 :
    /\b(kemarin|yesterday)\b/i.test(question) ? -1 : /\b(today|hari ini|malam ini)\b/i.test(question) ? 0 : null;
  if (date || offset !== null) return [date ?? calendarDate(now + offset! * 86400000)];
  if (/bulan (?:depan|berikutnya)|next month/i.test(question)) {
    const next = new Date(today.slice(0, 7) + "-01");
    next.setUTCMonth(next.getUTCMonth() + 1);
    return [next.toISOString().slice(0, 7)];
  }
  if (/bulan ini|this month/i.test(question)) return [today.slice(0, 7)];
  if (/(?:minggu|pekan) (?:depan|berikutnya)|next week/i.test(question)) return calendarWeekDates(today, 7);
  if (/minggu ini|pekan ini|this week/i.test(question) || page?.filters.timeHorizon === "this_week") return calendarWeekDates(today);
  if (page?.filters.timeHorizon === "this_month" || (!page && requestedFamily(question))) return [today.slice(0, 7)];
  return [page?.selectedDate ?? today];
}

export function selectCalendar(data: CalendarData, dates: string[], question: string, page?: CalendarPage) {
  const { events, sources } = availableCalendarData(data, Date.now());
  const family = requestedFamily(question);
  const impact = /high impact|dampak tinggi|penting|important/i.test(question) ? "high" :
    /medium impact|dampak sedang/i.test(question) ? "medium" :
    /low impact|dampak rendah/i.test(question) ? "low" : page?.filters.impact;
  const filters = page?.filters;
  const currency = question.toUpperCase().match(/\b(USD|EUR|GBP|JPY|AUD|CNY|IDR)\b/)?.[0] ?? filters?.currency?.toUpperCase();
  const matching = events.filter((event) =>
    dates.some((date) => event.date.startsWith(date)) &&
    (!family || releaseFamily(event.title) === family) &&
    (!/\bmsci\b/i.test(question) || event.source === "msci") &&
    (!currency || currency === "ALL" || getCurrencyCode(event.country) === currency) &&
    (!filters?.search || event.title.toLowerCase().includes(filters.search.toLowerCase())) &&
    (!filters?.asset || filters.asset === "all" || event.assetRelevance.some((asset) => asset === filters.asset)) &&
    (!impact || impact === "all" || event.impact === impact));
  const rows = matching.slice(0, 32).map(({ title, country, date, time, impact, source, actual, forecast, previous }) =>
    ({ title, country, date, time, impact, source, actual, forecast, previous }));
  const applied = { currency, impact, family };
  return { dates, sources, applied, rows, total: matching.length, truncated: matching.length > rows.length };
}

export async function readCalendar(context: ChatContext, question: string, page: CalendarPage | undefined, signal: AbortSignal, prior = "") {
  const dates = calendarRange(question, page);
  const months = [...new Set(dates.map((day) => day.slice(0, 7)))];
  const results = await Promise.all(months.map(async (month) => {
    const data = await fetchEconomicCalendar(month, async (source) => {
      signal.throwIfAborted();
      const url = new URL(`/api/calendar/${source}?month=${month}`, context.request.url);
      return calendarRequest({ ...context, params: { source }, request: new Request(url, { signal }) });
    });
    signal.throwIfAborted();
    return selectCalendar(data, dates.filter((date) => date.startsWith(month)), (question + " " + prior).trim(), page);
  }));
  const sources: ChatSource[] = results.flatMap((result) => result.sources.flatMap((source) =>
    source.status === "ok" && source.checkedAt ? [{
      kind: "calendar" as const, label: source.source === "fed" ? "Federal Reserve" : "Yahoo Finance",
      timestamp: source.checkedAt, stale: source.stale,
    }] : []));
  if (results.some((result) => result.rows.some((row) => row.source === "msci"))) sources.push({ kind: "calendar", label: "MSCI" });
  return { results, sources };
}

// Search the whole local catalogue, including strategies outside the visible tab.
export function findLessons(question: string) {
  const tokens = [...new Set(question.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [])]
    .filter((term) => !/^(apa|yang|dan|ini|itu|dari|untuk|dengan|jelas\w*|gimana|pola|pattern|strategi|strategy|the|how|and|what)$/.test(term));
  const words = " " + question.toLowerCase().replace(/[^a-z0-9]+/g, " ") + " ";
  const items = [id, en].flatMap(({ learn }) => Object.entries({
    ...learn.patterns.candlestick, ...learn.patterns.chart, ...learn.strategies.items,
  }).map(([key, item]) => {
    const name = "name" in item ? item.name : item.title;
    const heading = (key.replaceAll("_", " ") + " " + name).toLowerCase().split(/[^a-z0-9]+/);
    const exact = words.includes(" " + name.toLowerCase() + " ");
    const score = tokens.reduce((n, word) => n + (heading.includes(word) ? 1 : 0), exact ? 10 : 0);
    const detail = "summary" in item ? [item.summary, ...item.key_principles] :
      [item.description, "neckline_rule" in item ? item.neckline_rule : item.entry_trigger];
    return { key, score, name, detail: detail.join(" ").slice(0, 700) };
  })).filter((item) => item.score > 0).sort((a, b) => b.score - a.score);
  return items.filter((item, index) => items.findIndex((other) => item.key === other.key) === index)
    .slice(0, 4).map(({ name, detail }) => ({ name, detail }));
}
