-- Public aggregate summary of all approved, non-blocked user testimonials.
-- Mirrors get_public_journal_success_rates: exposes aggregate counts only,
-- never raw submission rows, user IDs, or private moderation columns.

create or replace function public.get_public_testimonial_summary()
returns table (
  total_count bigint,
  average_rating numeric,
  rating_5_count bigint,
  rating_4_count bigint,
  rating_3_count bigint,
  rating_2_count bigint,
  rating_1_count bigint,
  verified_count bigint
)
language sql
security definer
set search_path = ''
stable
as $$
  select
    count(*)::bigint as total_count,
    coalesce(round(avg(ts.rating)::numeric, 2), 0) as average_rating,
    count(*) filter (where ts.rating = 5)::bigint as rating_5_count,
    count(*) filter (where ts.rating = 4)::bigint as rating_4_count,
    count(*) filter (where ts.rating = 3)::bigint as rating_3_count,
    count(*) filter (where ts.rating = 2)::bigint as rating_2_count,
    count(*) filter (where ts.rating = 1)::bigint as rating_1_count,
    count(*) filter (where ts.verified_purchase)::bigint as verified_count
  from public.testimonial_submissions as ts
  join public.profiles as p on p.user_id = ts.user_id
  where ts.status = 'approved'
    and not p.is_blocked;
$$;

revoke all on function public.get_public_testimonial_summary() from public;
grant execute on function public.get_public_testimonial_summary()
  to anon, authenticated;
