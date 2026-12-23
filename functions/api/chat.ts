import { checkedReaction, needsCare, quoteMarker, reactionMessages, voiceFilter } from "./_shared/chat-voice";
import { authenticate, isRecord, jsonError, readJson, validMarketContexts, validRequest, type ChatRequest } from "./_shared/chat-request";
import { asksPrice, buildSystemPrompt, isEnglish, metricsRequest, modelHistory, quoteAge, tradingBehavior } from "./_shared/chat-prompt";
import { completionEvents, createInference, guardTradingAdvice, MARKET_DATA_TOOL, streamError, TRADING_METRICS_TOOL } from "./_shared/chat-inference";
import { calendarList, calendarReply, marketReply, missingQuote, quoteRequest } from "./_shared/chat-facts";
import { findLessons, marketFeeds, readAccount, readCalendar, readMarketFeeds, screenSignals, terminalReader } from "./_shared/chat-research";
import { accountTopic, calendarTopic, chartInterval, journalTopic, learningTopic, looksUnrelated, mentionedSymbols, scopedQuestion } from "./_shared/chat-scope";
import { refreshMarketContext } from "../../src/features/chat/market-context";
import type { ChatSource } from "../../src/features/chat/chat-stream";
import { formatResearchTimestamp, type MarketResearchContext } from "../../src/features/chat/terminal-context";
import { calculateToolResult, positionSizingLesson, simpleRiskReward } from "./_shared/chat-calculator";
import { comparisonTable, lookupMarketData, supportsMarketClaims } from "./chat-market-data";

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const auth = await authenticate(context.request, context.env);
  if (auth instanceof Response) return auth;

  const body = await readJson(context.request);
  if (body instanceof Response) return body;

  const chatRequest = validRequest(body);
  if (!chatRequest) return jsonError("Invalid chat payload", 400);

  const abort = new AbortController();
  const signal = AbortSignal.any([context.request.signal, abort.signal]);
  const { run, report, failure, stats, recordText } = createInference(context, signal, chatRequest.messages.at(-1)!.content);

  try {
    const userId = auth;
    const last = chatRequest.messages.at(-1)!;
    const attached = chatRequest.terminalContext;
    const question = scopedQuestion(last.content,
      Boolean(attached || chatRequest.pageContext || chatRequest.marketContexts?.length ||
        chatRequest.messages.slice(0, -1).some((m) => m.role === "user" && scopedQuestion(m.content, false))));
    const english = isEnglish(last.content);
    const missingComparison = /\b(banding\w*|compare)\b.*\b(yang tadi|sebelumnya|previous one)\b/i.test(last.content) &&
      !chatRequest.previousAsset && !chatRequest.marketContexts?.length && !mentionedSymbols(last.content).length &&
      !looksUnrelated(last.content);
    if (!question || missingComparison) {
      const replies = missingComparison
        ? english ? [chatRequest.expressed ? "Which asset should I use for the comparison?" : "Which asset did you mean? With its ticker, inshaAllah I can compare both on the same timeframe."] :
          [chatRequest.expressed
            ? "Yang tadi aset apa, bro? Sebutin simbolnya biar gue bisa bandingin."
            : "Yang tadi aset apa, bro? Kalau lo sebut simbolnya, insyaAllah gue bisa bandingin di interval yang sama."]
        : english
        ? [chatRequest.expressed ? "I can help with RabaLaba and market research. Try an asset, an indicator or the economic calendar." : "I cover RabaLaba and market research. Give me a ticker and inshaAllah I can help you read the chart."]
        : chatRequest.expressed
        ? ["Gue fokus di RabaLaba, bro. Mau balik ke chart atau kalender ekonomi?",
           "Topik itu di luar RabaLaba. Kalau soal pasar, gas.",
           "Yang bisa gue bantu di RabaLaba itu riset aset, risiko, sama cara pakai terminalnya."]
        : ["Astagfirullah, kejauhan beloknya 😭 Gue bisa bantu bedah aset atau cek agenda di RabaLaba.",
           "Gue jagain terminal, bro. Bahas pasar atau fitur RabaLaba aja, insyaAllah gue bantu."];
      const recent = chatRequest.messages.filter((item) => item.role === "assistant").slice(-2);
      const fresh = replies.filter((reply) => !recent.some((item) => item.content === reply));
      const options = fresh.length ? fresh : replies;
      const reply = options[Math.floor(Math.random() * options.length)];
      return new Response(`data: ${JSON.stringify({ response: reply })}\n\ndata: [DONE]\n\n`, {
        headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
    last.content = question;
    // Do not feed a rejected topic or a previously ignored instruction back on a follow-up.
    let accepted = false;
    chatRequest.messages = chatRequest.messages.filter((message) => {
      if (message === last) return true;
      if (message.role === "user") {
        message.content = scopedQuestion(message.content, true);
        accepted = Boolean(message.content);
        return accepted;
      }
      return accepted && !looksUnrelated(message.content);
    });
    const read = terminalReader(context, signal);
    const interval = chartInterval(question);
    const comparison = /\b((?:di)?banding\w*|compare|comparison|vs|versus|lebih kuat|stronger|mana yang)\b/i.test(question);
    const symbols = mentionedSymbols(question);
    const screening = !symbols.length && !interval &&
      /\b(sinyal|signals?|long|short)\b/i.test(question) &&
      /\b(screener|pemindai|daftar|terkuat|tertinggi|aset (?:apa|mana)|apa aja|ada (?:yang |sinyal)|list|strongest|which assets?)\b/i.test(question);
    if (!screening && comparison && symbols.length < 2) {
      const lastLookup = chatRequest.marketContexts?.length === 1 ? chatRequest.marketContexts[0]?.symbol : undefined;
      for (const symbol of [attached?.symbol, chatRequest.previousAsset?.symbol, lastLookup]) {
        if (symbol && !symbols.includes(symbol)) symbols.push(symbol);
        if (symbols.length === 2) break;
      }
    }
    const priorTurns = chatRequest.messages.slice(0, -1).filter(item => item.role === "user").map(item => item.content);
    const quote = quoteRequest(question, priorTurns);
    const requested = quote?.kind;
    const asksForQuote = Boolean(requested) || asksPrice(question) || /\b(?:sinyal(?:nya)?|signals?)\b/i.test(question);
    const activeAsset = attached ?? (chatRequest.marketContexts?.length === 1 ? chatRequest.marketContexts[0] : undefined);
    const quoteTimeOnly = /\b(kapan|jam berapa|what time|when)\b/i.test(question) && /\b(harga\w*|quote|price|data)\b/i.test(question);
    if (!screening && !symbols.length && activeAsset && !quoteTimeOnly &&
      (interval || asksForQuote || /\b(terkini|sekarang)\b/i.test(question))) {
      symbols.push(activeAsset.symbol);
    }
    const page = chatRequest.pageContext;
    // A sequence like "this week" → "tomorrow" → "and the next day?" retains the original subject.
    const priorQuestion = priorTurns.findLast(turn => scopedQuestion(turn, false)) ?? "";
    const followUp = !scopedQuestion(question, false);
    const previousCalendar = !requested && followUp && calendarTopic.test(priorQuestion) ? priorQuestion : "";
    const calendar = calendarTopic.test(question) || Boolean(previousCalendar) || (page?.kind === "calendar" && followUp && !requested);
    const simpleFact = calendar && calendarList(question) ? "calendar" :
      !calendar && !interval && !comparison && symbols.length === 1 ? requested : undefined;
    const privateSnapshot = attached?.kind === "trade" || Boolean(attached?.position);
    const journal = journalTopic.test(question) || privateSnapshot || (followUp && journalTopic.test(priorQuestion));
    const account = accountTopic.test(question) || (followUp && accountTopic.test(priorQuestion));
    const continuingLesson = learningTopic.test(priorQuestion) &&
      (followUp || /^(?:terus |jadi |lalu )?(?:yang mana|yang tadi|which one|what about)\b/i.test(question));
    const lessons = learningTopic.test(question) || page?.kind === "learn" || continuingLesson;
    const retrievalQuestion = followUp ? question + " " + priorQuestion : question;
    const feeds = marketFeeds(retrievalQuestion);
    const evidence: Record<string, unknown> = { todayWIB: formatResearchTimestamp(Date.now()) };
    const sources: ChatSource[] = [];
    const marketSources = (items: MarketResearchContext[]) => items.map((item): ChatSource => ({
      kind: "market", label: item.symbol + " · " + item.timeframe,
      timestamp: item.quoteTime ?? item.capturedAt, stale: item.stale,
    }));

    const sourceUpdate = (market: MarketResearchContext[]) => {
      const all = [...sources, ...marketSources(market)];
      const unique = new Map(all.map((item) => [item.kind + ":" + item.label, item]));
      return { sources: [...unique.values()].slice(0, 12) };
    };
    const prefetch = screening || (symbols.length > 0 && symbols.length <= 3 &&
      ((comparison && symbols.length >= 2) || Boolean(interval) || calendar || asksForQuote));
    const needsMetrics = metricsRequest.test(question);
    const expressed = Boolean(chatRequest.expressed);
    const sizingLesson = needsMetrics && !attached && !chatRequest.marketContexts?.length
      ? positionSizingLesson(question, english, expressed) : undefined;
    const calculation = sizingLesson ?? (needsMetrics ? simpleRiskReward(question, english, expressed) : undefined);
    const personal = !symbols.length && !interval && !asksForQuote && tradingBehavior.test(question);
    const withoutTools = !needsMetrics && ((quoteTimeOnly && Boolean(activeAsset) && !symbols.length) || personal || prefetch || (calendar && !symbols.length) || journal || account ||
      feeds.length > 0 || ((lessons || attached) && !symbols.length && !/\b(chart|grafik|harga|price)\b/i.test(question)));
    const start = (request: ChatRequest) => run([
      { role: "system", content: buildSystemPrompt(request, evidence) },
      ...modelHistory(request.messages),
    ], !withoutTools);
    // Preserve HTTP quota errors until the first server-side retrieval needs an SSE status.
    const initial = !calculation && !simpleFact && !withoutTools && !feeds.length && !journal && !account && !lessons && !prefetch && !calendar &&
      !attached && !page && !chatRequest.marketContexts?.length ? await start(chatRequest) : null;

    async function* events(chatRequest: ChatRequest) {
      let outcome: string | null = null;
      try {
        signal.throwIfAborted();
        const voice = { question, expressed, english, focus: chatRequest.quoteFocus };
        if (calculation) {
          if (calculation.valid) {
            yield { stage: "calculate" };
            yield { sources: [{ kind: "calculator", label: "RabaLaba" }] };
          }
          yield { stage: "answer" };
          yield { response: calculation.text };
          outcome = calculation.valid ? "calculation" : "clarify";
          yield "[DONE]";
          return;
        }
        if (simpleFact === "price" || simpleFact === "change") {
          yield { stage: "market" };
          const lookup = await lookupMarketData({ queries: symbols }, "swing", signal, read, simpleFact);
          signal.throwIfAborted();
          const market = validMarketContexts(lookup.contexts) ?? [];
          const item = market[0];
          yield { marketContexts: market };
          if (item) yield sourceUpdate(market);
          yield { stage: "answer" };
          if (!item || item.stale || !item.quoteTime || !item.currency ||
            (simpleFact === "change" && item.assetType !== "crypto" && /\b24\s*(?:jam|hours?|h)\b/i.test(question))) {
            yield { response: missingQuote(item, lookup.result.results?.[0]?.status, simpleFact === "change", voice) };
            outcome = "unavailable";
          } else {
            let reply: string | undefined;
            if (quote?.story) {
              const story = quote.story;
              const fact = marketReply(item, simpleFact === "change", { ...voice, expressed: true, focus: "lookup", plain: true });
              try {
                const call = await run(reactionMessages(story, voice.expressed, english), false, 96);
                // No part of an unverified draft or placeholder may reach the SSE client.
                const draft = yield* completionEvents(call, signal, null, false);
                if (!draft.toolCalls.length) reply = checkedReaction(draft.content, story, voice.expressed, fact);
                outcome = reply ? "reaction" : "rejected_reaction";
              } catch (error) {
                signal.throwIfAborted();
                outcome = await failure(error);
              }
              if (!reply) {
                // Never infer a risky decision from a failed draft, or joke about a loss.
                reply = marketReply(item, simpleFact === "change", {
                  ...voice, question: needsCare(story) ? story : "", plain: true,
                });
              }
            }
            signal.throwIfAborted();
            yield { response: reply ?? marketReply(item, simpleFact === "change", voice) };
            outcome ??= simpleFact;
          }
          yield "[DONE]";
          return;
        }
        const agendaForTurn = () => readCalendar(context, question, page?.kind === "calendar" ? page : undefined, signal, previousCalendar);
        if (simpleFact === "calendar") {
          yield { stage: "calendar" };
          const agenda = await agendaForTurn();
          signal.throwIfAborted();
          yield { sources: agenda.sources };
          yield { stage: "answer" };
          for (const block of calendarReply(agenda.results, voice)) yield { response: block + "\n\n" };
          outcome = agenda.sources.length ? "calendar" : "unavailable";
          yield "[DONE]";
          return;
        }
        if (journal || account || screening) {
          yield { stage: journal ? "journal" : account ? "account" : "market" };
          const result = await readAccount(read, userId, retrievalQuestion, journal, attached?.symbol).catch(() => null);
          signal.throwIfAborted();
          evidence.account = result?.data ?? { status: "unavailable" };
          if (result && (journal || account)) sources.push({ kind: journal ? "journal" : "account", label: "RabaLaba" });
          if (screening) {
            const screen = result && await screenSignals(read, result.premium, question).catch(() => null);
            signal.throwIfAborted();
            if (screen) {
              symbols.push(...screen.symbols);
              evidence.screener = { truncated: screen.truncated, preset: "swing", matches: screen.symbols.length };
              sources.push({ kind: "market", label: "RabaLaba · Swing" });
            } else evidence.screener = { status: "unavailable" };
          }
          if (privateSnapshot && !result?.premium) {
            delete chatRequest.terminalContext;
            chatRequest.messages = [last];
          }
        }
        if (chatRequest.terminalContext) {
          const asset = chatRequest.terminalContext;
          const timestamp = asset.quoteTime ?? asset.capturedAt;
          const stale = timestamp > Date.now() + 300_000 || Date.now() - timestamp > (asset.assetType === "crypto" ? 6 : 72) * 3_600_000;
          evidence.terminalStale = stale;
          sources.push({ kind: asset.kind === "trade" ? "journal" : "market", label: asset.symbol + " · " + asset.timeframe, timestamp, stale });
        }
        if (page?.kind === "calculator") sources.push({ kind: "calculator", label: page.currency });
        if (lessons) {
          yield { stage: "learn" };
          const matches = findLessons((continuingLesson ? priorQuestion : retrievalQuestion) + " " + (page?.kind === "learn" ? page.search : ""));
          evidence.lessons = matches;
          for (const item of matches.slice(0, 2)) sources.push({ kind: "learn", label: item.name });
        }

        if (feeds.length) {
          yield { stage: "market" };
          const selected = !symbols.length && attached ? [attached.symbol] : symbols;
          const pulse = await readMarketFeeds(context, feeds, selected, signal);
          evidence.marketIndicators = pulse.data;
          sources.push(...pulse.sources);
        }
        let market = screening ? [] : chatRequest.marketContexts?.map(refreshMarketContext) ?? [];
        if (prefetch && symbols.length) {
          yield { stage: "market" };
          const lookup = await lookupMarketData({ queries: symbols }, screening ? "swing" : interval ?? activeAsset?.timeframe, signal, read);
          market = validMarketContexts(lookup.contexts) ?? [];
          evidence.lookup = lookup.result;
          yield { marketContexts: market };
          if ((screening || comparison) && market.length >= 2 && market.length === symbols.length &&
            market.every((asset) => !asset.stale && (!screening || asset.signalStatus === "active"))) {
            yield sourceUpdate(market);
            evidence.comparisonTableShown = true;
            yield { response: comparisonTable(market, english) };
          }
        }
        if (calendar) {
          yield { stage: "calendar" };
          const agenda = await agendaForTurn();
          signal.throwIfAborted();
          evidence.calendar = agenda.results;
          sources.push(...agenda.sources);
          if (page?.kind === "calendar") chatRequest.pageContext = { ...page, events: [] };
          if (!agenda.sources.length) {
            const retry = chatRequest.expressed ? "" : english ? " Once the sources recover, inshaAllah I can check again." : " Kalau sumbernya pulih, insyaAllah gue bisa cek lagi.";
            yield { response: english ? "Calendar sources are unavailable. I can’t verify the agenda yet." + retry + "\n\n" :
              "Data Kalender belum bisa gue ambil. Agendanya belum bisa dipastiin." + retry + "\n\n" };
            chatRequest.expressed = true;
            if (!symbols.length && !lessons && !account && !journal && !feeds.length && !needsMetrics) {
              outcome = "unavailable";
              yield "[DONE]";
              return;
            }
            evidence.calendarFailureAlreadyShown = true;
          }
        }
        if (market.length || prefetch) chatRequest.marketContexts = market;
        if (prefetch && symbols.length && !market.length && !calendar && !lessons && !journal && !account && !feeds.length && !needsMetrics) {
          yield { response: english ? (chatRequest.expressed ? "I couldn’t verify the requested market data. Check the symbols or try again." :
            "I couldn’t verify the market data. Confirm the ticker and inshaAllah I can check again.") :
            chatRequest.expressed ? "Data pasarnya belum bisa gue verifikasi. Coba cek simbolnya atau ulangi sebentar lagi." :
            "Data pasarnya belum bisa gue verifikasi. Coba cek simbolnya dulu, insyaAllah gue bantu cari lagi." };
          outcome = "unavailable";
          yield "[DONE]";
          return;
        }
        if ((sources.length || market.length) && (!evidence.comparisonTableShown || calendar)) yield sourceUpdate(market);
        if (!initial) yield { stage: "answer" };
        const firstCall = initial ?? await start(chatRequest);
        // Tool results may supply the first usable quote after model selection.
        let applyVoice: ReturnType<typeof voiceFilter> | undefined;
        const checkBlock = (block: string) => {
          if (evidence.comparisonTableShown && !calendar) {
            // The server already emitted a table from validated prices. Never echo a second set.
            block = block.replace(/^[ \t]*\|.*\|[ \t]*\r?\n?/gm, "");
            if (!block.trim() || /^\s*(?:berikut|here is|here's).{0,40}(?:perbandingan|comparison).*:\s*$/i.test(block)) return "";
          }
          const terminal = chatRequest.terminalContext;
          const quotes = terminal && !market.some((item) => item.symbol === terminal.symbol)
            ? [...market, { ...terminal, stale: evidence.terminalStale === true }]
            : market;
          if (block.includes(quoteMarker) || looksUnrelated(block) || !supportsMarketClaims(block, quotes)) throw streamError("unavailable");
          applyVoice ??= voiceFilter(question, Boolean(chatRequest.expressed), english, quoteAge(chatRequest, evidence), chatRequest.quoteFocus);
          return applyVoice(guardTradingAdvice(block, needsMetrics, english));
        };
        const selection = yield* completionEvents(firstCall, signal, withoutTools ? checkBlock : null, !chatRequest.expressed);
        const toolCalls = selection.toolCalls;
        if (!withoutTools && !prefetch && !toolCalls.length && symbols.length && symbols.length <= 3 &&
          /\b(harga|price|sinyal|signal|chart|grafik|sekarang|now|terkini|today)\b/i.test(question) &&
          symbols.some((symbol) => !market.some((m) => m.symbol === symbol && !m.stale && (!interval || m.timeframe === interval)) &&
            (symbol !== chatRequest.terminalContext?.symbol || evidence.terminalStale || (interval && interval !== attached?.timeframe)))) {
          toolCalls.push({ name: MARKET_DATA_TOOL.function.name, id: "market", args: { queries: symbols } });
        }
        stats.toolCallCount = toolCalls.length;
        if (toolCalls.length) {
          const toolResults: unknown[] = [];
          const usedTools = new Set<string>();
          for (const toolCall of toolCalls) {
            signal.throwIfAborted();
            if (usedTools.has(toolCall.name)) {
              toolResults.push({ error: "Each available tool can be called once per turn." });
            } else if (toolCall.name === TRADING_METRICS_TOOL.function.name) {
              yield { stage: "calculate" };
              usedTools.add(toolCall.name);
              const result = calculateToolResult(toolCall.args, chatRequest.messages);
              toolResults.push(result);
              if (!result.error) sources.push({ kind: "calculator", label: "RabaLaba" });
            } else if (toolCall.name === MARKET_DATA_TOOL.function.name) {
              yield { stage: "market" };
              usedTools.add(toolCall.name);
              const args = interval && isRecord(toolCall.args) ? { ...toolCall.args, interval } : toolCall.args;
              const lookup = await lookupMarketData(args, chatRequest.terminalContext?.timeframe, signal, read);
              market = validMarketContexts(lookup.contexts) ?? [];
              chatRequest.marketContexts = market;
              yield { marketContexts: market };
              toolResults.push(lookup.contexts.length === market.length
                ? lookup.result
                : { error: "Yahoo data failed server-side market snapshot validation." });
            } else {
              toolResults.push({ error: "The requested tool is not available." });
            }
          }
          signal.throwIfAborted();
          yield sourceUpdate(market);
          yield { stage: "answer" };
          const followUpMessages: ChatCompletionMessageParam[] = [
            { role: "system", content: buildSystemPrompt(chatRequest, evidence) },
            ...modelHistory(chatRequest.messages),
            {
              role: "assistant", content: null,
              tool_calls: toolCalls.map((call) => ({
                id: call.id, type: "function",
                function: { name: call.name, arguments: JSON.stringify(call.args ?? {}) },
              })),
            },
            ...toolCalls.map((call, index) => ({
              role: "tool" as const, tool_call_id: call.id,
              content: JSON.stringify(toolResults[index]),
            })),
          ];
          const finalCall = await run(followUpMessages, false);
          const answer = yield* completionEvents(finalCall, signal, checkBlock, !chatRequest.expressed);
          if (!answer.content.trim() || answer.toolCalls.length) throw streamError("unavailable");
        } else if (!selection.content.trim()) {
          throw streamError("unavailable");
        } else if (!withoutTools) {
          yield { response: checkBlock(selection.content) };
        }
        if (stats.firstTextMs === null) throw streamError("unavailable");
        outcome = "complete";
        yield "[DONE]";
      } catch (error) {
        if (!signal.aborted) {
          const code = await failure(error);
          outcome = code;
          yield { error: { code } };
          yield "[DONE]";
        }
      } finally {
        report(outcome ?? "aborted");
      }
    }

    const iterator = events(chatRequest);
    let cancelled = false;
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        const result = await iterator.next();
        if (cancelled) return;
        if (signal.aborted || result.done) { controller.close(); return; }
        if (stats.firstTextMs === null && isRecord(result.value) && "response" in result.value && typeof result.value.response === "string" && result.value.response.trim()) {
          recordText();
        }
        controller.enqueue(encoder.encode(`data: ${typeof result.value === "string" ? result.value : JSON.stringify(result.value)}\n\n`));
      },
      async cancel(reason) {
        cancelled = true;
        abort.abort(reason);
        if (initial && !initial.stream.locked) await initial.stream.cancel(reason).catch(() => undefined);
        await iterator.return();
      },
    });
    return new Response(stream, {
      headers: {
        "Cache-Control": "no-store, no-transform",
        "Content-Type": "text/event-stream; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    const code = await failure(error);
    report(signal.aborted ? "aborted" : code);
    if (signal.aborted) return jsonError("Request was aborted", 408);
    return code === "rate"
      ? jsonError("AI quota is temporarily unavailable", 429)
      : jsonError("AI service is unavailable", 503);
  }
};
