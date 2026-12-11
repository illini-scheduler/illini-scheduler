-- The daily caps on a student's reviews (10 a day, post_review) and reports (10 a day, report_review) count today's
-- rows, then insert. Two requests from the same student at the same moment each counted before the other's row was
-- committed, so a burst of requests sent together could get past the cap (DECISIONS D155.2). Now each takes a lock on
-- the student's keyed hash first, held until its transaction ends, so one student's posts (or reports) run one after
-- another and each counts the one before it. Other students never wait on it.
--
-- The functions' bodies don't change: they move to the private schema under the same names (report_review's body names
-- its arguments as report_review.reporter, so it keeps its name), and public.post_review and public.report_review take
-- the lock, then call them. A later change to either body is made to the private function.
alter function public.post_review(jsonb) set schema private;
alter function public.report_review(uuid, text, text) set schema private;
revoke all on function private.post_review(jsonb) from public, anon, authenticated, service_role;
revoke all on function private.report_review(uuid, text, text) from public, anon, authenticated, service_role;

create function public.post_review(review jsonb)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('post_review:' || coalesce(review ->> 'reviewer', ''), 0));
  return private.post_review(review);
end
$$;

create function public.report_review(review_id uuid, reason text, reporter text)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('report_review:' || coalesce(report_review.reporter, ''), 0));
  return private.report_review(report_review.review_id, report_review.reason, report_review.reporter);
end
$$;

revoke all on function public.post_review(jsonb) from public, anon, authenticated;
grant execute on function public.post_review(jsonb) to service_role;
revoke all on function public.report_review(uuid, text, text) from public, anon, authenticated;
grant execute on function public.report_review(uuid, text, text) to service_role;
