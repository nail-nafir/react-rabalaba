import type {
  MarketResearchContext,
  PageResearchContext,
  TerminalResearchContext,
} from "./terminal-context";

export type ChatRole = "user" | "assistant";
export type ChatStreamErrorCode = "rate" | "unavailable" | "incomplete";

export const CHAT_STAGES = ["market", "calendar", "learn", "journal", "account", "calculate", "answer"] as const;
export type ChatStage = typeof CHAT_STAGES[number];
export type ChatSource = {
  kind: "market" | "calendar" | "learn" | "journal" | "account" | "calculator";
  label: string;
  timestamp?: number;
  stale?: boolean;
};
export type ChatUpdate = { stage: ChatStage } | { sources: ChatSource[] };

export type ChatMessage = {
  sources?: ChatSource[];
  interrupted?: "stopped" | "incomplete";
  id: string;
  role: ChatRole;
  content: string;
  terminalContext?: TerminalResearchContext | null;
  pageContext?: PageResearchContext | null;
  marketContexts?: MarketResearchContext[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function chatEventText(value: unknown): string {
  if (!isRecord(value)) return "";
  if (typeof value.response === "string") return value.response;

  const choice = Array.isArray(value.choices) ? value.choices[0] : null;
  if (!isRecord(choice) || !isRecord(choice.delta)) return "";
  return typeof choice.delta.content === "string" ? choice.delta.content : "";
}

function parseEvent(frame: string): unknown {
  const data = frame
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).replace(/^ /, ""))
    .join("\n");

  if (!data) return undefined;
  return data === "[DONE]" ? data : JSON.parse(data);
}

export async function* readChatEvents(
  stream: ReadableStream<Uint8Array>,
  signal?: AbortSignal,
) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const cancel = () => { void reader.cancel(signal?.reason).catch(() => undefined); };
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    while (true) {
      signal?.throwIfAborted();
      const result = await reader.read();
      signal?.throwIfAborted();
      buffer += decoder.decode(result.value, { stream: !result.done });

      let separator = /\r?\n\r?\n/.exec(buffer);
      while (separator) {
        if (separator.index > 256 * 1024) throw new Error("Chat event is too large");
        const value = parseEvent(buffer.slice(0, separator.index));
        buffer = buffer.slice(separator.index + separator[0].length);
        if (value !== undefined) yield value;
        if (value === "[DONE]") return;
        separator = /\r?\n\r?\n/.exec(buffer);
      }

      if (buffer.length > 256 * 1024) throw new Error("Chat event is too large");
      if (result.done) break;
    }

    if (buffer.trim()) {
      const value = parseEvent(buffer);
      if (value !== undefined) yield value;
    }
  } finally {
    signal?.removeEventListener("abort", cancel);
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

function incompleteStream() {
  return Object.assign(new Error("Chat stream ended early"), { code: "incomplete" });
}

export async function readChatStream(
  stream: ReadableStream<Uint8Array>,
  onText: (text: string) => void,
  onMarketContexts?: (contexts: MarketResearchContext[]) => void,
  signal?: AbortSignal,
  onUpdate?: (update: ChatUpdate) => void,
) {
  let hasText = false;
  for await (const value of readChatEvents(stream, signal)) {
    if (value === "[DONE]") {
      if (hasText) return;
      break;
    }
    if (!isRecord(value)) continue;
    if (value.error) {
      const code = isRecord(value.error) ? value.error.code : "unavailable";
      throw Object.assign(new Error("Chat stream failed"), { code });
    }
    if (Array.isArray(value.marketContexts) && value.marketContexts.length <= 3) {
      onMarketContexts?.(value.marketContexts as MarketResearchContext[]);
    }
    if (CHAT_STAGES.some((stage) => stage === value.stage)) {
      onUpdate?.({ stage: value.stage as ChatStage });
    }
    if (Array.isArray(value.sources) && value.sources.length <= 12 &&
      value.sources.every((source) => isRecord(source) && typeof source.label === "string" &&
        ["market", "calendar", "learn", "journal", "account", "calculator"].includes(String(source.kind)))) {
      onUpdate?.({ sources: value.sources as ChatSource[] });
    }
    const text = chatEventText(value);
    if (text.trim()) hasText = true;
    if (text) onText(text);
  }
  throw incompleteStream();
}

function requestMessages(messages: ChatMessage[]) {
  const selected: Array<{ role: ChatRole; content: string }> = [];
  let characters = 0;

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (selected.length === 20) break;
    if (!message.content || message.interrupted) continue;
    // Retain private replies locally. Re-check permissions and fetch fresh records for follow-ups.
    if (message.role === "assistant" && (message.terminalContext?.position ||
      message.sources?.some((source) => source.kind === "journal" || source.kind === "account"))) continue;

    const content = message.content.slice(0, 2_000);
    if (characters + content.length > 16_000) break;
    selected.unshift({ role: message.role, content });
    characters += content.length;
  }

  if (selected[0]?.role === "assistant") selected.shift();
  return selected;
}

const encoder = new TextEncoder();
const bytes = (value: unknown) => encoder.encode(JSON.stringify(value)).byteLength;

// Only actual conversation counts. A chart label, code sample or sign-off is not a spoken expression.
export const chatExpression = /\b(?:astag[fh]*firullah\w*|alhamdu\s*lillah|ma(?:sya|sha)\s*allah|in(?:sya|sha)\s*allah|subhanallah|bismillah\w*|assala+mu[’' ]?alaikum|afwan|wa[’' ]?alaikum\s*(?:[au]s[ -]?)?salam|(?:semoga|may)\s+allah|wallahu\s+a[’']?lam|god willing)\b/i;

export const chatMarkup = /(\x60\x60\x60[\s\S]*?\x60\x60\x60|\x60[^\x60\n]*\x60|^[ \t]*\|.*$)/gm;

export function hasChatExpression(text: string) {
  const prose = text.replace(chatMarkup, (part) => /^\x60[^\x60]/.test(part) ? "value" : "");
  return prose.split(/[.!?\n]/).some((sentence) => {
    const match = chatExpression.exec(sentence);
    return match && (/^(?:wa.*salam|assala+mu.*alaikum)$/i.test(match[0]) || /[\p{L}\d]/u.test(sentence.slice(match.index + match[0].length)));
  });
}

export const QUOTE_FOCUS = ["asset", "time", "lookup", "reference", "found"] as const;
export type QuoteFocus = typeof QUOTE_FOCUS[number];

// Only used by the browser for short factual replies. Never retain a
// message, ticker or user identifier, or persist anything across page loads.
const recentFocus: QuoteFocus[] = [];
function nextQuoteFocus() {
  const choices = QUOTE_FOCUS.filter(focus => !recentFocus.includes(focus));
  const focus = choices[Math.floor(Math.random() * choices.length)]!;
  recentFocus.unshift(focus);
  if (recentFocus.length > 3) recentFocus.pop();
  return focus;
}

export function chatPayload(messages: ChatMessage[]) {
  const turn = messages.findLast((message) => message.role === "user");
  const prior = messages.findLast((message) => message.role === "user" && message !== turn &&
    message.terminalContext && message.terminalContext.symbol !== turn?.terminalContext?.symbol)?.terminalContext;
  const expressed = messages.some((message) => message.role === "assistant" && !message.interrupted &&
    hasChatExpression(message.content));
  const contexts = {
    ...(turn?.terminalContext ? { terminalContext: { ...turn.terminalContext } } : {}),
    ...(turn?.pageContext ? { pageContext: turn.pageContext } : {}),
    ...(turn?.marketContexts?.length ? { marketContexts: turn.marketContexts.map((item) => ({ ...item })) } : {}),
  };
  // Keep full series in the UI. Fit evidence to the wire budget before trimming older dialogue.
  const series = [...(contexts.marketContexts ?? []), ...(contexts.terminalContext ? [contexts.terminalContext] : [])];
  const payload = {
    ...contexts,
    ...(expressed && { expressed }),
    ...(turn && /\b(?:harga(?:nya)?|berapa|brp|kurs|prices?|quotes?|persen|perubahan|change|naik|turun|kalender|calendar|agenda|jadwal|events?|rilis|besok|tomorrow|cpi|fomc|nfp)\b/i.test(turn.content)
      ? { quoteFocus: nextQuoteFocus() } : {}),
    ...(prior && turn?.terminalContext && { previousAsset: { symbol: prior.symbol, timeframe: prior.timeframe } }),
    messages: requestMessages(messages),
  };
  for (const count of [32, 16, 8, 2]) {
    if (bytes(contexts) <= 24_576 && bytes(payload) <= 32_768) break;
    for (const item of series) item.recentCandles = item.recentCandles.slice(-count);
  }
  while (contexts.marketContexts?.length && bytes(contexts) > 24_576) contexts.marketContexts.pop();
  const active = contexts.terminalContext;
  if (active && bytes(contexts) > 24_576) {
    active.overlays = {};
    active.marketContext = {};
    active.backtest = null;
  }
  if (active && bytes(contexts) > 24_576) active.outlook = null;
  while (payload.messages.length > 1 && bytes(payload) > 32_768) {
    payload.messages.shift();
    if (payload.messages[0]?.role === "assistant") payload.messages.shift();
  }
  while (payload.marketContexts?.length && bytes(payload) > 32_768) payload.marketContexts.pop();
  return payload;
}

// The server checks whole sentences and Markdown blocks. Reveal their prose
// progressively, keeping tables, code (including charts), badges and links intact.
function revealSteps(text: string): string[] {
  const markup = /(```[\s\S]*?```|^[ \t]*\|.*(?:\r?\n[ \t]*\|.*)*|`[^`\n]*`|\*\*[^*\n]+\*\*|\[[^\]\n]*\]\([^)\n]*\))/gm;
  const steps: string[] = [];
  let prefix = "";
  for (const [index, part] of text.split(markup).entries()) {
    const words = index % 2 ? [part] : part.match(/\s+|\S+/g) ?? [];
    for (const word of words) {
      if (!word.trim() || /^(?:[-*+>]|#{1,6}|\d+\.)$/.test(word)) {
        prefix += word;
      } else {
        steps.push(prefix + word);
        prefix = "";
      }
    }
  }
  if (prefix) {
    if (steps.length) steps[steps.length - 1] += prefix;
    else steps.push(prefix);
  }
  return steps;
}

export async function streamChat(
  messages: ChatMessage[],
  accessToken: string,
  onText: (text: string) => void,
  signal: AbortSignal,
  onMarketContexts?: (contexts: MarketResearchContext[]) => void,
  onUpdate?: (update: ChatUpdate) => void,
  shouldAnimate = () => true,
) {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: {
      Accept: "text/event-stream",
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(chatPayload(messages)),
    signal,
  });

  if (!response.ok) {
    let message = "Chat request failed";
    try {
      const payload: unknown = await response.json();
      if (isRecord(payload) && typeof payload.error === "string") {
        message = payload.error;
      }
    } catch {
      // The status is enough for the localized UI error.
    }
    throw Object.assign(new Error(message), { status: response.status });
  }

  if (!response.body) throw incompleteStream();
  // Keep reading SSE while animating. Source updates, errors and Stop must
  // never have to wait for a long paragraph to finish painting.
  const pending: string[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let drained: (() => void) | undefined;
  let batch = 1;

  function reveal() {
    timer = undefined;
    if (signal.aborted || !pending.length) return;
    const count = shouldAnimate() ? batch : pending.length;
    onText(pending.splice(0, count).join(""));
    if (drained && !pending.length) drained();
    else timer = setTimeout(reveal, 40);
  }

  function enqueue(text: string) {
    if (signal.aborted) return;
    if (!pending.length && !shouldAnimate()) {
      onText(text);
      return;
    }
    for (const step of revealSteps(text)) pending.push(step);
    // Limit extra playback time to about 2.4 seconds even for a large burst.
    batch = Math.ceil(pending.length / 60);
    if (timer === undefined) reveal();
  }

  try {
    await readChatStream(response.body, enqueue, onMarketContexts, signal, onUpdate);
    if (pending.length && !signal.aborted) {
      await new Promise<void>((resolve) => {
        drained = () => resolve();
        signal.addEventListener("abort", drained, { once: true });
      });
    }
  } catch (error) {
    // A network reset or a cut JSON frame can reject the reader instead of ending it.
    if (!signal.aborted && (error instanceof TypeError || error instanceof SyntaxError)) throw incompleteStream();
    throw error;
  } finally {
    clearTimeout(timer);
    if (drained) signal.removeEventListener("abort", drained);
    // An interrupted stream can still contain verified text. Stop discards it.
    if (!signal.aborted && pending.length) onText(pending.join(""));
  }
}
