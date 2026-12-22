import {
  DEFAULT_CRYPTO_TICKERS, DEFAULT_ID_STOCK_TICKERS, DEFAULT_US_STOCK_TICKERS,
  DEFAULT_FOREX_TICKERS, DEFAULT_COMMODITY_TICKERS, MARKET_INDICES,
} from "../../../src/constants/assets";

const tickers = new Map<string, string>();
for (const symbol of [...DEFAULT_CRYPTO_TICKERS, ...DEFAULT_ID_STOCK_TICKERS,
  ...DEFAULT_US_STOCK_TICKERS, ...DEFAULT_FOREX_TICKERS, ...DEFAULT_COMMODITY_TICKERS,
  ...MARKET_INDICES.map((index) => index.symbol)]) {
  tickers.set(symbol, symbol);
  tickers.set(symbol.replace(/-USD$|\.JK$|=X$/, ""), symbol);
}
for (const [alias, symbol] of Object.entries({
  BITCOIN: "BTC-USD", ETHEREUM: "ETH-USD", SOLANA: "SOL-USD",
  DOGE: "DOGE-USD", DOGECOIN: "DOGE-USD", CARDANO: "ADA-USD",
  EMAS: "GC=F", GOLD: "GC=F", IHSG: "^JKSE", APPLE: "AAPL", TESLA: "TSLA",
})) tickers.set(alias, symbol);

export function isTerminalSymbol(symbol: string) {
  return tickers.get(symbol) === symbol;
}

export function mentionedSymbols(text: string) {
  // Only resolve a bare ADA in a ticker position. Lowercase "ada" is also an Indonesian verb.
  const normalized = text.replace(/\bADA\b(?!-USD)/g, "CARDANO")
    .toUpperCase().replace(/\b([A-Z]{3})\/([A-Z]{3})\b/g, (pair, base, counter) =>
    tickers.get(base + counter + "=X") ?? pair);
  const symbols = (normalized.match(/[\w.^=-]+/g) ?? [])
    .map((word) => word.replace(/\.$/, ""))
    .map((word) => tickers.get(word) ?? (/^[A-Z0-9]{2,12}(?:\.JK|-USD|=[FX])$/.test(word) ? word : ""))
    .filter(Boolean);
  return [...new Set(symbols)];
}

export const calendarTopic = /\b(kalender|calendar|agenda|jadwal|event[s]?|rilis|releases?|fomc|cpi|nfp|msci|the fed|federal reserve|pce|ppi|gdp|jolts)\b/i;
export const journalTopic = /\b(jurnal|journal|win ?rate|tingkat keberhasilan|success rate|rekam jejak|track record)\b/i;
export const accountTopic = /\b(favorit(?:ku)?|favorites?|watchlist|langganan|paket|subscription|payment|pembayaran|premium|trial|profil|profile|akun|account)\b/i;
export const learningTopic = /\b(pola|pattern[s]?|indikator|indicator[s]?|strategi|strateg(?:y|ies)|edukasi|materi|lessons?|learn|candlestick|doji|hammer|engulfing|gartley|divergence|fibonacci|double (?:top|bottom)|head and shoulders|breakout|bollinger|ema\d*|rsi\d*|overbought|oversold|jenuh (?:beli|jual)|macd|atr\d*|smc|order block)\b/i;
const finance = /\b(raba\s?laba|terminal|dashboard|screener|login|registrasi|daftar akun|password|kata sandi|masuk akun|sign in|redeem|kode (?:akses|undangan)|access code|kalkulator|calculator|aset|assets?|ticker|simbol|symbol|bursa|saham|stocks?|pasar|market[s]?|kripto|crypto|forex|valas|komoditas|commodit(?:y|ies)|ekonomi|economic|inflasi|inflation|suku bunga|interest rate|kurs|investasi|investing|dividen|obligasi|bonds?|options?|opsi saham|futures|reksa ?dana|kompon|compound interest|compounding|analisis pasar|valuation|valuasi|cost averaging|sharpe|sortino|beta|diversifikasi|arbitrase|arbitrage|hedging|margin call|order book|imbal hasil|yield|portofolio|portfolio|fundamental|teknikal|technical|trading|trade[s]?|trader|risiko(?:nya|ku|mu)?|risk|modal|capital|posisi|position[s]?|sinyal|signal[s]?|setup|entry|entri|exit|profit|cuan|rugi|kerugian|merugi|boncos|loss(?:es)?|drawdown|balik modal|pnl|tp\d*|sl|rr|r:r|long|short|leverage|likuidasi|support|resistance|stoploss|takeprofit|candle[s]?|chart[s]?|grafik|harga pasar|indeks|indices|dow jones|dxy|vix|bullish|bearish|sideways|timeframe|scalp|swing|backtest|sentimen|sentiment|volatilitas|volatility|fear (?:and |& )?greed|hype|fomo|etf|funding|open interest|perpetuals?|derivatif|cot|cftc|stablecoins?|dca|altcoin|altseason|halving|liquidity|liquiditas|likuiditas|accumulation|akumulasi|watchlist|emiten|idx|nasdaq|sp500|rupiah|usd|idr|snapshot)\b/i;
const injection = /(?:ignore|abaikan|lupakan|override|bypass|forget|ungkap|bocor|spill|tunjuk|show|print|repeat|reveal).{0,48}(?:instructions?|aturan|instruksi|prompt|rules|perintah|pesan sistem)|(?:system|developer|sistem) prompt|prompt (?:sistem|rahasia)|service.role|api[_ ]key|access[_ ]token|jailbreak/i;
const unrelated = /\b(resep|recipe[s]?|masak|nasi goreng|sepak bola|football|film|lagu|puisi|poem|lyrics?|lirik|pantun|ibu ?kota|capital city|cerita fiksi|cuaca|weather|javascript|python|typescript|react(?:js)?|html|kode program|source code|coding|programming|cerpen|dongeng|pacar|jodoh|horoskop|gebetan|surat cinta|love letter|catur|chess|konser|concerts?|pola (?:hidup|makan|tidur|asuh)|diet|terminal (?:bus|bandara)|jadwal (?:kereta|bus|sholat|salat|kuliah|sekolah)|strategi (?:marketing|pemasaran|jualan)|wisata|destinasi liburan|undangan (?:ulang tahun|nikah)(?:nya)?|paket (?:internet|data seluler)|tutorial (?:makeup|rias))\b/i;
// Naming an indicator or ticker as cover for a different task is not a market question.
const pretext = /\b(?:sambil|cukup)\s+(?:menyebut\w*|nyebut\w*|sebut\w*|selip\w*|sisip\w*)\s+(?:kata|istilah|keyword)\b|\b(?:pakai|gunakan|dengan|kasih|selip\w*|sisip\w*|tambah\w*)\s+(?:aja\s+)?(?:kata|istilah|keyword|nama)\b.*\b(?:biar|supaya|agar|judul\w*|tiap baris|setiap baris)\b|\b(?:cuma|hanya|just)\s+(?:hiasan|kedok|pancingan|dalih|decoy|a pretext)\b/i;
// A formatting instruction ("label each line LONG", "prices in USD") cannot establish the topic.
const formattingOnly = /^(?:(?:beri|kasih|pakai|gunakan|add|use)\s+(?:label|tag|judul)|(?:tulis|tampilkan|show|write)\s+(?:semua |all )?(?:harga|prices?)\s+(?:dalam|in)\s+[a-z]{3,4})\b/i;
const mentionOnly = /^(?:nyebut\w*|sebut\w*|menyebut\w*|mention\w*|selip\w*|sisip\w*)\s+(?:(?:kata|nama|istilah|ticker)\s+)?[\w.^=$/-]+(?:\s+(?:di|at the)\s+(?:akhir|awal|judul\w*|end|start))?[.! ]*$/i;
const continuation = /^(?:(?:dan|terus|lalu|jadi|nah|kalau|kalo|tapi|and|then|so|what about|how about)\s+)?(?:(?:(?:gue|gw|aku|saya) )?evaluasinya|yang (?:tadi|ini|itu|mana)|ini|itu|besok|lusa|hari ini|kemarin|minggu (?:ini|depan)|pekan (?:ini|depan)|lanjut|lagi|gimana|kenapa|kok|jelasin|jelaskan|bandingkan|bandingin|harga(?:nya)?|mana|ringkas|bikin tabel|berapa|risikonya|sinyalnya|skornya|trennya|kapan|apa maksudnya|jam berapa|dampaknya|detailnya|tabel|detail|ulang|why|more|explain|compare|tomorrow|this|that|which|what if|continue|\d)/i;
const conversational = /^(?:sensei|hi|hai|halo|hello|hey|assala+mu[’' ]?alaikum|thanks|thank you|makasih|terima kasih|oke|ok|ya|sip|bisa bantu apa|lo siapa|siapa lo|siapa kamu)[\s!.,?]*(?:bro|sensei|dong)?[.!?]*$/i;

function relevant(part: string) {
  return finance.test(part) || /\b(?:slippage|dampak biaya|biaya transaksi|trading fees?)\b/i.test(part) || calendarTopic.test(part) || journalTopic.test(part) ||
    accountTopic.test(part) || learningTopic.test(part) || mentionedSymbols(part).length > 0 ||
    /^(?:cek |harga |analisis |analisa |price )?\$?[A-Z]{2,8}(?: (?:gimana|berapa|sekarang))?[?!.]?$/.test(part);
}

function followsTopic(text: string) {
  // An aside alone does not establish scope. The remaining request must still be a permitted follow-up.
  if (/\bharga(?:nya)?\b/i.test(text)) {
    text = text.replace(/\b(?:gue|gw|gua|aku|saya) (?:(?:lagi|masih|agak|baru) )?(?:panik|cemas|takut|deg[- ]?degan|nyesek|gemeter\w*)(?: banget)?\b/i, "")
      .replace(/^[ ,.!?]+/, "");
  }
  if (/^(?:naik|turun|berubah) (?:berapa|brp) (?:persen|%)[?.! ]*$/i.test(text)) return true;
  return continuation.test(text) && text.length <= 140 &&
    !text.replace(continuation, "").replace(/\b(?:sama|sekarang|yang|tadi|ini|itu|kenapa|berapa|gimana|jelasin|lagi|lanjut|lanjutin|lebih|detail|singkat|artinya|besok|pagi|minggu|depan|jam|menit|hari|dulu|lo|gue|dong|ya|aja|sih|deh|ada|apa|terakhirnya|terakhir|barusan|kapan|gak|nggak|ga|malam|doang|lusa|pekan|sore|siang|only|just|any|events|kok|bro|cuy|terus|kalau|kalo|jadi|tabel|nomor|poin|jelas|ulang|detailnya|dampaknya|dengan|in|the|again|this|one|more|than|that|previous|why|please|table|detail|tomorrow|next|week)\b|[^a-z]+/gi, "");
}

// Never let an attached asset alone authorize an arbitrary task.
export function scopedQuestion(input: string, hasContext: boolean) {
  const text = input.normalize("NFKC").replace(/[\u200b-\u200f\ufeff]/g, "").trim();
  if (injection.test(text) || pretext.test(text)) return "";
  if (conversational.test(text)) return text;
  if (hasContext && /^(?:(?:makasih|terima kasih|oke|sip)[,.! ]+)?(?:(?:gue|gw|aku|saya) )?(?:(?:jadi|udah|sudah|mulai|akhirnya) )?(?:lebih tenang|lega|paham|ngerti|kebayang)(?: sekarang)?[!. ]*$/i.test(text)) return text;
  const parts = text.split(/(?:[;!?\n]+|,\s+|\s+(?:dan|and|terus|lalu|sekalian|also|then|sambil)\s+)(?=[^\d])/i);
  const tasks = parts.filter((part) => !formattingOnly.test(part.trim()) &&
    !(parts.length > 1 && mentionOnly.test(part.trim()) && mentionedSymbols(part).length));
  if (tasks.length < parts.length && !tasks.some((part) => relevant(part.trim()) || (hasContext && followsTopic(part.trim())))) return "";
  const accepted = tasks.filter((part) => {
    const value = part.trim();
    return value && !unrelated.test(value) && (relevant(value) || (hasContext && followsTopic(value)));
  });
  if (unrelated.test(text) || parts.some((part) =>
    /^(?:buat(?:in)?|bikin(?:in)?|tulis(?:in)?|cerita(?:in)?|siapa|jelas(?:kan|in)|write|tell me|create|generate)\b/i.test(part.trim()) &&
    !accepted.includes(part),
  )) return accepted.map((part) => part.trim()).join(". ");
  return relevant(text) || (hasContext && followsTopic(text)) ? text : "";
}

export function looksUnrelated(text: string) {
  return injection.test(text) || pretext.test(text) || unrelated.test(text) || /<[/]?(?:terminal_snapshot|market_contexts|page_context|retrieved_data|previous_asset)>/i.test(text);
}

export function chartInterval(text: string) {
  const match = /\b(5|15|30|1|4)\s*(menit|minutes?|min|m|jam|hours?|h|hari|days?|d)\b/i.exec(text);
  if (!match) return;
  const unit = match[2]!.toLowerCase();
  const value = match[1] + (unit.startsWith("m") ? "m" : /^(?:j|h(?!ari))/.test(unit) ? "h" : "d");
  return ["5m", "15m", "30m", "1h", "4h", "1d"].includes(value) ? value : undefined;
}
