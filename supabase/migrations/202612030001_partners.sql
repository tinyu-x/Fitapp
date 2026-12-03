begin;
create table public.fittrack_partner_invites (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now()
);
create table public.fittrack_partners (
  user_id uuid primary key references auth.users(id) on delete cascade,
  partner_id uuid not null references auth.users(id) on delete cascade,
  check(user_id<>partner_id)
);
alter table public.fittrack_partner_invites enable row level security;
alter table public.fittrack_partners enable row level security;
revoke all on public.fittrack_partner_invites, public.fittrack_partners from public, anon, authenticated;
grant all on public.fittrack_partner_invites, public.fittrack_partners to service_role;

create function public.fittrack_partner_accept(invite_hash text, accepting_user uuid)
returns void language plpgsql security definer set search_path='' as $$
declare owner uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(7183109);
  select owner_id into owner from public.fittrack_partner_invites
    where token_hash=invite_hash and created_at>now()-interval '7 days' for update;
  if owner is null or owner=accepting_user then raise exception 'Invalid or expired invitation'; end if;
  if exists(select 1 from public.fittrack_partners where user_id in (owner,accepting_user)) then
    raise exception 'One account is already connected';
  end if;
  insert into public.fittrack_partners(user_id,partner_id) values(owner,accepting_user),(accepting_user,owner);
  delete from public.fittrack_partner_invites where owner_id in (owner,accepting_user);
end;
$$;
create function public.fittrack_partner_disconnect(requesting_user uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(7183109);
  delete from public.fittrack_partners where user_id=requesting_user or partner_id=requesting_user;
  delete from public.fittrack_partner_invites where owner_id=requesting_user;
end;
$$;
revoke all on function public.fittrack_partner_accept(text,uuid), public.fittrack_partner_disconnect(uuid) from public,anon,authenticated;
grant execute on function public.fittrack_partner_accept(text,uuid), public.fittrack_partner_disconnect(uuid) to service_role;
commit;
