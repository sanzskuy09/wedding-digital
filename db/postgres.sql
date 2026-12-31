begin;

-- Skema Postgres untuk RSVP dan undangan. Terapkan sekali pada database kosong.
create table public.rsvps (
  id uuid primary key,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  attendance text not null check (attendance in ('yes', 'no')),
  guests smallint not null,
  message text not null default '' check (char_length(message) <= 1000),
  created_at timestamptz not null default now(),
  constraint rsvps_guest_count check (
    (attendance = 'yes' and guests between 1 and 3)
    or (attendance = 'no' and guests = 0)
  ),
  constraint rsvps_submission_id check (
    id::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  )
);


-- Daftar tamu dan sesi.
create table public.wedding_invitations (
  id uuid primary key default gen_random_uuid(),
  link text not null unique default replace(gen_random_uuid()::text, '-', ''),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  quota smallint not null check (quota between 1 and 3),
  code_hash text not null check (code_hash ~ '^[a-f0-9]{64}$'),
  active boolean not null default true,
  failed_attempts integer not null default 0,
  retry_after timestamptz,
  created_at timestamptz not null default now()
);
create table public.wedding_sessions (
  token_hash text primary key,
  invitation_id uuid not null references public.wedding_invitations(id),
  code_hash text not null,
  expires_at timestamptz not null
);
create index wedding_sessions_invitation_idx on public.wedding_sessions (invitation_id);

alter table public.rsvps add column invitation_id uuid unique references public.wedding_invitations(id);

-- Dijalankan pemilik lewat psql. Only the hash stays in the guest table.
create function public.wedding_issue_invitation(guest_name text, guest_quota integer)
returns table (invite_link text, access_code text)
language plpgsql security invoker set search_path = '' as $$
declare
  code text := upper(left(replace(gen_random_uuid()::text, '-', ''), 12));
begin
  insert into public.wedding_invitations as i (name, quota, code_hash)
  values (btrim(guest_name), guest_quota, encode(sha256(convert_to(code, 'UTF8')), 'hex'))
  returning i.link into invite_link;
  access_code := substr(code, 1, 4) || '-' || substr(code, 5, 4) || '-' || substr(code, 9, 4);
  return next;
end;
$$;

create function public.wedding_unlock(p_link text, p_code text, p_session_hash text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  guest public.wedding_invitations%rowtype;
begin
  select * into guest from public.wedding_invitations where link = p_link and active for update;
  if not found then return '{"status":"denied"}'; end if;
  if guest.retry_after > now() then return '{"status":"limited"}'; end if;
  if p_code is null or guest.code_hash <> encode(sha256(convert_to(p_code, 'UTF8')), 'hex') then
    update public.wedding_invitations set
      failed_attempts = case when failed_attempts >= 4 then 0 else failed_attempts + 1 end,
      retry_after = case when failed_attempts >= 4 then now() + interval '10 minutes' end
      where id = guest.id;
    return '{"status":"denied"}';
  end if;
  update public.wedding_invitations set failed_attempts = 0, retry_after = null where id = guest.id;
  delete from public.wedding_sessions where invitation_id = guest.id and expires_at <= now();
  insert into public.wedding_sessions (token_hash, invitation_id, code_hash, expires_at)
    values (p_session_hash, guest.id, guest.code_hash, now() + interval '7 days');
  return '{"status":"ok"}';
end;
$$;

create function public.wedding_guest(p_link text, p_session_hash text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'name', i.name, 'quota', i.quota,
    'rsvp', case when r.id is not null then
      jsonb_build_object('attendance', r.attendance, 'guests', r.guests, 'message', r.message)
    end
  )
  from public.wedding_invitations i
  join public.wedding_sessions s on s.invitation_id = i.id and s.code_hash = i.code_hash
  left join public.rsvps r on r.invitation_id = i.id
  where i.link = p_link and i.active and s.token_hash = p_session_hash and s.expires_at > now();
$$;

create function public.wedding_save_rsvp(p_link text, p_session_hash text, p_attendance text, p_guests integer, p_message text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  guest public.wedding_invitations%rowtype;
begin
  select i.* into guest from public.wedding_invitations i
  join public.wedding_sessions s on s.invitation_id = i.id and s.code_hash = i.code_hash
  where i.link = p_link and i.active and s.token_hash = p_session_hash and s.expires_at > now()
  for update of i;
  if not found then return '{"status":"denied"}'; end if;
  if p_attendance is null or p_attendance not in ('yes', 'no') or p_guests is null
    or (p_attendance = 'yes' and p_guests not between 1 and guest.quota)
    or (p_attendance = 'no' and p_guests <> 0) then return '{"status":"quota"}'; end if;
  insert into public.rsvps (id, invitation_id, name, attendance, guests, message)
    values (gen_random_uuid(), guest.id, guest.name, p_attendance, p_guests, btrim(p_message))
  on conflict (invitation_id) do update set
    name = excluded.name, attendance = excluded.attendance, guests = excluded.guests, message = excluded.message;
  return '{"status":"ok"}';
end;
$$;




create table public.wedding_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 50)
);
create unique index wedding_groups_name_idx on public.wedding_groups (lower(name));
create table public.wedding_admin_sessions (
  token_hash text primary key check (token_hash ~ '^[a-f0-9]{64}$'),
  credential_hash text not null check (credential_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null
);
create table public.wedding_settings (
  id boolean primary key default true check (id),
  rsvp_deadline date,
  admin_failed_attempts smallint not null default 0 check (admin_failed_attempts between 0 and 4),
  admin_retry_after timestamptz
);
insert into public.wedding_settings default values;
alter table public.wedding_invitations add column group_id uuid references public.wedding_groups(id) on delete restrict;
alter table public.wedding_invitations add column sent boolean not null default false;
alter table public.wedding_invitations add column code_revision integer not null default 1;
alter table public.rsvps add column filled_by_admin boolean not null default false;
alter table public.rsvps add column revision integer not null default 1;
alter table public.rsvps add column updated_at timestamptz;

create function public.wedding_rsvp_closed(p_deadline date, p_at timestamptz)
returns boolean language sql immutable security invoker set search_path = '' as $$
  select coalesce(p_at >= (p_deadline + 1)::timestamp at time zone 'Asia/Jakarta', false);
$$;

create or replace function public.wedding_guest(p_link text, p_session_hash text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'name', i.name, 'quota', i.quota,
    'rsvp', case when r.id is not null then
      jsonb_build_object('attendance', r.attendance, 'guests', r.guests, 'message', r.message)
    end,
    'rsvpDeadline', w.rsvp_deadline, 'rsvpClosed', public.wedding_rsvp_closed(w.rsvp_deadline, now())
  )
  from public.wedding_invitations i
  join public.wedding_sessions s on s.invitation_id = i.id and s.code_hash = i.code_hash
  left join public.rsvps r on r.invitation_id = i.id
  left join public.wedding_settings w on true
  where i.link = p_link and i.active and s.token_hash = p_session_hash and s.expires_at > now();
$$;

create or replace function public.wedding_save_rsvp(p_link text, p_session_hash text, p_attendance text, p_guests integer, p_message text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  guest public.wedding_invitations%rowtype;
  deadline date;
begin
  select * into guest from public.wedding_invitations where link = p_link for update;
  if not found or not guest.active or not exists (
    select from public.wedding_sessions
    where invitation_id = guest.id and token_hash = p_session_hash
      and code_hash = guest.code_hash and expires_at > clock_timestamp()
  ) then return '{"status":"denied"}'; end if;
  select rsvp_deadline into deadline from public.wedding_settings for share;
  if public.wedding_rsvp_closed(deadline, clock_timestamp()) then return '{"status":"closed"}'; end if;
  if p_attendance is null or p_attendance not in ('yes', 'no') or p_guests is null
    or (p_attendance = 'yes' and p_guests not between 1 and guest.quota)
    or (p_attendance = 'no' and p_guests <> 0) then return '{"status":"quota"}'; end if;
  insert into public.rsvps as r (id, invitation_id, name, attendance, guests, message, updated_at)
    values (gen_random_uuid(), guest.id, guest.name, p_attendance, p_guests, btrim(p_message), clock_timestamp())
  on conflict (invitation_id) do update set
    name = excluded.name, attendance = excluded.attendance, guests = excluded.guests, message = excluded.message,
    filled_by_admin = false, revision = r.revision + 1, updated_at = excluded.updated_at;
  return '{"status":"ok"}';
end;
$$;
create function public.wedding_rsvp_json(r public.rsvps)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select case when r.id is null then null else jsonb_build_object(
    'attendance', r.attendance, 'guests', r.guests, 'message', r.message,
    'filledByAdmin', r.filled_by_admin, 'revision', r.revision,
    'updatedAt', to_char(r.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  ) end;
$$;

create function public.wedding_admin_login(p_valid boolean, p_token text, p_credential text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare settings public.wedding_settings%rowtype;
begin
  select * into strict settings from public.wedding_settings for update;
  if settings.admin_retry_after > clock_timestamp() then return '{"status":"limited"}'; end if;
  if p_valid is not true then
    update public.wedding_settings set
      admin_failed_attempts = case when settings.admin_failed_attempts >= 4 then 0 else settings.admin_failed_attempts + 1 end,
      admin_retry_after = case when settings.admin_failed_attempts >= 4 then clock_timestamp() + interval '10 minutes' end;
    return '{"status":"denied"}';
  end if;
  update public.wedding_settings set admin_failed_attempts = 0, admin_retry_after = null;
  delete from public.wedding_admin_sessions where expires_at <= clock_timestamp() or credential_hash <> p_credential;
  insert into public.wedding_admin_sessions (token_hash, credential_hash, expires_at)
    values (p_token, p_credential, clock_timestamp() + interval '24 hours');
  return '{"status":"ok"}';
end;
$$;

create function public.wedding_admin_create_guest(p_id uuid, p_name text, p_quota integer, p_group uuid, p_allow_duplicate boolean, p_code_hash text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare guest public.wedding_invitations%rowtype;
begin
  perform pg_advisory_xact_lock(hashtext('wedding_guest_name'));
  if exists (select from public.wedding_invitations where id = p_id) then return '{"status":"exists"}'; end if;
  if p_group is not null and not exists (select from public.wedding_groups where id = p_group) then return '{"status":"group_missing"}'; end if;
  if not p_allow_duplicate and exists (select from public.wedding_invitations where lower(btrim(name)) = lower(p_name)) then return '{"status":"duplicate"}'; end if;
  insert into public.wedding_invitations (id, name, quota, group_id, code_hash) values (p_id, p_name, p_quota, p_group, p_code_hash) returning * into guest;
  return jsonb_build_object('status', 'ok', 'guest', jsonb_build_object('id', guest.id, 'name', guest.name, 'link', guest.link));
end;
$$;

create function public.wedding_admin_update_guest(p_id uuid, p_name text, p_quota integer, p_group uuid, p_allow_duplicate boolean)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare guest public.wedding_invitations%rowtype;
begin
  select * into guest from public.wedding_invitations where id = p_id for update;
  if not found then return '{"status":"missing"}'; end if;
  if p_group is not null and not exists (select from public.wedding_groups where id = p_group) then return '{"status":"group_missing"}'; end if;
  if lower(p_name) <> lower(btrim(guest.name)) then
    perform pg_advisory_xact_lock(hashtext('wedding_guest_name'));
    if not p_allow_duplicate and exists (select from public.wedding_invitations where lower(btrim(name)) = lower(p_name)) then return '{"status":"duplicate"}'; end if;
  end if;
  if p_quota <> guest.quota and exists (select from public.rsvps where invitation_id = p_id and attendance = 'yes' and guests > p_quota) then return '{"status":"quota"}'; end if;
  update public.wedding_invitations set name = p_name, quota = p_quota, group_id = p_group where id = p_id;
  return '{"status":"ok"}';
end;
$$;

create function public.wedding_admin_new_code(p_id uuid, p_revision integer, p_code_hash text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare guest public.wedding_invitations%rowtype;
begin
  select * into guest from public.wedding_invitations where id = p_id for update;
  if not found then return '{"status":"missing"}'; end if;
  if guest.code_revision <> p_revision then return '{"status":"conflict"}'; end if;
  update public.wedding_invitations set code_hash = p_code_hash, code_revision = code_revision + 1, sent = false, failed_attempts = 0, retry_after = null where id = p_id;
  return jsonb_build_object('status', 'ok', 'guest', jsonb_build_object('id', guest.id, 'name', guest.name, 'link', guest.link));
end;
$$;

create function public.wedding_admin_save_rsvp(p_id uuid, p_attendance text, p_guests integer, p_revision integer)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare guest public.wedding_invitations%rowtype; answer public.rsvps%rowtype;
begin
  select * into guest from public.wedding_invitations where id = p_id for update;
  if not found then return '{"status":"missing"}'; end if;
  if not guest.active then return '{"status":"inactive"}'; end if;
  select * into answer from public.rsvps where invitation_id = p_id;
  if answer.revision is distinct from p_revision then return jsonb_build_object('status', 'conflict', 'rsvp', public.wedding_rsvp_json(answer)); end if;
  if p_attendance = 'yes' and p_guests > guest.quota then return '{"status":"quota"}'; end if;
  insert into public.rsvps as r (id, invitation_id, name, attendance, guests, message, filled_by_admin, updated_at)
    values (gen_random_uuid(), p_id, guest.name, p_attendance, p_guests, '', true, clock_timestamp())
  on conflict (invitation_id) do update set name = excluded.name, attendance = excluded.attendance, guests = excluded.guests,
    filled_by_admin = true, revision = r.revision + 1, updated_at = excluded.updated_at;
  return '{"status":"ok"}';
end;
$$;

create function public.wedding_admin_rename_group(p_id uuid, p_name text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  update public.wedding_groups set name = p_name where id = p_id;
  if not found then return '{"status":"missing"}'; end if;
  return '{"status":"ok"}';
exception when unique_violation then return '{"status":"taken"}';
end;
$$;

create function public.wedding_admin_dashboard()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'summary', (select jsonb_build_object(
      'active', count(*) filter (where i.active),
      'attending', count(*) filter (where i.active and r.attendance = 'yes'),
      'attendingPeople', coalesce(sum(r.guests) filter (where i.active and r.attendance = 'yes'), 0),
      'declined', count(*) filter (where i.active and r.attendance = 'no'),
      'unanswered', count(*) filter (where i.active and r.id is null),
      'unsent', count(*) filter (where i.active and not i.sent),
      'inactive', count(*) filter (where not i.active)
    ) from public.wedding_invitations i left join public.rsvps r on r.invitation_id = i.id),
    'rsvpDeadline', (select rsvp_deadline from public.wedding_settings),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by lower(name), id), '[]'::jsonb) from public.wedding_groups),
    'guests', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', i.id, 'name', i.name, 'quota', i.quota, 'groupId', i.group_id, 'active', i.active, 'sent', i.sent,
      'link', i.link, 'codeRevision', i.code_revision, 'rsvp', public.wedding_rsvp_json(r)
    ) order by lower(i.name), i.created_at, i.id), '[]'::jsonb)
    from public.wedding_invitations i left join public.rsvps r on r.invitation_id = i.id)
  );
$$;

create or replace function public.wedding_admin_delete_guest(p_id uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare is_active boolean;
begin
  select active into is_active from public.wedding_invitations where id = p_id for update;
  if not found then return '{"status":"missing"}'; end if;
  if is_active then return '{"status":"active"}'; end if;
  delete from public.wedding_sessions where invitation_id = p_id;
  delete from public.rsvps where invitation_id = p_id;
  delete from public.wedding_invitations where id = p_id;
  return '{"status":"ok"}';
end;
$$;

commit;
