export const marketExamples = ["indonesia", "usStock", "gold", "forex", "compare"];

export const suggestions = {
  general: ["agenda", "patterns", "momentum", "valuation", "sizing", "sentiment", "drawdown"],
  asset: ["thesis", "invalidation", "risk", "trend", "volume", "rsi", "chartPattern", "support", "volatility"],
  trade: ["management", "risk", "invalidation", "entry", "stop", "targets", "tradeRatio", "strength"],
  calendar: ["agenda", "upcoming", "impact", "today", "forecast", "currencies", "inflation", "rates"],
  calculator: ["calculation", "sizing", "breakeven", "stopDistance", "capitalRisk", "lossStreak", "direction"],
  learn: ["lesson", "patterns", "strategy", "momentum", "breakout", "candles", "divergence", "drawdown"],
};

function pickSuggestions(kind: keyof typeof suggestions, previous: string[]) {
  const available = suggestions[kind].filter((key) => !previous.includes(key));
  // Reserve one random slot for a concrete market example on the general screen.
  const marketSlot = kind === "general" ? Math.floor(Math.random() * 3) : -1;
  return Array.from({ length: 3 }, (_, index) => {
    const pool = index === marketSlot
      ? marketExamples.filter((key) => !previous.includes(key))
      : available;
    return pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
  });
}

export function drawSuggestions(previous: string[] = []) {
  return {
    general: pickSuggestions("general", previous),
    asset: pickSuggestions("asset", previous),
    trade: pickSuggestions("trade", previous),
    calendar: pickSuggestions("calendar", previous),
    calculator: pickSuggestions("calculator", previous),
    learn: pickSuggestions("learn", previous),
  };
}
