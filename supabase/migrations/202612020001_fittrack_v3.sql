begin;

create table public.fittrack_v3_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision integer not null default 1 check (revision > 0),
  state jsonb not null,
  saved_at timestamptz not null default now()
);
create table public.fittrack_v3_backups (
  user_id uuid not null references auth.users(id) on delete cascade,
  revision integer not null,
  state jsonb not null,
  saved_at timestamptz not null default now(),
  primary key (user_id, revision)
);
create table public.fittrack_v3_push (
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  subscription jsonb not null,
  primary key(user_id,endpoint)
);
create table public.fittrack_v3_deliveries (
  user_id uuid not null references auth.users(id) on delete cascade,
  delivery_id text not null,
  created_at timestamptz not null default now(),
  primary key(user_id,delivery_id)
);
create table public.fittrack_v3_coach_calls (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  calls integer not null check (calls > 0),
  primary key(user_id,day)
);

alter table public.fittrack_v3_state enable row level security;
alter table public.fittrack_v3_backups enable row level security;
alter table public.fittrack_v3_push enable row level security;
alter table public.fittrack_v3_deliveries enable row level security;
alter table public.fittrack_v3_coach_calls enable row level security;
revoke all on public.fittrack_v3_state, public.fittrack_v3_backups, public.fittrack_v3_push,
  public.fittrack_v3_deliveries,public.fittrack_v3_coach_calls from anon, authenticated;
grant select on public.fittrack_v3_state,public.fittrack_v3_backups to authenticated;
grant all on public.fittrack_v3_state, public.fittrack_v3_backups, public.fittrack_v3_push,
  public.fittrack_v3_deliveries,public.fittrack_v3_coach_calls to service_role;
create policy fittrack_read_state on public.fittrack_v3_state for select to authenticated using (user_id=(select auth.uid()));
create policy fittrack_read_backup on public.fittrack_v3_backups for select to authenticated using (user_id=(select auth.uid()));

create function public.fittrack_v3_save(expected integer, next_state jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  prior public.fittrack_v3_state%rowtype;
  rec record;
  next_revision integer;
begin
  if uid is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if octet_length(next_state::text)>3500000 or next_state->>'schema' is distinct from '3' or
     jsonb_typeof(next_state->'records') is distinct from 'object' or
     jsonb_typeof(next_state->'versions') is distinct from 'array' or
     coalesce(next_state->>'currentWeek','') !~ '^[1-9][0-9]{0,3}$'
  then raise exception 'Invalid FitTrack state'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text,0));
  select * into prior from public.fittrack_v3_state where user_id=uid;
  if expected is null or coalesce(prior.revision,0)<>expected then
    raise exception 'Cloud copy changed' using errcode='PT409';
  end if;
  next_revision := expected+1;
  if prior.revision is not null then
    if (next_state->>'currentWeek')::integer<(prior.state->>'currentWeek')::integer then
      raise exception 'Training week cannot move backward';
    end if;
    for rec in select key,value from jsonb_each(prior.state->'records') loop
      if ((rec.value->>'week')::integer<(prior.state->>'currentWeek')::integer and
          next_state->'records'->rec.key is distinct from rec.value) then
        raise exception 'Past workout records are read only';
      end if;
    end loop;
    if exists (
      select 1 from jsonb_array_elements(prior.state->'versions') original
      where not exists (
        select 1 from jsonb_array_elements(next_state->'versions') candidate
        where candidate = original
      )
    ) then
      raise exception 'Plan versions are append only';
    end if;
    if exists (
      select 1 from jsonb_array_elements(next_state->'versions') v
      where not (prior.state->'versions' @> jsonb_build_array(v))
        and (v->>'effectiveWeek')::integer<(prior.state->>'currentWeek')::integer
    ) then raise exception 'New plan versions cannot affect past weeks'; end if;
    if exists (
      select 1
      from jsonb_each(prior.state->'records') r
      cross join lateral (
        select v as version
        from jsonb_array_elements(prior.state->'versions') v
        where v->>'gymId'=r.value->>'gymId' and (v->>'effectiveWeek')::integer<=(r.value->>'week')::integer
        order by (v->>'effectiveWeek')::integer desc,(v->>'sequence')::integer desc limit 1
      ) old_plan
      cross join lateral (
        select v as version
        from jsonb_array_elements(next_state->'versions') v
        where v->>'gymId'=r.value->>'gymId' and (v->>'effectiveWeek')::integer<=(r.value->>'week')::integer
        order by (v->>'effectiveWeek')::integer desc,(v->>'sequence')::integer desc limit 1
      ) new_plan
      cross join lateral jsonb_array_elements(old_plan.version->'plan') old_day
      cross join lateral jsonb_array_elements(old_day->'exercises') old_exercise
      where (r.value->>'week')::integer=(prior.state->>'currentWeek')::integer
        and r.value->'values'->'done'='true'::jsonb
        and old_exercise->>'id'=r.value->>'exerciseId'
        and not exists (
          select 1
          from jsonb_array_elements(new_plan.version->'plan') new_day
          cross join lateral jsonb_array_elements(new_day->'exercises') new_exercise
          where new_day->'id'=old_day->'id' and new_exercise=old_exercise
        )
    ) then raise exception 'Completed exercises must stay in their existing workout'; end if;
    if prior.saved_at is not null then
      insert into public.fittrack_v3_backups(user_id,revision,state,saved_at)
        values(uid,prior.revision,prior.state,prior.saved_at)
        on conflict do nothing;
      delete from public.fittrack_v3_backups b
        where b.user_id=uid and b.revision not in
        (select revision from public.fittrack_v3_backups where user_id=uid order by revision desc limit 12);
    end if;
  end if;
  insert into public.fittrack_v3_state(user_id,revision,state,saved_at) values(uid,next_revision,next_state,now())
  on conflict(user_id) do update set revision=excluded.revision,state=excluded.state,saved_at=excluded.saved_at;
  return next_revision;
end;
$$;
revoke all on function public.fittrack_v3_save(integer,jsonb) from public,anon,authenticated;
grant execute on function public.fittrack_v3_save(integer,jsonb) to authenticated;

create function public.fittrack_v3_coach_quota(uid uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare used integer;
begin
  insert into public.fittrack_v3_coach_calls(user_id,day,calls) values(uid,current_date,1)
  on conflict(user_id,day) do update set calls=fittrack_v3_coach_calls.calls+1
    where fittrack_v3_coach_calls.calls<24 returning calls into used;
  return used is not null;
end;
$$;
revoke all on function public.fittrack_v3_coach_quota(uuid) from public,anon,authenticated;
grant execute on function public.fittrack_v3_coach_quota(uuid) to service_role;

commit;
