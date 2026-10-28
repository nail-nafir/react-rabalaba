-- Journal integrity, ideas from the gpt-astra branch rewritten for engine-v8:
--  * last_observed_at: episode observations only move forward in time, so a
--    partial or delayed Yahoo response cannot re-arm a blocked direction;
--  * evaluation_checkpoint: saved with each TP milestone, the TP/SL replay
--    resumes from it and a TP already announced can no longer disappear;
--  * engine_revision: hash of the engine source that opened the trade;
--  * the cron claim fails once the journal is paused mid-run.
-- Safe to re-run: only `if not exists` columns and `create or replace`.

alter table public.journal_signal_states
  add column if not exists last_observed_at timestamptz;

alter table public.journal_trades
  add column if not exists evaluation_checkpoint jsonb,
  add column if not exists engine_revision text;

create or replace function public.claim_auto_journal_slot(
  p_slot_start timestamptz,
  p_claimed_at timestamptz default now()
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.journal_settings
  set last_run_at = p_claimed_at,
      updated_at = p_claimed_at
  where id = true
    and enabled
    and (last_run_at is null or last_run_at < p_slot_start);
  return found;
end;
$$;
