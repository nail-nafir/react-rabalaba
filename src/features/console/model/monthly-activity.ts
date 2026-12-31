type Activity =
  | { created_at: string; last_active_at: string | null }
  | { opened_at: string };

/** Bucket both charts by the same local dates as the admin tables. */
export function monthlyActivity(
  rows: readonly Activity[],
  monthStart: number,
  previous = 0,
) {
  if (!rows.length && !previous) return [];
  const month = new Date(monthStart);
  const year = month.getFullYear();
  const index = month.getMonth();
  const end = new Date(year, index + 1, 1).getTime();
  const days = new Date(year, index + 1, 0).getDate();
  const prefix = `${year}-${String(index + 1).padStart(2, "0")}`;
  const series = Array.from({ length: days }, (_, i) => ({
    date: `${prefix}-${String(i + 1).padStart(2, "0")}`,
    daily: 0,
    cumulative: 0,
    active: 0,
  }));

  let total = previous;
  for (const row of rows) {
    const created = Date.parse("opened_at" in row ? row.opened_at : row.created_at);
    if (created < monthStart) total++;
    else if (created < end) series[new Date(created).getDate() - 1].daily++;
    if ("last_active_at" in row && row.last_active_at) {
      const active = Date.parse(row.last_active_at);
      if (active >= monthStart && active < end) {
        series[new Date(active).getDate() - 1].active++;
      }
    }
  }
  for (const day of series) {
    total += day.daily;
    day.cumulative = total;
  }
  return series;
}
