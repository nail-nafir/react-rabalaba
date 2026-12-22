import { getCurrencyCode } from "../../../src/lib/country";
import { formatResearchTimestamp, type MarketResearchContext } from "../../../src/features/chat/terminal-context";
import { QUOTE_FOCUS, type QuoteFocus } from "../../../src/features/chat/chat-stream";
import type { readCalendar } from "./chat-research";
import { accountTopic, calendarTopic, journalTopic, learningTopic, looksUnrelated, mentionedSymbols } from "./chat-scope";
import { userSalam, voiceFilter } from "./chat-voice";

// Only take over questions we can answer in full. Unrecognized modifiers stay with Gemma.
const conversation = /\b(?:assala+mu[’' ]?alaikum|sensei|halo|hai|hey|btw|bro|bre|cuy|dong|nih|ya|aja|doang|sih|deh|tolong|bantu|bantuin|boleh|bisa|minta|gue|gw|lo|lu|cek|cekin|kasih|lihat|tampilin|tampilkan|singkat|jawab|please|can|you|check|show|give|me|just|only|briefly|the|what['’]?s?|is|are|how|kalau|kalo|terus|dan|and|buat|untuk|for|di|in|on)\b/gi;
function subject(question: string) {
  return question.toLowerCase().replace(conversation, " ")
    .replace(/\b(?:(?:wk){2,}w?|(?:ha){2,}|bang|makasih)\b|\p{Extended_Pictographic}\uFE0F?/gu, " ")
    .replace(/[?!:,\s]+|\.(?!\w)/g, " ").trim();
}

export function marketFact(question: string, previous: string[] = []): "price" | "change" | undefined {
  const text = subject(question.replace(/\bADA\b(?!-USD)/g, "CARDANO")).replace(/\bchart(?:nya)? (?:nge-?freeze|macet|error|blank|loading|udah kebuka lagi)\b/g, "")
    .replace(/\bterakhirnya\b/g, "terakhir").replace(/\b(?:butuh|perlu|mau) (?=patokan|acuan|catatan|rekap)/g, "");
  if (previous.length && /^[\w.^=/-]+$/.test(text) && mentionedSymbols(text).length === 1) {
    return quoteRequest(previous.at(-1)!, previous.slice(0, -1))?.kind;
  }
  if (/\bhari\b(?! ini)/.test(text)) return;
  const change = /\b(?:persen|percent(?:age)?|perubahan(?:nya)?|change|naik|turun)\b|%/.test(text);
  if (!change && /\b24\s*(?:jam|hours?|h)\b/.test(text)) return;
  if (!change && !/\b(?:harga(?:nya)?|kurs|brp|berapa|prices?|quotes?|much)\b/.test(text) &&
    !/^cek\s+[a-z]{3}\/[a-z]{3}\b/i.test(question)) return;
  const rest = text.replace(/\b(?:harga(?:nya)?|kurs|brp|berapa|sekarang|skrg|saat|ini|hari|aset|saham|koin|terkini|terakhir|terbaru|prices?|quotes?|of|much|current|latest|today|now|right|persen|percent(?:age)?|perubahan(?:nya)?|change|naik|turun|atau|dalam|24\s*(?:jam|hours?|h)|masih|kebaca|nggak|gak|ga|macet|blank|error|udah|lagi|kebuka|muncul|patokan|catatan|acuan|referensi|rekap)\b|[%$]/g, " ");
  if (rest.trim().split(/\s+/).some(word => word && (!/^[\w.^=/-]+$/.test(word) || !mentionedSymbols(word).length))) return;
  return change ? "change" : "price";
}

type QuoteRequest = { kind: "price" | "change"; story?: string };

// A personal aside can come before or after a complete price question.
// Don't divert a second task, explanation or request for analysis to the short route.
export function quoteRequest(question: string, previous: string[] = []): QuoteRequest | undefined {
  const direct = marketFact(question, previous);
  if (direct) return { kind: direct };
  if (question.length > 400 || looksUnrelated(question) ||
    [accountTopic, journalTopic, calendarTopic, learningTopic].some(topic => topic.test(question)) ||
    /\b(?:why|when|should|explain|advice|compare|kenapa|kok|gimana|kapan|bagaimana|apa(?:kah)?|aman|safe|boleh|jelas\w*|anal\w*|bedah|sinyal\w*|signals?|prediksi|chart|grafik|target|support|resistance|banding\w*|hitung\w*|risiko\w*|risk|rr|setup|saran|harus|mending|worth|beli|jual|buy|sell|posisi|position|buatkan|bikin\w*|tulis\w*|tunjuk\w*|cerita\w*|kasih|sarankan|tolong jelaskan|write|tell|show me how|help me|can i|could|prompt|password|token)\b/i.test(question)) return;
  if (!/\b(?:fomo|all[ -]?in|rugi|merugi|boncos|takut|deg[- ]?degan|cemas|panik|nyesek|stress?|gemeter\w*|ketar-ketir|nyangkut|nekat|kapok|kalap|apes|lega|loss|lost|scared|anxious|panick\w*|panic)\b/i.test(question)) return;
  let parts = question.split(/[?!,;\n]+|\.(?=\s)/).map(part => part.trim()).filter(Boolean);
  if (parts.length === 1) {
    parts = question.split(/\s+(?=(?:gue|gua|gw|aku|saya|i|harga(?:nya)?)\b)/i);
  }
  if (parts.length < 2 || parts.length > 6) return;
  for (const [i, part] of parts.entries()) {
    const story = parts.filter((_, j) => i !== j).join(" ");
    if (mentionedSymbols(story).length ||
      !/\b(?:gue|gua|gw|aku|saya|i|me|my|lagi panik|fomo nih|baru rugi)\b/i.test(story) ||
      /\b(?:harga\w*|brp|berapa|sekarang|prices?|quotes?|change|persen|naik|turun|jam|hari|kemarin|besok|today|tomorrow)\b|[%@<>{}[\]\x60]|https?:|[0-9]{5}/i.test(story)) continue;
    const kind = marketFact(part, previous);
    if (kind) return { kind, story };
  }
}

export function calendarList(question: string) {
  if (/\b(?:what(?:'s| is)|apa itu) (?:cpi|nfp|fomc|msci|pce|ppi|gdp|jolts)\b/i.test(question)) return false;
  if (/\bdampak\b(?! (?:tinggi|sedang|rendah)\b)|\bwhat (?:is the )?impact\b/i.test(question)) return false;
  if (/\bberapa\b/i.test(question) && !/\b(?:jam berapa|berapa (?:agenda|event|rilis))\b/i.test(question)) return false;
  // Multiple filters of the same kind need interpretation, not just the first match.
  for (const terms of [/\b(?:usd|eur|gbp|jpy|aud|cny|idr)\b/gi, /\b(?:cpi|nfp|fomc|msci|pce|ppi|gdp|jolts)\b/gi,
    /\b(?:tinggi|sedang|rendah|high|medium|low)\b/gi,
    /\b(?:besok|lusa|kemarin|hari ini|minggu|pekan|bulan|week|month|tomorrow|yesterday|today|\d{4}-\d\d-\d\d)\b/gi]) {
    if ((question.match(terms)?.length ?? 0) > 1) return false;
  }
  const rest = subject(question)
    .replace(/\b\d{4}-\d\d-\d\d\b/g, "")
    .replace(/\b(?:kalender|ekonomi|agenda|jadwal|daftar|event[s]?|rilis|kapan|ada|nggak|gak|ga|apa|saja|yang|jam|berapa|hari|ini|besok|lusa|kemarin|minggu|pekan|depan|berikutnya|bulan|berdampak|dampak|tinggi|rendah|sedang|penting|tabel|usd|eur|gbp|jpy|aud|cny|idr|cpi|nfp|fomc|msci|pce|ppi|gdp|jolts|calendar|economic|list|releases?|when|any|there|time|today['’]?s?|tomorrow|yesterday|this|next|week|month|important|high|medium|low|impact|table)\b/g, "");
  return !rest.trim();
}

function quoteFact(quote: MarketResearchContext, english: boolean) {
  const value = new Intl.NumberFormat(english ? "en-US" : "id-ID", { maximumSignificantDigits: 15 }).format(quote.price);
  const symbol = "\x60" + quote.symbol + "\x60";
  const amount = quote.currency + " " + value;
  const time = formatResearchTimestamp(quote.quoteTime);
  return { symbol, amount, time };
}

type Voice = { question: string; expressed: boolean; english: boolean; focus?: QuoteFocus; plain?: boolean };

function randomFocus() {
  return QUOTE_FOCUS[Math.floor(Math.random() * QUOTE_FOCUS.length)]!;
}

function missingFact(message: string, { question, expressed }: Voice) {
  if (expressed) return message;
  if (userSalam.test(question)) return "Waalaikumsalam. " + message;
  return "Afwan, " + (message.startsWith("I ") ? message : message[0]!.toLowerCase() + message.slice(1));
}

export function missingQuote(item: MarketResearchContext | undefined, status: string | undefined, change: boolean, voice: Voice) {
  const { english } = voice;
  if (item?.stale && item.quoteTime) {
    const time = formatResearchTimestamp(item.quoteTime);
    return missingFact(english ? "I only have data from " + time + ". I can’t verify a fresh quote." :
      "Data terakhir gue dari " + time + ". Angka terbarunya belum bisa gue pastiin.", voice);
  }
  if (status === "no_baseline") {
    return missingFact(english ? "I need a reference price to verify the percentage change." :
      "Harga pembandingnya nggak ada, jadi gue belum bisa hitung persentasenya.", voice);
  }
  if (change && item && item.assetType !== "crypto") {
    return missingFact(english ? "I only have the change from the previous session close for this asset." :
      "Gerak 24 jamnya belum bisa gue pastiin. Patokan aset ini penutupan sesi lalu.", voice);
  }
  return missingFact(english ? "I can’t verify a fresh quote." : "Harga terbarunya belum bisa gue pastiin.", voice);
}

export function marketReply(item: MarketResearchContext, change: boolean, { question, expressed, english, focus = randomFocus(), plain }: Voice) {
  const day = (ms: number) => Math.floor((ms + 7 * 3600_000) / 86_400_000);
  const earlier = day(item.quoteTime!) < day(Date.now());
  const parts = quoteFact(item, english);
  if (change) {
    const move = item.changePercent;
    const direction = move === 0 ? (english ? "flat" : "tetap") :
      move > 0 ? (english ? "up" : "naik") : (english ? "down" : "turun");
    const percent = new Intl.NumberFormat(english ? "en-US" : "id-ID", {
      maximumFractionDigits: Math.abs(move) < 0.01 ? 8 : 2,
    }).format(Math.abs(move));
    const period = item.assetType === "crypto" ? (english ? "over 24h" : "dalam 24 jam") :
      (english ? "from the previous close" : "dari penutupan sesi lalu");
    const correction = !english && ((move < 0 && /\bnaik\b/i.test(question)) || (move > 0 && /\bturun\b/i.test(question))) &&
      !/\batau\b/i.test(question) ? "malah " : "";
    parts.amount = correction + direction + " " + percent + "% " + period + " (" + parts.amount + ")";
  }
  const { symbol, amount, time } = parts;
  const stamp = (english ? "as of " : "per ") + time;
  const line = symbol + " " + amount + " " + stamp + ".";
  if (earlier) {
    const prefix = expressed ? "" : userSalam.test(question) ? "Waalaikumsalam. " : "Afwan, ";
    const last = english ? "Last available quote" : "Terakhir yang kebaca di gue";
    const label = prefix === "Afwan, " ? last.toLowerCase() : last;
    if (focus === "time") return prefix + label + " " + time + ". " + symbol + " " + amount + ".";
    return prefix + label + " · " + line;
  }
  if (change && !plain && !english && !userSalam.test(question) && amount.startsWith("malah ") && /(?:wk){2}|haha|😂/i.test(question)) {
    const guess = item.changePercent < 0 ? "Naik?" : "Turun?";
    return (expressed ? "Kebalik, bro WKWKWK. " : guess + " Astagfirullah, kebalik bro WKWKWK. ") + line;
  }
  if (expressed) {
    if (focus === "time") return (english ? "As of " : "Per ") + time + ", " + symbol + " " + amount + ".";
    if (focus === "found") return (english ? "Here you go. " : "Nih, ") + line;
    if (focus === "reference") return [symbol, amount, time].join(" · ");
    if (focus === "asset" && !english) return "Kalau " + symbol + ", " + amount + " " + stamp + ".";
    return line;
  }
  return voiceFilter(question, false, english, "today", focus)(line, { symbol, amount, time });
}

type Agenda = Awaited<ReturnType<typeof readCalendar>>["results"];
const impacts = { high: "tinggi", medium: "sedang", low: "rendah" };

export function calendarReply(results: Agenda, voice: Voice) {
  const { question, expressed, english, focus = randomFocus() } = voice;
  if (!results.some(result => result.sources.some(source => source.status === "ok"))) {
    return [missingFact(english ? "I can’t verify the calendar yet." : "Sumber kalender belum bisa gue akses, jadi jadwalnya belum bisa dipastiin.", voice)];
  }
  const { applied } = results[0]!;
  const dates = results.flatMap(result => result.dates);
  const rows = results.flatMap(result => result.rows);
  const total = results.reduce((n, result) => n + result.total, 0);
  const incomplete = results.some(result => result.sources.some(source => source.status !== "ok" || source.stale));
  const range = dates.length === 1 ? dates[0] : dates[0] + " – " + dates.at(-1);
  const impact = applied.impact && applied.impact !== "all" ? (english ? applied.impact + " impact" :
    "dampak " + impacts[applied.impact as keyof typeof impacts]) : "";
  const filters = [range, applied.currency !== "ALL" && applied.currency, impact, applied.family?.toUpperCase()].filter(Boolean).join(" · ");
  const greeting = !expressed && userSalam.test(question);
  const prefix = greeting ? "Waalaikumsalam! " : "";
  const spoken = expressed || greeting;
  const warning = incomplete ? (english ? "Some sources are delayed or unavailable." : "Sebagian sumber telat atau belum bisa gue akses.") : "";
  const first = rows[0]?.time;
  let intro: string;
  if (!total) {
    const empty = english ? "No matching events in the available data." : "Gue belum nemu agenda yang cocok di data yang tersedia.";
    return [missingFact(empty, voice), "**" + filters + "**", warning].filter(Boolean);
  } else if (english) {
    intro = total + " matching event" + (total === 1 ? "" : "s") + ".";
    if (!spoken) intro += " InshaAllah this helps you plan ahead.";
  } else if (spoken) {
    intro = total === 1 && first ? "Ada satu, jam " + first + "." : "Ada " + total + " agenda yang cocok.";
  } else if (focus === "asset" || !first) {
    intro = "Alhamdulillah, gue nemu " + total + " agenda yang cocok di Kalender.";
  } else if (focus === "time") {
    intro = (total === 1 ? "Jam " : "Yang paling awal jam ") + first + ". InsyaAllah lo bisa atur waktu dari situ.";
  } else if (focus === "reference") {
    intro = "Ada " + total + " agenda. Jamnya udah WIB biar insyaAllah gampang lo cocokin.";
  } else if (focus === "found") {
    intro = "Alhamdulillah ketemu, nih. " + (total === 1 ? "Jam rilisnya " : "Yang pertama jam ") + first + ".";
  } else {
    intro = total === 1 ? "Ada satu nih. Alhamdulillah, jam rilisnya juga udah tercantum." :
      "Ada " + total + " agenda. Gue urutin dari yang paling awal biar insyaAllah gampang lo cek.";
  }
  const blocks = [prefix + intro, "**" + filters + "**", warning];
  if (rows.length) {
    const header = english ? "| Date | Time | Event | Impact |" : "| Tanggal | Jam | Agenda | Dampak |";
    const table = rows.map(row => {
      const title = row.title.replace(/\s+/g, " ").replace(/[\\|`*_[\]<>~]/g, "\\$&").slice(0, 180);
      return "| " + row.date + " | " + (row.time || "—") + " | " + getCurrencyCode(row.country) + " · " + title + " | " +
        (english ? row.impact : impacts[row.impact]) + " |";
    });
    blocks.push([header, "| --- | --- | --- | --- |", ...table].join("\n"));
    if (rows.length < total) blocks.push(english ? "Showing " + rows.length + " of " + total + "." : "Gue tampilin " + rows.length + " dari " + total + " agenda.");
  }
  return blocks.filter(Boolean);
}
