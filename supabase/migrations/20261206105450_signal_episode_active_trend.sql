-- Persist the natural engine calculation snapshot at signal entry on both
-- journal_trades (trend_at_entry) and journal_signal_states (active_trend,
-- active_strength, active_tier) so terminal, dialog, share card, journal, and
-- cron share one authentic snapshot while an episode is open — without blind
-- direction hardcoding.
-- Safe to re-run: idempotent columns, constraint guards, and guarded backfill.

alter table public.journal_trades
  add column if not exists trend_at_entry text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'journal_trades_trend_at_entry_check'
  ) then
    alter table public.journal_trades
      add constraint journal_trades_trend_at_entry_check
        check (
          trend_at_entry is null
          or trend_at_entry in ('bullish', 'bearish', 'sideways')
        );
  end if;
end $$;

alter table public.journal_signal_states
  add column if not exists active_trend text,
  add column if not exists active_strength integer,
  add column if not exists active_tier text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'journal_signal_states_active_trend_check'
  ) then
    alter table public.journal_signal_states
      add constraint journal_signal_states_active_trend_check
        check (
          active_trend is null
          or active_trend in ('bullish', 'bearish', 'sideways')
        );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'journal_signal_states_active_strength_check'
  ) then
    alter table public.journal_signal_states
      add constraint journal_signal_states_active_strength_check
        check (
          active_strength is null
          or (active_strength >= 0 and active_strength <= 100)
        );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'journal_signal_states_active_tier_check'
  ) then
    alter table public.journal_signal_states
      add constraint journal_signal_states_active_tier_check
        check (
          active_tier is null
          or active_tier in ('A', 'B', 'C')
        );
  end if;
end $$;

-- One-time backfill for currently open legacy trades that predate trend_at_entry.
update public.journal_trades
set trend_at_entry = coalesce(
  higher_timeframe_trend,
  case
    when signal = 'long' then 'bullish'
    when signal = 'short' then 'bearish'
    else null
  end
)
where status = 'open'
  and trend_at_entry is null;

-- Backfill active episode snapshots from the matching open journal trade.
with latest_open as (
  select distinct on (symbol, timeframe)
    symbol,
    timeframe,
    trend_at_entry,
    case
      when strength_at_entry is not null
        then greatest(0, least(100, round(strength_at_entry)::integer))
      else null
    end as strength_at_entry,
    grade
  from public.journal_trades
  where status = 'open'
  order by symbol, timeframe, opened_at desc
)
update public.journal_signal_states as s
set
  active_trend = coalesce(s.active_trend, o.trend_at_entry),
  active_strength = coalesce(s.active_strength, o.strength_at_entry),
  active_tier = coalesce(s.active_tier, o.grade)
from latest_open as o
where s.symbol = o.symbol
  and s.timeframe = o.timeframe
  and s.active_signal is not null
  and (
    s.active_trend is null
    or s.active_strength is null
    or s.active_tier is null
  );
