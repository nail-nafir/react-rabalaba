-- engine-v8 runner: TP1 banks 25% of the position and the rest rides an
-- open-ended stop ladder that keeps climbing in 1R rungs past TP3, so
-- highest_tp_reached can now exceed 3. engine-v7 keeps its 50/30/20 legs and
-- older rows still exit the whole position at close_price, mirroring
-- computePnl in src/core/trade/follow-trade-model.ts.
-- Apply BEFORE deploying the engine-v8 auto-journal function.

alter table public.journal_trades
  drop constraint if exists journal_trades_highest_tp_check;

alter table public.journal_trades
  add constraint journal_trades_highest_tp_check
  check (highest_tp_reached >= 0) not valid;

create or replace function public.get_public_journal_success_rates()
returns table (symbol text, wins bigint, total bigint)
language sql
security definer
set search_path = ''
stable
as $$
  with closed as (
    select
      jt.symbol,
      jt.entry_price,
      jt.close_price,
      jt.take_profits,
      case when jt.signal = 'long' then 1 else -1 end as direction,
      coalesce(substring(jt.engine_version from '^engine-v(\d+)$')::int, 0)
        as version,
      jt.highest_tp_reached
    from public.journal_trades as jt
    where jt.status <> 'open'
      and jt.close_price is not null
  ),
  legs as (
    select
      closed.*,
      case
        when version >= 8 then least(highest_tp_reached, 1)
        when version = 7 then greatest(0, least(
          highest_tp_reached,
          coalesce(array_length(take_profits, 1), 0) - 1,
          2
        ))
        else 0
      end as legs
    from closed
  ),
  realized as (
    select
      symbol,
      entry_price,
      direction * (
        case when legs >= 1
          then case when version >= 8 then 0.25 else 0.5 end
            * (take_profits[1] - entry_price)
          else 0 end
        + case when legs >= 2 then 0.3 * (take_profits[2] - entry_price) else 0 end
        + case
            when legs = 0 then 1
            when version >= 8 then 0.75
            when legs = 1 then 0.5
            else 0.2
          end * (close_price - entry_price)
      ) as move
    from legs
  )
  select
    symbol,
    count(*) filter (where move > entry_price * 1e-9)::bigint as wins,
    count(*) filter (where abs(move) > entry_price * 1e-9)::bigint as total
  from realized
  group by symbol
  order by symbol;
$$;

revoke all on function public.get_public_journal_success_rates() from public;
grant execute on function public.get_public_journal_success_rates()
  to anon, authenticated;
