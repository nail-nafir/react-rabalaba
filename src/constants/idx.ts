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

/** iShares MSCI Indonesia ETF (NYSE): global foreign-appetite proxy for IDX. */
export const EIDO_SYMBOL = "EIDO";

/** IDX LQ45 index: blue-chip breadth comparison against composite IHSG. */
export const LQ45_SYMBOL = "^JKLQ45";

/** Official BEI short-selling list (Kep-00135/BEI/09-2026) for execution transparency. */
export const BEI_SHORTABLE_SYMBOLS: ReadonlySet<string> = new Set([
  "ASII.JK",
  "BBCA.JK",
  "BRPT.JK",
  "BUMI.JK",
  "INDF.JK",
]);

export function isBeiShortable(symbol: string | undefined): boolean {
  return Boolean(symbol && BEI_SHORTABLE_SYMBOLS.has(symbol.toUpperCase()));
}

/**
 * Equal-weight proxy for the 11 official IDX-IC sectors using two liquid
 * bellwether .JK constituents each. Yahoo Finance restricts IDX*.JK indices to
 * 1d/5d ranges without 1M/1Y history, whereas these constituents return full 1Y
 * daily series so multi-horizon sector rotation stays honest and verifiable.
 */
export const IDX_SECTOR_PROXIES = [
  {
    id: "IDXFINANCE",
    labelKey: "intelligence.idx_sector_finance",
    constituents: ["BBCA.JK", "BBRI.JK"],
  },
  {
    id: "IDXENERGY",
    labelKey: "intelligence.idx_sector_energy",
    constituents: ["ADRO.JK", "PGAS.JK"],
  },
  {
    id: "IDXBASIC",
    labelKey: "intelligence.idx_sector_basic",
    constituents: ["ANTM.JK", "BRPT.JK"],
  },
  {
    id: "IDXINDUST",
    labelKey: "intelligence.idx_sector_indust",
    constituents: ["ASII.JK", "UNTR.JK"],
  },
  {
    id: "IDXNONCYC",
    labelKey: "intelligence.idx_sector_noncyc",
    constituents: ["ICBP.JK", "INDF.JK"],
  },
  {
    id: "IDXCYCLIC",
    labelKey: "intelligence.idx_sector_cyclic",
    constituents: ["ACES.JK", "MAPI.JK"],
  },
  {
    id: "IDXHEALTH",
    labelKey: "intelligence.idx_sector_health",
    constituents: ["KLBF.JK", "MIKA.JK"],
  },
  {
    id: "IDXPROPERT",
    labelKey: "intelligence.idx_sector_propert",
    constituents: ["BSDE.JK", "CTRA.JK"],
  },
  {
    id: "IDXTECHNO",
    labelKey: "intelligence.idx_sector_techno",
    constituents: ["GOTO.JK", "EMTK.JK"],
  },
  {
    id: "IDXINFRA",
    labelKey: "intelligence.idx_sector_infra",
    constituents: ["TLKM.JK", "ISAT.JK"],
  },
  {
    id: "IDXTRANS",
    labelKey: "intelligence.idx_sector_trans",
    constituents: ["BIRD.JK", "ASSA.JK"],
  },
] as const;
