/** Slow-moving macro reference dates shown as context, never as signals. */

/** Bitcoin halvings (UTC dates). Four cycles is far too few for a statistic,
 *  so the app shows only the cycle day. */
export const BTC_HALVING_DATES = ["2012-11-28", "2016-07-09", "2020-05-11", "2024-04-20"];
/** Block 1,050,000 lands around April 2028 at ten minutes per block (estimate). */
export const NEXT_BTC_HALVING_ESTIMATE = "2028-04";

/** MSCI index reviews as MSCI publishes them. The announcement lands around
 *  23:00 CET, early the next morning in WIB. Only published dates are listed:
 *  extend this when the next schedule appears at
 *  https://www.msci.com/eqb/pressreleases/archive/ir_dates.pdf */
export const MSCI_INDEX_REVIEWS = [
  { review: "2026-08", type: "quarterly", announcement: "2026-08-12", effective: "2026-09-01" },
  { review: "2026-11", type: "semi_annual", announcement: "2026-11-11", effective: "2026-12-01" },
  { review: "2027-02", type: "quarterly", announcement: "2027-02-09", effective: "2027-03-01" },
  { review: "2027-05", type: "semi_annual", announcement: "2027-05-10", effective: "2027-05-28" },
  { review: "2027-08", type: "quarterly", announcement: "2027-08-12", effective: "2027-09-01" },
  { review: "2027-11", type: "semi_annual", announcement: "2027-11-11", effective: "2027-12-01" },
  { review: "2028-02", type: "quarterly", announcement: "2028-02-10", effective: "2028-03-01" },
  { review: "2028-05", type: "semi_annual", announcement: "2028-05-11", effective: "2028-06-01" },
  { review: "2028-08", type: "quarterly", announcement: "2028-08-14", effective: "2028-09-01" },
] as const;
export const MSCI_REVIEW_URL = "https://www.msci.com/indexes/index-resources/index-review";
