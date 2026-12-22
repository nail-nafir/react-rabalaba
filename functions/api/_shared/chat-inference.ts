import { chatEventText, chatMarkup, hasChatExpression, readChatEvents, type ChatStreamErrorCode } from "../../../src/features/chat/chat-stream";
import { completionLimit } from "./chat-prompt";
import { claimInference, pauseInference } from "./chat-quota";
import { isRecord, MAX_BODY_BYTES } from "./chat-request";
import type { ChatContext } from "./chat-research";

const MODEL = "@cf/google/gemma-4-26b-a4b-it";
export const TRADING_METRICS_TOOL = {
  type: "function",
  function: {
    name: "calculate_trading_metrics",
    description:
      "Calculate validated entry, stop-loss, and target metrics for a long or short trade. Use only exact values from user messages or attached snapshots. Set riskBudget only when the user explicitly provides a cash risk amount in the same quote currency.",
    parameters: {
      type: "object",
      properties: {
        direction: {
          type: "string",
          enum: ["long", "short"],
          description: "Trade direction matching the provided price levels.",
        },
        entry: { type: "number", description: "Entry price, greater than zero." },
        stopLoss: { type: "number", description: "Stop-loss price, greater than zero." },
        target: { type: "number", description: "Take-profit price, greater than zero." },
        riskBudget: {
          type: "number",
          description:
            "Optional cash amount the user explicitly says they are willing to risk, in the same quote currency as the price levels.",
        },
      },
      required: ["direction", "entry", "stopLoss", "target"],
    },
  },
} as const;

export const MARKET_DATA_TOOL = {
  type: "function",
  function: {
    name: "lookup_market_data",
    description:
      "Read current Yahoo Finance quote and comparable OHLCV candle data for one to three assets when the user asks about a market, chart, or asset comparison that is not already covered by attached snapshots. Do not use for live hype or social sentiment.",
    parameters: {
      type: "object",
      properties: {
        interval: { type: "string", enum: ["5m", "15m", "30m", "1h", "4h", "1d"], description: "Chart interval only when requested, e.g. 4h. Signals retain their underlying preset." },
        queries: {
          type: "array",
          items: { type: "string" },
          minItems: 1,
          maxItems: 3,
          description: "Exact symbols or asset names relevant to the user's request.",
        },
      },
      required: ["queries"],
      additionalProperties: false,
    },
  },
} as const;

const CHAT_TOOLS = [TRADING_METRICS_TOOL, MARKET_DATA_TOOL];

function extractToolCalls(value: unknown) {
  if (!isRecord(value)) return null;
  const choice = Array.isArray(value.choices) ? value.choices[0] : null;
  const message = isRecord(choice) && isRecord(choice.message) ? choice.message : null;
  const calls = Array.isArray(value.tool_calls) && value.tool_calls.length > 0
    ? value.tool_calls
    : message && Array.isArray(message.tool_calls)
      ? message.tool_calls
      : [];
  if (calls.length > 2) return null;
  const ids = new Set<string>();
  const parsed = [];
  for (const [index, call] of calls.entries()) {
    if (!isRecord(call)) return null;
    const fn = isRecord(call.function) ? call.function : call;
    const name = typeof fn.name === "string" ? fn.name : "";
    let args: unknown = fn.arguments;
    if (typeof args === "string") {
      try {
        args = JSON.parse(args);
      } catch {
        args = null;
      }
    }
    const requestedId = typeof call.id === "string" ? call.id : "";
    let id =
      /^[A-Za-z0-9_-]{1,64}$/.test(requestedId) && !ids.has(requestedId)
        ? requestedId
        : `call_${index + 1}`;
    while (ids.has(id)) id = `call_${index + 1}_${ids.size}`;
    ids.add(id);
    parsed.push({ name, args, id });
  }
  return parsed;
}

type CompletionStats = {
  finishReason: string | null;
  usage?: Record<string, number>;
};

// Workers AI Gemma 4 26B pricing per million tokens. Missing usage isn't zero.
function estimatedNeurons(completions: CompletionStats[], calls: number) {
  if (!calls) return 0;
  if (completions.length !== calls) return null;
  let total = 0;
  for (const { usage } of completions) {
    if (usage?.prompt_tokens == null || usage.completion_tokens == null) return null;
    total += usage.prompt_tokens * 9091 + usage.completion_tokens * 27273;
  }
  return Math.round(total / 10_000) / 100;
}

// Prose can appear sentence by sentence. Keep tables, lists, code and inline markup intact.
function readyBoundary(content: string, sent: number, needsExpression: boolean) {
  const end = content.lastIndexOf("\n\n") + 2;
  if (end > sent + 1 && (content.slice(0, end).match(/^\x60\x60\x60/gm)?.length ?? 0) % 2 === 0) {
    // An opening badge or chart is not the first spoken paragraph.
    if (!sent && needsExpression && !content.slice(0, end).replace(chatMarkup, "").trim()) return sent;
    return end;
  }
  const pending = content.slice(sent);
  if (/[\x60*_|\n[\]#>]|^\s*(?:[-+]|\d+\.)\s/.test(pending)) return sent;
  // Give the first reply one more sentence for a natural reaction before using the fallback.
  for (const match of pending.matchAll(/[.!?]\s+(?=\S)/g)) {
    const length = match.index + match[0].length;
    if (sent || !needsExpression) return sent + length;
    const first = pending.slice(0, length);
    if (!/\bbismillah/i.test(first) && hasChatExpression(first)) return sent + length;
    needsExpression = false;
  }
  return sent;
}

// Filter explicit execution instructions and unjustified endorsements at sentence boundaries.
// Keep verified numbers and the rest of the model's explanation intact.
export function guardTradingAdvice(block: string, metrics: boolean, english: boolean) {
  return block.split(/(?<=[.!?])(?=\s)/).map((sentence) => {
    const text = sentence.replace(/[*_\x60]/g, "");
    if (/\b(?:jangan|belum tentu|nggak berarti|don't|do not|does not)\b/i.test(text)) return sentence;
    const space = sentence.match(/^\s*/)?.[0] ?? "";
    if (/\b(?:mending(?:an)?(?: lo)?|lo harus|sebaiknya|langsung|you should|you must)\s+(?:cut loss|beli|jual|buy|sell|entry|all[ -]?in)\s+(?:aja )?(?:sekarang|now|immediately)\b/i.test(text)) {
      return space + (english ? "Check your risk limit before deciding." : "Coba cek dulu batas rugi yang lo tetapkan sebelum ambil keputusan.");
    }
    if (/\b(?:stop loss|sl)\s+(?:itu|adalah|pasti)\s+(?:sebuah )?market order\b/i.test(text)) {
      return space + "Kalau pakai stop market, harga eksekusi bisa meleset jauh. Stop limit bisa nggak terisi.";
    }
    if (/\b(?:rugi|kerugian\w*|loss)\s+(?:lo\s+)?(?:bakal |pasti )?(?:sesuai|sebesar|persis)\b.{0,75}\b(?:awal|rencana|target|batas risiko|jarak (?:baru|stop loss|.{0,42}\b(?:sl|stop loss)))\b/i.test(text)) {
      return space + (english ? "The fill price and position size determine the actual loss." :
        "Rugi aktual tergantung harga eksekusi dan ukuran posisi. Harga eksekusi bisa meleset dari stop.");
    }
    if (/\bkalkulator\b.*\b(?:persis|pasti)\b.*\b(?:ilang|hilang|rugi|kerugian)\b/i.test(text)) {
      return space + "Di Kalkulator lo bisa simulasiin risikonya pakai beberapa asumsi harga keluar.";
    }
    if (metrics && !/\d/.test(text) &&
      /\b(?:rasio(?:nya)?|rr|setup(?:nya)?|risk reward)\b.{0,40}\b(?:oke|bagus|mantap|layak|worth it|good trade|worth taking)\b/i.test(text)) {
      return space + (english ? "The ratio alone cannot establish an edge." : "Dari rasio aja kita belum tahu peluang menangnya.");
    }
    return sentence;
  }).join("");
}

export function streamError(code: ChatStreamErrorCode) {
  return Object.assign(new Error("Chat generation failed"), { code });
}

export async function* completionEvents(
  { stream, stats }: { stream: ReadableStream<Uint8Array>; stats: CompletionStats },
  signal: AbortSignal,
  publish: ((block: string) => string) | null,
  needsExpression: boolean,
) {
  let content = "";
  let sent = 0;
  let finished = false;
  const fragments = new Map<number, { id: string; function: { name: string; arguments: string } }>();
  for await (const event of readChatEvents(stream, signal)) {
    if (event === "[DONE]") { finished = true; break; }
    if (!isRecord(event)) continue;
    if (event.error) throw event.error;
    if (isRecord(event.usage)) {
      const details = event.usage.completion_tokens_details;
      stats.usage = Object.fromEntries(Object.entries({
        prompt_tokens: event.usage.prompt_tokens,
        completion_tokens: event.usage.completion_tokens,
        total_tokens: event.usage.total_tokens,
        reasoning_tokens: isRecord(details) ? details.reasoning_tokens : undefined,
      }).filter((entry): entry is [string, number] => typeof entry[1] === "number" && Number.isFinite(entry[1])));
    }
    const choice = Array.isArray(event.choices) ? event.choices[0] : null;
    const delta = isRecord(choice) && isRecord(choice.delta) ? choice.delta : event;
    if (isRecord(choice) && typeof choice.finish_reason === "string") {
      stats.finishReason = choice.finish_reason;
    }
    if (Array.isArray(delta.tool_calls)) {
      for (const [ordinal, call] of delta.tool_calls.entries()) {
        if (!isRecord(call)) throw streamError("unavailable");
        const index = call.index ?? ordinal;
        if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= CHAT_TOOLS.length) {
          throw streamError("unavailable");
        }
        const fn = isRecord(call.function) ? call.function : call;
        const current = fragments.get(index) ?? { id: "", function: { name: "", arguments: "" } };
        if (typeof call.id === "string") current.id = call.id;
        if (typeof fn.name === "string") current.function.name += fn.name;
        if (typeof fn.arguments === "string") current.function.arguments += fn.arguments;
        else if (isRecord(fn.arguments)) current.function.arguments += JSON.stringify(fn.arguments);
        if (current.id.length > 64 || current.function.name.length > 100 || current.function.arguments.length > MAX_BODY_BYTES) {
          throw streamError("unavailable");
        }
        fragments.set(index, current);
      }
    }
    const text = chatEventText(event);
    if (text) {
      content += text;
      if (content.length > 32_768) throw streamError("unavailable");
      // Gemma can emit an internal channel as plain deltas even with thinking off.
      // Buffer a split channel until it closes, before releasing any sentences.
      if (content.includes("<|channel>")) {
        content = content.replace(/<\|channel>[\s\S]*?<channel\|>/g, "");
        if (content.includes("<|channel>")) continue;
      }
      // Hold tool-selection drafts until the tool decision is final.
      const end = publish && !fragments.size ? readyBoundary(content, sent, needsExpression) : sent;
      if (publish && end > sent) {
        const response = publish(content.slice(sent, end));
        if (response) yield { response };
        sent = end;
      }
    }
  }
  signal.throwIfAborted();
  if (!finished || stats.finishReason === "length" || content.includes("<|channel>")) throw streamError("incomplete");
  if (stats.finishReason === "content_filter") throw streamError("unavailable");
  const toolCalls = extractToolCalls({ tool_calls: [...fragments].sort(([a], [b]) => a - b).map(([, call]) => call) });
  if (!toolCalls || (stats.finishReason === "tool_calls" && !toolCalls.length)) {
    throw streamError("unavailable");
  }
  if (publish && !toolCalls.length && content.length > sent) {
    const response = publish(content.slice(sent));
    if (response) yield { response };
  }
  return { content, toolCalls };
}

function inferenceErrorCode(error: unknown): ChatStreamErrorCode {
  const details = errorDetails(error);
  // Workers AI also returns HTTP 429 when the model is temporarily at capacity.
  if (details.code === "3040" || /\b3040\b/.test(details.message)) return "unavailable";
  if (details.status === 429 || /^(rate|3036|4006)$/.test(details.code) || /\b(?:3036|4006)\b/.test(details.message)) return "rate";
  return details.code === "incomplete" ? "incomplete" : "unavailable";
}

function errorDetails(error: unknown) {
  if (!isRecord(error)) {
    return { code: "", status: 0, message: String(error) };
  }
  return {
    code:
      typeof error.code === "number" || typeof error.code === "string"
        ? String(error.code)
        : "",
    status: typeof error.status === "number" ? error.status : 0,
    message: typeof error.message === "string" ? error.message : "",
  };
}

export function createInference(context: ChatContext, signal: AbortSignal, question: string) {
  const startedAt = performance.now();
  const stats = { firstTextMs: null as number | null, toolCallCount: 0 };
  let modelCalls = 0;
  let lastCallAt = 0;
  let quota: "limited" | "exhausted" | undefined;
  const completions: CompletionStats[] = [];
  const report = (outcome: string) => console.info(JSON.stringify({
    event: "chat_inference",
    model: modelCalls ? MODEL : null,
    modelCalls,
    quota,
    estimatedNeurons: estimatedNeurons(completions, modelCalls),
    thinking: false,
    outcome,
    ...stats,
    durationMs: Math.round(performance.now() - startedAt),
    completions,
  }));
  const inferenceOptions = {
    temperature: 0.65,
    chat_template_kwargs: { enable_thinking: false },
    store: false,
    stream: true as const,
    stream_options: { include_usage: true },
  };
  const failure = async (error: unknown) => {
    const { code, message } = errorDetails(error);
    if (lastCallAt && !signal.aborted && (code === "4006" || /\b4006\b/.test(message))) {
      quota = "exhausted";
      await pauseInference(context, lastCallAt);
    }
    return inferenceErrorCode(error);
  };
  const run = async (messages: ChatCompletionMessageParam[], withTools: boolean, limit = completionLimit(question)) => {
    signal.throwIfAborted();
    const claim = await claimInference(context, signal);
    if (claim !== "allowed") {
      quota = claim;
      throw streamError("rate");
    }
    signal.throwIfAborted();
    lastCallAt = Date.now();
    modelCalls++;
    const completion: CompletionStats = { finishReason: null };
    completions.push(completion);
    const stream = await context.env.AI.run(MODEL, {
      messages,
      ...inferenceOptions,
      max_completion_tokens: limit,
      ...(withTools ? { tool_choice: "auto" as const, tools: CHAT_TOOLS } : {}),
    }, { signal, tags: ["rabalaba:chat"] });
    return { stream, stats: completion };
  };
  const recordText = () => { stats.firstTextMs ??= Math.round(performance.now() - startedAt); };
  return { run, report, failure, stats, recordText };
}
