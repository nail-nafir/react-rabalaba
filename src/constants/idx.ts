/** IDX (Indonesia Stock Exchange) static reference data. All free-data
 *  driven: symbols resolve against Yahoo, the rest are tables maintained in
 *  code (no IDX API — see the engine plan). */

/** IHSG composite index — the macro driver for .JK stocks. Already fetched by
 *  the market summary row (MARKET_INDICES), so consumers share its cache. */
export const IDX_BENCHMARK_SYMBOL = "^JKSE";

/** USD/IDR — rupiah-pressure proxy. Foreign outflow shows up in FX first, so
 *  this acts as the risk tiebreak when IHSG is indecisive. Already fetched by
 *  the forex card (DEFAULT_FOREX_TICKERS). */
export const USDIDR_SYMBOL = "USDIDR=X";
