-- Syllabus facts show at once by default, with a switch back to manual on the contributors' page (#563, DECISIONS D185).
-- Before, every set waited for a contributor or a matching second student (D162.2). A set with a link still always
-- waits for a person: the link goes to a page we haven't seen. Turning the switch changes only facts posted after it.

-- At most one row: whether new facts show at once, and who last changed it. No row means automatic. None is made here:
-- backup.yml restores its copy into a fresh database, where a row from a migration would clash with the copy's.
create table private.syllabus_setting (
  only_row boolean primary key default true check (only_row),
  auto boolean not null,
  changed_by text not null,
  changed_at timestamptz not null default now()
);
alter table private.syllabus_setting enable row level security;
revoke all on private.syllabus_setting from public, anon, authenticated;

-- public.post_review sets a new review's facts to waiting; with the switch on auto, those without a link are approved.
create function private.auto_approve_facts()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if coalesce(new.syllabus ->> 'link', '') = '' and coalesce((select s.auto from private.syllabus_setting s), true) then
    new.facts_status := 'approved';
  end if;
  return new;
end
$$;
revoke all on function private.auto_approve_facts() from public, anon, authenticated;

create trigger auto_approve_facts before update of facts_status on private.reviews
  for each row when (old.facts_status is null and new.facts_status = 'waiting')
  execute function private.auto_approve_facts();

create function public.syllabus_auto()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select coalesce((select s.auto from private.syllabus_setting s), true);
$$;

create function public.set_syllabus_auto(auto boolean, moderator text)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if set_syllabus_auto.auto is null or moderator is null or moderator !~ '^[A-Za-z0-9_-]{1,40}$' then
    return 'invalid';
  end if;
  insert into private.syllabus_setting (auto, changed_by) values (set_syllabus_auto.auto, moderator)
    on conflict (only_row) do update set auto = excluded.auto, changed_by = excluded.changed_by, changed_at = now();
  return case when set_syllabus_auto.auto then 'auto' else 'manual' end;
end
$$;

-- The facts pages show now, newest first, at most 100, so a contributor can remove one with public.decide_syllabus.
-- The same columns as waiting_syllabus_facts: never who wrote them or the review's comment.
create function public.shown_syllabus_facts()
returns table (id uuid, subject text, number text, term text, professor text, ta boolean, syllabus jsonb, posted_at timestamptz)
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select r.public_id, r.subject, r.number, r.term, r.professor, r.ta, r.syllabus, r.created_at
  from private.reviews r
  where r.facts_status = 'approved' and r.status = 'approved'
  order by r.created_at desc, r.public_id
  limit 100;
$$;

revoke all on function public.syllabus_auto() from public, anon, authenticated;
grant execute on function public.syllabus_auto() to service_role;
revoke all on function public.set_syllabus_auto(boolean, text) from public, anon, authenticated;
grant execute on function public.set_syllabus_auto(boolean, text) to service_role;
revoke all on function public.shown_syllabus_facts() from public, anon, authenticated;
grant execute on function public.shown_syllabus_facts() to service_role;
