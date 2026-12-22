-- One counter per account. Browser clients may consume only their own calls.
create table private.sensei_usage (
  user_id uuid primary key references auth.users(id) on delete cascade,
  minute_utc timestamp not null,
  minute_calls integer not null,
  day_calls integer not null
);
alter table private.sensei_usage enable row level security;
revoke all on private.sensei_usage from public, anon, authenticated;

create function public.claim_sensei_call()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  bucket timestamp := date_trunc('minute', statement_timestamp() at time zone 'UTC');
begin
  if caller is null then return false; end if;

  -- The conflicting row stays locked through both checks, including across Workers.
  insert into private.sensei_usage as usage (user_id, minute_utc, minute_calls, day_calls)
  values (caller, bucket, 1, 1)
  on conflict (user_id) do update set
    minute_utc = bucket,
    minute_calls = case when usage.minute_utc = bucket then usage.minute_calls + 1 else 1 end,
    day_calls = case when usage.minute_utc::date = bucket::date then usage.day_calls + 1 else 1 end
  where usage.minute_utc <= bucket
    and (usage.minute_utc < bucket or usage.minute_calls < 5)
    and (usage.minute_utc::date < bucket::date or usage.day_calls < 20);
  return found;
end;
$$;
revoke all on function public.claim_sensei_call() from public, anon;
grant execute on function public.claim_sensei_call() to authenticated;
