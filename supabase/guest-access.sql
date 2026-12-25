-- Apply once after schema.sql. Existing RSVP rows are preserved.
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
alter table public.wedding_invitations enable row level security;
alter table public.wedding_sessions enable row level security;
revoke all on public.wedding_invitations, public.wedding_sessions from public, anon, authenticated;
grant select, update on public.wedding_invitations to service_role;
grant select, insert, delete on public.wedding_sessions to service_role;

alter table public.rsvps add column invitation_id uuid unique references public.wedding_invitations(id);
grant select, insert, update on public.rsvps to service_role;

-- Run from the owner's SQL Editor. Only the hash stays in the guest table.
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
revoke all on function public.wedding_issue_invitation(text, integer) from public, anon, authenticated, service_role;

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

revoke all on function public.wedding_unlock(text, text, text), public.wedding_guest(text, text),
  public.wedding_save_rsvp(text, text, text, integer, text) from public, anon, authenticated;
grant execute on function public.wedding_unlock(text, text, text), public.wedding_guest(text, text),
  public.wedding_save_rsvp(text, text, text, integer, text) to service_role;
