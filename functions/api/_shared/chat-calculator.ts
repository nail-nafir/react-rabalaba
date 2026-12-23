import { calculateTradingMetrics } from "../../../src/core/trade/trading-metrics";
import { hasOnlyKeys, isOneOf, isRecord, type ChatMessage } from "./chat-request";
import { voiceFilter } from "./chat-voice";

function hasExplicitRiskBudget(messages: ChatMessage[], riskBudget: number) {
  // This verifies where a cash amount came from; tool selection stays model-driven.
  const explicitCashRisk =
    /\b(?:risk|risiko)(?:[ \t]+(?:budget|amount|nominal))?[ \t]*(?:is|=|:)?[ \t]*(?:rp\.?|idr|usd|\$)?[ \t]*(\d[\d.,]*)(?![\d.,]|[ \t]*(?:%|persen\b|percent\b))(?:[ \t]*(?:idr|usd|rupiah|dollar))?/gi;
  return messages
    .filter((message) => message.role === "user")
    .some((message) =>
      Array.from(message.content.matchAll(explicitCashRisk)).some((match) => {
        const amount = Number(
          match[1]!
            .replace(/[.,](?=\d{3}(?:[.,]|$))/g, "")
            .replace(",", "."),
        );
        return Number.isFinite(amount) && amount === riskBudget;
      }),
    );
}

export function calculateToolResult(args: unknown, messages: ChatMessage[]) {
  if (
    !isRecord(args) ||
    !hasOnlyKeys(args, ["direction", "entry", "stopLoss", "target", "riskBudget"]) ||
    !isOneOf(args.direction, ["long", "short"]) ||
    !["entry", "stopLoss", "target"].every(
      (key) => typeof args[key] === "number" && Number.isFinite(args[key]) && (args[key] as number) > 0 && (args[key] as number) <= 1e12,
    ) ||
    (args.riskBudget !== undefined &&
      (typeof args.riskBudget !== "number" ||
        !Number.isFinite(args.riskBudget) ||
        args.riskBudget <= 0 ||
        args.riskBudget > 1e12 ||
        !hasExplicitRiskBudget(messages, args.riskBudget)))
  ) {
    return { error: "The requested calculation inputs are missing, invalid, or not explicitly provided by the user." };
  }

  const metrics = calculateTradingMetrics({
    entry: args.entry as number,
    stopLoss: args.stopLoss as number,
    target: args.target as number,
    ...(typeof args.riskBudget === "number" ? { riskBudget: args.riskBudget } : {}),
  });
  const directionMatches =
    metrics.isValidSetup &&
    ((args.direction === "long" && metrics.isLong) ||
      (args.direction === "short" && metrics.isShort));
  if (!directionMatches) {
    return { error: "The entry, stop-loss, target, and direction do not form a valid long or short setup." };
  }

  return {
    direction: args.direction,
    entry: args.entry,
    stopLoss: args.stopLoss,
    target: args.target,
    stopDistance: metrics.stopDistance,
    targetDistance: metrics.targetDistance,
    stopPercentDistance: metrics.stopPercentDistance,
    targetPercentDistance: metrics.targetPercentDistance,
    riskRewardRatio: metrics.riskRewardRatio,
    breakevenWinrate: metrics.breakevenWinrate,
    ...(typeof args.riskBudget === "number"
      ? {
          riskBudget: args.riskBudget,
          positionUnits: metrics.positionUnits,
          potentialReward: metrics.potentialReward,
        }
      : {}),
  };
}

// Match a standalone lesson only. Personal numbers, tickers and follow-ups need the validated tool flow.
export function positionSizingLesson(question: string, english: boolean, expressed: boolean) {
  const topic = question.replace(/[?!.\s]+$/, "").replace(/\s+/g, " ").trim();
  const id = /^(?:(?:(?:gimana|bagaimana) )?cara (?:meng|ng)?hitung|(?:apa )?rumus(?: (?:meng)?hitung)?) (?:ukuran posisi|position siz(?:e|ing))$/i;
  const en = /^(?:how (?:do i|can i|to) calculate|what(?:'s| is) the formula for) position siz(?:e|ing)$/i;
  if (!id.test(topic) && !en.test(topic)) return;

  const entry = 100;
  const stopLoss = 95;
  const riskBudget = 1_000 * 0.01;
  const { stopDistance, positionUnits } = calculateTradingMetrics({
    entry, stopLoss, target: 115, riskBudget,
  });
  const division = `${riskBudget} ÷ ${stopDistance}`;
  const text = english ? [
    "**Position size = cash risk ÷ absolute distance from entry to stop loss.**",
    `${expressed ? "Let's" : "Bismillah, let's"} try a **simulation** with 1,000 in capital. At 1% risk, the budget is ${riskBudget}.`,
    `Entry at ${entry} and a stop at ${stopLoss} put ${stopDistance} at risk per unit. That gives you ${division} = **${positionUnits} units** before fees and slippage.`,
  ] : [
    "**Ukuran posisi = nominal risiko ÷ jarak antara entri dan stop loss.** Mau LONG atau SHORT, pakai selisih absolutnya.",
    `${expressed ? "Kita" : "Bismillah, kita"} coba **simulasi** pakai modal 1.000. Kalau lo pilih risiko 1%, jatah risikonya ${riskBudget}.`,
    `Entri di ${entry}, stop di ${stopLoss}. Jaraknya ${stopDistance} per unit. Jadi, ${division} = **${positionUnits} unit** sebelum biaya dan slippage.`,
  ];
  return { valid: true, text: text.join("\n\n") };
}

// Only self-contained, labelled inputs qualify. Extra requests (fees, sizing, etc.) stay with the tool flow.
export function simpleRiskReward(question: string, english: boolean, expressed: boolean) {
  const ratio = /\b(?:(?:tolong|please)\s+)?(?:(?:hitung(?:in)?|calculate)\s+)?(?:r:?r|risk[ /-]reward)\b/i;
  if (!ratio.test(question)) return;
  const fields = new Map<string, string>();
  let duplicate = false;
  const rest = question.toLowerCase().replace(ratio, " ")
    .replace(/\b(entry|entri|sl|stop(?:[ -]?loss)?|tp|target|take profit)[:= ]+(\d+(?:[.,]\d+)*)/g, (_, label: string, value: string) => {
      const key = label.startsWith("e") ? "entry" : label.startsWith("s") ? "stop" : "target";
      if (fields.has(key)) duplicate = true;
      fields.set(key, value);
      return " ";
    }).replace(/[.:,!? ]+/g, " ").trim();
  if (!fields.size || (rest && rest !== "long" && rest !== "short")) return;
  const direction = rest;
  const levels = ["entry", "stop", "target"].map(key => fields.get(key) ?? "");
  // 1,000 and 1.000 can each mean two different amounts. Never infer a locale from the UI.
  const incomplete = duplicate || fields.size !== 3;
  const ambiguous = levels.some(value => !/^\d{1,13}(?:[.,]\d{1,10})?$/.test(value) || /^[1-9]\d{0,2}[.,]\d{3}$/.test(value));
  if (direction && !incomplete && !ambiguous) {
    const [entry, stopLoss, target] = levels.map(value => Number(value.replace(",", ".")));
    const result = calculateToolResult({ direction, entry, stopLoss, target }, []);
    if ("riskRewardRatio" in result) {
      const fmt = new Intl.NumberFormat(english ? "en-US" : "id-ID", { maximumSignificantDigits: 8 });
      const risk = fmt.format(result.stopDistance);
      const reward = fmt.format(result.targetDistance);
      const badge = "\x60Risk reward 1:" + fmt.format(result.riskRewardRatio) + "\x60";
      const detail = english
        ? "Per unit before fees, the stop is " + risk + " away and the target is " + reward + " away."
        : "Per unit sebelum biaya, jarak ke stop " + risk + " dan ke target " + reward + ".";
      return { valid: true, text: voiceFilter(question, expressed, english)(badge + ". " + detail) };
    }
  }
  const clarify = incomplete
    ? english ? "Can you give one entry, one stop and one target, plus LONG or SHORT?" :
      "Kirim satu entri, satu stop, satu target, sama arahnya LONG atau SHORT, ya."
    : ambiguous
    ? english ? "Can you rewrite the levels without thousands separators and mark the decimal point?" :
      "Biar nggak ketuker, tulis ulang levelnya tanpa pemisah ribuan dan tandai bagian desimalnya, ya."
    : !direction ? english ? "Which direction, LONG or SHORT?" : "Ini buat LONG atau SHORT, bro?"
    : english ? "Check the direction and levels. LONG needs stop < entry < target, SHORT the reverse." :
      "Cek lagi arahnya sama levelnya. LONG perlu stop < entri < target, SHORT kebalikannya.";
  const help = expressed ? "" : english ? " Then inshaAllah I can work out the ratio." : " Habis itu insyaAllah gue bisa hitung rasionya.";
  return { valid: false, text: clarify + help };
}
