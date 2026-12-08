-- Fixes from the December 2026 security review (#462, DECISIONS D149): a cap on live reads across every API instance
-- (#467), what three reports can hide and a daily cap on reports (#468), and a sign-up hook that refuses addresses
-- outside @illinois.edu (#463). Only the service role (the API) and Supabase Auth may run these.

-- #467: live reads of Course Explorer and MTD, counted per minute across every instance of the API.
create table private.outbound_reads (
  kind text not null check (kind in ('course_explorer', 'mtd')),
  minute timestamptz not null,
  n integer not null default 0,
  primary key (kind, minute)
);
alter table private.outbound_reads enable row level security;
revoke all on private.outbound_reads from public, anon, authenticated;
grant select, insert, update, delete on private.outbound_reads to service_role;

comment on table private.outbound_reads is
  'Live reads of Course Explorer and MTD per minute, across every API instance (#467, D149.3). Kept for an hour.';

-- Takes one read for this minute: true while the minute's count is at most per_minute. Rows older than an hour go.
create function public.take_outbound(kind text, per_minute integer)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $$
#variable_conflict use_column
declare
  this_minute timestamptz := date_trunc('minute', now());
  taken integer;
begin
  if take_outbound.kind not in ('course_explorer', 'mtd') or per_minute < 1 then
    return false;
  end if;
  insert into private.outbound_reads as o (kind, minute, n) values (take_outbound.kind, this_minute, 1)
    on conflict (kind, minute) do update set n = o.n + 1
    returning n into taken;
  delete from private.outbound_reads o where o.minute < this_minute - interval '1 hour';
  return taken <= per_minute;
end
$$;

revoke all on function public.take_outbound(text, integer) from public, anon, authenticated;
grant execute on function public.take_outbound(text, integer) to service_role;

-- #468: three reports hide a review at once only when each gives a reason that can harm someone ("Personal attack",
-- "Names a student or TA"); "Spam or fake" and "Not about this course" put it in the queue for a person and leave it
-- showing. A student may report at most 10 reviews a day, counted here, whatever address or instance they use.
create or replace function public.report_review(review_id uuid, reason text, reporter text)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  rid bigint;
  n int;
begin
  select r.id into rid from private.reviews r where r.public_id = report_review.review_id and r.status = 'approved';
  if rid is null then
    return 'not_found';
  end if;
  if report_review.reporter is not null
     and (select count(*) from private.review_reports p
          where p.reporter = report_review.reporter and p.created_at > now() - interval '1 day') >= 10 then
    return 'too_many';
  end if;
  insert into private.review_reports (review_id, reason, reporter) values (rid, left(report_review.reason, 500), report_review.reporter)
    on conflict on constraint review_reports_once do nothing;
  select count(distinct p.reporter) into n from private.review_reports p
    where p.review_id = rid and p.checked_at is null and p.reporter is not null
      and p.reason in ('Personal attack', 'Names a student or TA');
  if n >= 3 then
    update private.reviews
      set status = 'hidden', status_reason = 'Hidden after 3 reports of harm', moderated_at = now()
      where id = rid;
    return 'hidden';
  end if;
  return 'reported';
end
$$;

revoke all on function public.report_review(uuid, text, text) from public, anon, authenticated;
grant execute on function public.report_review(uuid, text, text) to service_role;

-- #463: a "before user created" Auth hook. Turned on in the dashboard (Authentication, Hooks); until then it does
-- nothing. It refuses any address that isn't exactly something@illinois.edu, so other people's addresses are never
-- stored, whichever sign-in method made the account.
create function public.hook_illinois_only(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = pg_catalog
as $$
declare
  email text := lower(coalesce(event -> 'user' ->> 'email', ''));
begin
  if email ~ '^[^@[:space:]]+@illinois\.edu$' then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'Only @illinois.edu accounts can sign in to Illini Scheduler.'));
end
$$;

revoke all on function public.hook_illinois_only(jsonb) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant execute on function public.hook_illinois_only(jsonb) to supabase_auth_admin;
  end if;
end
$$;
