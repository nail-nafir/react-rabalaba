import { QUOTE_FOCUS, hasChatExpression, type QuoteFocus } from "../../../src/features/chat/chat-stream";
import type { MarketResearchContext, TerminalResearchContext, PageResearchContext } from "../../../src/features/chat/terminal-context";

export const MAX_BODY_BYTES = 32 * 1024;
const MAX_MESSAGES = 20;
const MAX_MESSAGE_CHARACTERS = 2_000;
const MAX_TOTAL_CHARACTERS = 16_000;
const MAX_CONTEXT_BYTES = 24 * 1024;
const MAX_MARKET_CONTEXTS = 3;
const MAX_CONTEXT_STRING = 4_000;
const MAX_CONTEXT_DEPTH = 8;

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type ChatRequest = {
  messages: ChatMessage[];
  expressed?: boolean;
  quoteFocus?: QuoteFocus;
  previousAsset?: { symbol: string; timeframe: string };
  terminalContext?: TerminalResearchContext;
  pageContext?: PageResearchContext;
  marketContexts?: MarketResearchContext[];
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSafeContextString(value: unknown): value is string {
  if (typeof value !== "string" || value.length > MAX_CONTEXT_STRING) {
    return false;
  }
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (
      code <= 8 ||
      code === 11 ||
      code === 12 ||
      (code >= 14 && code <= 31) ||
      code === 127
    ) {
      return false;
    }
  }
  return true;
}

function isSafeContextData(value: unknown, depth = 0): boolean {
  if (value === null || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string") return isSafeContextString(value);
  if (depth >= MAX_CONTEXT_DEPTH) return false;
  if (Array.isArray(value)) {
    return (
      value.length <= 500 &&
      value.every((item) => isSafeContextData(item, depth + 1))
    );
  }
  if (!isRecord(value) || Object.keys(value).length > 80) return false;
  return Object.entries(value).every(
    ([key, item]) =>
      /^[A-Za-z0-9][A-Za-z0-9_.]*$/.test(key) &&
      // Optional fields in server-built plans (e.g. TP3) are omitted on the wire.
      (item === undefined || isSafeContextData(item, depth + 1)),
  );
}

function validTerminalContext(value: unknown): TerminalResearchContext | null {
  if (!isRecord(value)) return null;
  const allowedKeys = new Set([
    "kind",
    "capturedAt",
    "symbol",
    "name",
    "assetType",
    "price",
    "changePercent",
    "quoteTime",
    "timeframe",
    "signalStatus",
    "outlook",
    "tradingPlan",
    "overlays",
    "marketContext",
    "backtest",
    "recentCandles",
    "position",
  ]);
  if (Object.keys(value).some((key) => !allowedKeys.has(key))) return null;

  const stringFields = ["symbol", "name", "assetType", "timeframe"];
  if (value.kind !== "asset" && value.kind !== "trade") return null;
  if (
    stringFields.some((key) => !isSafeContextString(value[key])) ||
    !/^[A-Za-z0-9._^=-]{1,64}$/.test(value.symbol as string)
  )
    return null;
  if (
    typeof value.capturedAt !== "number" ||
    !Number.isFinite(value.capturedAt) ||
    typeof value.price !== "number" ||
    !Number.isFinite(value.price) ||
    typeof value.changePercent !== "number" ||
    !Number.isFinite(value.changePercent) ||
    (value.quoteTime !== null &&
      (typeof value.quoteTime !== "number" ||
        !Number.isFinite(value.quoteTime)))
  )
    return null;
  if (
    value.signalStatus !== undefined &&
    (!isSafeContextString(value.signalStatus) || value.signalStatus.length > 32)
  )
    return null;
  if (!validCandleList(value.recentCandles)) return null;

  for (const key of [
    "outlook",
    "tradingPlan",
    "overlays",
    "marketContext",
    "backtest",
    "position",
  ]) {
    if (value[key] !== undefined && !isSafeContextData(value[key])) return null;
  }

  return value as unknown as TerminalResearchContext;
}

function validCandleList(value: unknown) {
  return (
    Array.isArray(value) &&
    value.length <= 50 &&
    value.every((candle) => {
      if (
        !isRecord(candle) ||
        Object.keys(candle).length !== 6 ||
        !["open", "high", "low", "close", "volume", "timestamp"].every(
          (key) => typeof candle[key] === "number" && Number.isFinite(candle[key]),
        )
      ) return false;
      const { open, high, low, close, volume, timestamp } = candle as Record<
        string,
        number
      >;
      return (
        open > 0 &&
        close > 0 &&
        high >= Math.max(open, close) &&
        low <= Math.min(open, close) &&
        high >= low &&
        volume >= 0 &&
        timestamp > 0
      );
    })
  );
}

export function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]) {
  return Object.keys(value).every((key) => allowed.includes(key));
}

export function isOneOf(value: unknown, allowed: readonly string[]): value is string {
  return typeof value === "string" && allowed.includes(value);
}

function validCalendarEvent(
  value: unknown,
): value is Extract<PageResearchContext, { kind: "calendar" }>["events"][number] {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, ["title", "country", "date", "time", "impact", "forecast", "previous", "actual", "assetRelevance"]) ||
    !isSafeContextString(value.title) || value.title.length > 200 ||
    !isSafeContextString(value.country) || value.country.length > 48 ||
    typeof value.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.date) ||
    !isSafeContextString(value.time) || value.time.length > 40 ||
    !isOneOf(value.impact, ["high", "medium", "low"]) ||
    ["forecast", "previous", "actual"].some(
      (key) => value[key] !== undefined &&
        (!isSafeContextString(value[key]) || (value[key] as string).length > 100),
    ) ||
    !Array.isArray(value.assetRelevance) ||
    value.assetRelevance.length > 3 ||
    !value.assetRelevance.every((item) =>
      isOneOf(item, ["stocks", "crypto", "commodities"]),
    )
  ) return false;
  return true;
}

function validPageContext(value: unknown): PageResearchContext | null {
  if (!isRecord(value) || !isSafeContextData(value)) return null;

  if (value.kind === "calendar") {
    const filters = value.filters;
    if (
      !hasOnlyKeys(value, ["kind", "selectedDate", "filters", "events"]) ||
      (value.selectedDate !== null &&
        (typeof value.selectedDate !== "string" ||
          !/^\d{4}-\d{2}-\d{2}$/.test(value.selectedDate))) ||
      !isRecord(filters) ||
      !hasOnlyKeys(filters, ["impact", "currency", "asset", "timeHorizon", "search"]) ||
      !isOneOf(filters.impact, ["all", "high", "medium", "low"]) ||
      typeof filters.currency !== "string" || !/^(ALL|[A-Z]{3,5})$/.test(filters.currency) ||
      !isOneOf(filters.asset, ["all", "stocks", "crypto", "commodities"]) ||
      !isOneOf(filters.timeHorizon, ["", "today", "tomorrow", "this_week", "this_month"]) ||
      !isSafeContextString(filters.search) || filters.search.length > 120 ||
      !Array.isArray(value.events) ||
      value.events.length > 5 ||
      !value.events.every(validCalendarEvent)
    ) return null;
    return value as unknown as PageResearchContext;
  }

  if (value.kind === "calculator") {
    const numericFields = ["entry", "stopLoss", "target", "riskPercent", "riskRewardRatio", "stopPercentDistance", "targetPercentDistance", "breakevenWinrate"];
    if (
      !hasOnlyKeys(value, ["kind", "currency", "direction", ...numericFields, "isValid"]) ||
      (value.currency !== "USD" && value.currency !== "IDR") ||
      !isOneOf(value.direction, ["long", "short", "invalid"]) ||
      !numericFields.every((key) => typeof value[key] === "number" && Number.isFinite(value[key])) ||
      !["entry", "stopLoss", "target"].every((key) => Math.abs(value[key] as number) <= 1e12) ||
      typeof value.riskPercent !== "number" || value.riskPercent < 0 || value.riskPercent > 100 ||
      Math.abs(value.riskRewardRatio as number) > 1e6 ||
      Math.abs(value.stopPercentDistance as number) > 1e6 ||
      Math.abs(value.targetPercentDistance as number) > 1e6 ||
      (value.breakevenWinrate as number) < 0 ||
      (value.breakevenWinrate as number) > 100 ||
      (value.isValid === true && value.direction === "invalid") ||
      typeof value.isValid !== "boolean"
    ) return null;
    return value as unknown as PageResearchContext;
  }

  if (value.kind === "learn") {
    if (
      !hasOnlyKeys(value, ["kind", "activeTab", "category", "bias", "search", "topics"]) ||
      !isOneOf(value.activeTab, ["patterns", "strategies", "quiz"]) ||
      !isOneOf(value.category, ["all", "candlestick", "chart"]) ||
      !isOneOf(value.bias, ["all", "bullish", "bearish", "bilateral"]) ||
      !isSafeContextString(value.search) || value.search.length > 120 ||
      !Array.isArray(value.topics) ||
      value.topics.length > 5 ||
      !value.topics.every((topic) => isSafeContextString(topic) && topic.length <= 200)
    ) return null;
    return value as unknown as PageResearchContext;
  }

  return null;
}

export function validMarketContexts(value: unknown): MarketResearchContext[] | null {
  if (!Array.isArray(value) || value.length > MAX_MARKET_CONTEXTS) return null;
  const contexts: MarketResearchContext[] = [];
  for (const context of value) {
    if (
      !isRecord(context) ||
      !hasOnlyKeys(context, ["source", "currency", "symbol", "name", "assetType", "price", "changePercent", "quoteTime", "capturedAt", "stale", "timeframe", "signalStatus", "outlook", "tradingPlan", "recentCandles"]) ||
      context.source !== "Yahoo Finance" ||
      (context.currency !== undefined && (typeof context.currency !== "string" || !/^[A-Za-z]{3,6}$/.test(context.currency))) ||
      !isSafeContextString(context.symbol) ||
      !/^(crypto|us-stock|id-stock|commodity|forex)$/.test(context.assetType as string) ||
      !isSafeContextString(context.name) || context.name.length > 200 ||
      !isSafeContextString(context.timeframe) ||
      !/^(scalp|swing|position|\d+[mhd]|1d\/position)$/.test(context.timeframe as string) ||
      !/^[A-Za-z0-9._^=-]{1,64}$/.test(context.symbol as string) ||
      !["price", "changePercent", "capturedAt"].every((key) => typeof context[key] === "number" && Number.isFinite(context[key])) ||
      (context.price as number) <= 0 ||
      Math.abs(context.changePercent as number) > 1e7 ||
      (context.capturedAt as number) <= 0 ||
      (context.quoteTime !== null && (typeof context.quoteTime !== "number" || !Number.isFinite(context.quoteTime) || context.quoteTime <= 0)) ||
      typeof context.stale !== "boolean" ||
      (context.signalStatus !== undefined && (!isSafeContextString(context.signalStatus) || context.signalStatus.length > 32)) ||
      !validCandleList(context.recentCandles) ||
      (context.recentCandles as unknown[]).length < 2 ||
      ["outlook", "tradingPlan"].some((key) => context[key] !== undefined && !isSafeContextData(context[key]))
    ) return null;
    contexts.push(context as unknown as MarketResearchContext);
  }
  return contexts;
}

export function jsonError(error: string, status: number) {
  return Response.json(
    { error },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}

export async function readJson(request: Request): Promise<unknown | Response> {
  const contentType = request.headers
    .get("content-type")
    ?.split(";", 1)[0]
    .trim()
    .toLowerCase();
  if (contentType !== "application/json") {
    return jsonError("Content-Type must be application/json", 415);
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return jsonError("Request body is too large", 413);
  }
  if (!request.body) return jsonError("Request body is required", 400);

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";

  while (true) {
    const result = await reader.read();
    if (result.value) {
      bytes += result.value.byteLength;
      if (bytes > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        return jsonError("Request body is too large", 413);
      }
    }
    text += decoder.decode(result.value, { stream: !result.done });
    if (result.done) break;
  }

  try {
    return JSON.parse(text);
  } catch {
    return jsonError("Request body must be valid JSON", 400);
  }
}

function validMessages(value: unknown): ChatMessage[] | null {
  if (
    !isRecord(value) ||
    Object.keys(value).some((key) => key !== "messages")
  ) {
    return null;
  }
  if (
    !Array.isArray(value.messages) ||
    value.messages.length === 0 ||
    value.messages.length > MAX_MESSAGES
  ) {
    return null;
  }

  let characters = 0;
  const messages: ChatMessage[] = [];
  for (const valueMessage of value.messages) {
    if (
      !isRecord(valueMessage) ||
      Object.keys(valueMessage).length !== 2 ||
      (valueMessage.role !== "user" && valueMessage.role !== "assistant") ||
      typeof valueMessage.content !== "string" ||
      !valueMessage.content.trim() ||
      valueMessage.content.length > MAX_MESSAGE_CHARACTERS
    ) {
      return null;
    }
    characters += valueMessage.content.length;
    if (characters > MAX_TOTAL_CHARACTERS) return null;
    messages.push({
      role: valueMessage.role,
      content: valueMessage.content,
    });
  }

  return messages.at(-1)?.role === "user" ? messages : null;
}

export function validRequest(value: unknown): ChatRequest | null {
  if (!isRecord(value)) return null;
  if (Object.keys(value).some((key) => !["messages", "terminalContext", "pageContext", "marketContexts", "expressed", "previousAsset", "quoteFocus"].includes(key))) return null;
  if ("expressed" in value && typeof value.expressed !== "boolean") return null;
  const quoteFocus = QUOTE_FOCUS.find(focus => focus === value.quoteFocus);
  if ("quoteFocus" in value && !quoteFocus) return null;
  const prior = value.previousAsset;
  if (prior !== undefined && (!isRecord(prior) || !hasOnlyKeys(prior, ["symbol", "timeframe"]) ||
    typeof prior.symbol !== "string" || !/^[A-Za-z0-9._^=-]{1,64}$/.test(prior.symbol) ||
    typeof prior.timeframe !== "string" || !/^(scalp|swing|position|\d+[mhd]|1d\/position)$/.test(prior.timeframe))) return null;
  const messages = validMessages({ messages: value.messages });
  if (!messages) return null;
  const terminalContext = "terminalContext" in value ? validTerminalContext(value.terminalContext) : undefined;
  const pageContext = "pageContext" in value ? validPageContext(value.pageContext) : undefined;
  const marketContexts = "marketContexts" in value ? validMarketContexts(value.marketContexts) : undefined;
  if (("terminalContext" in value && !terminalContext) || ("pageContext" in value && !pageContext) || ("marketContexts" in value && !marketContexts)) return null;
  const contexts = { terminalContext, pageContext, marketContexts };
  if (new TextEncoder().encode(JSON.stringify(contexts)).byteLength > MAX_CONTEXT_BYTES) return null;
  return {
    messages,
    quoteFocus,
    expressed: value.expressed === true || messages.some((m) => m.role === "assistant" && hasChatExpression(m.content)),
    previousAsset: prior as ChatRequest["previousAsset"],
    ...(terminalContext ? { terminalContext } : {}),
    ...(pageContext ? { pageContext } : {}),
    ...(marketContexts ? { marketContexts } : {}),
  };
}

export async function authenticate(
  request: Request,
  env: Env,
): Promise<string | Response> {
  const match = request.headers
    .get("authorization")
    ?.match(/^Bearer\s+(\S+)$/i);
  const token = match?.[1];
  if (!token || token.length > 8_192) return jsonError("Unauthorized", 401);
  if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_PUBLISHABLE_KEY) {
    return jsonError("Authentication service is unavailable", 503);
  }

  let response: Response;
  try {
    response = await fetch(new URL("/auth/v1/user", env.VITE_SUPABASE_URL), {
      headers: {
        Accept: "application/json",
        apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${token}`,
      },
      signal: request.signal,
    });
  } catch {
    return jsonError("Authentication service is unavailable", 503);
  }

  if (response.status === 401 || response.status === 403) {
    return jsonError("Unauthorized", 401);
  }
  if (!response.ok)
    return jsonError("Authentication service is unavailable", 503);

  try {
    const user: unknown = await response.json();
    return isRecord(user) && typeof user.id === "string"
      ? user.id
      : jsonError("Authentication service is unavailable", 503);
  } catch {
    return jsonError("Authentication service is unavailable", 503);
  }
}
