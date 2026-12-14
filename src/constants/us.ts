/** US-equities static reference data — the macro drivers for `us-stock`
 *  signals. All free-data driven (Yahoo symbols), mirroring constants/idx.ts. */

/** S&P 500 — the macro driver for US stocks. Already fetched by the market
 *  summary row (MARKET_INDICES), so consumers share its cache. */
export const US_BENCHMARK_SYMBOL = "^GSPC";

/** CBOE Volatility Index ("fear gauge"). A VIX spike is risk-off pressure for
 *  equities, so it acts as a risk tiebreak when the S&P is indecisive. */
export const VIX_SYMBOL = "^VIX";

/** US Dollar Index. A surging dollar is risk-off pressure for equities/risk
 *  assets, so it acts as a second tiebreak alongside VIX. */
export const DXY_SYMBOL = "DX-Y.NYB";

/** CBOE 10-Year US Treasury Yield Index (points = %, e.g. 4.25). */
export const US10Y_SYMBOL = "^TNX";

/** Complete 11 GICS US Select Sector SPDR ETFs for Terminal sector-rotation context. */
export const US_SECTOR_ETFS = [
  { symbol: "XLK", labelKey: "intelligence.sector_tech" },
  { symbol: "XLF", labelKey: "intelligence.sector_financials" },
  { symbol: "XLE", labelKey: "intelligence.sector_energy" },
  { symbol: "XLV", labelKey: "intelligence.sector_healthcare" },
  { symbol: "XLI", labelKey: "intelligence.sector_industrials" },
  { symbol: "XLU", labelKey: "intelligence.sector_utilities" },
  { symbol: "XLY", labelKey: "intelligence.sector_consumer_discretionary" },
  { symbol: "XLP", labelKey: "intelligence.sector_consumer_staples" },
  { symbol: "XLB", labelKey: "intelligence.sector_materials" },
  { symbol: "XLRE", labelKey: "intelligence.sector_real_estate" },
  { symbol: "XLC", labelKey: "intelligence.sector_communication" },
] as const;
