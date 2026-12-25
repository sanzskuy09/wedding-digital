-- Execute against a disposable PostgreSQL database after both schema files.
begin;
create temp table credentials as
select * from public.wedding_issue_invitation('Aziz & Partner', 2);
grant select on credentials to service_role;

do $$
begin
  if has_function_privilege('anon', 'public.wedding_guest(text,text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.wedding_issue_invitation(text,integer)', 'EXECUTE')
    or has_table_privilege('anon', 'public.wedding_invitations', 'SELECT')
    or has_column_privilege('anon', 'public.rsvps', 'name', 'INSERT')
  then raise exception 'Unexpected guest permissions'; end if;
end;
$$;

set local role service_role;
do $$
declare
  link_id text;
  code text;
  token text := repeat('a', 64);
  outcome jsonb;
begin
  select invite_link, replace(access_code, '-', '') into link_id, code from credentials;
  if public.wedding_guest(link_id, token) is not null then raise exception 'Link alone grants access'; end if;
  if public.wedding_unlock(link_id, 'ZZZZZZZZZZZZ', token)->>'status' is distinct from 'denied'
    then raise exception 'Wrong code grants access'; end if;
  if public.wedding_unlock(link_id, code, token)->>'status' is distinct from 'ok'
    then raise exception 'Valid code did not unlock'; end if;
  if public.wedding_guest(link_id, token)->>'quota' is distinct from '2'
    then raise exception 'Quota was not loaded'; end if;
  if public.wedding_guest(repeat('b', 32), token) is not null then raise exception 'Session crossed invitations'; end if;
  if public.wedding_save_rsvp(link_id, token, 'yes', 3, 'Exceeds quota')->>'status' is distinct from 'quota'
    then raise exception 'Quota not enforced'; end if;
  if public.wedding_save_rsvp(link_id, token, 'yes', 2, 'Hadir')->>'status' is distinct from 'ok'
    then raise exception 'RSVP failed'; end if;
  if public.wedding_save_rsvp(link_id, token, 'no', 0, 'Maaf')->>'status' is distinct from 'ok'
    then raise exception 'RSVP update failed'; end if;
  if (select count(*) from public.rsvps where invitation_id is not null) <> 1
    then raise exception 'Duplicate RSVP'; end if;
  outcome := public.wedding_guest(link_id, token);
  if outcome #>> '{rsvp,guests}' is distinct from '0' or outcome->>'name' is distinct from 'Aziz & Partner'
    then raise exception 'Saved RSVP or guest name differs'; end if;
  update public.wedding_invitations set active = false where link = link_id;
  if public.wedding_guest(link_id, token) is not null then raise exception 'Revoked session still grants access'; end if;
  update public.wedding_invitations set active = true where link = link_id;
  for attempt in 1..5 loop
    perform public.wedding_unlock(link_id, 'ZZZZZZZZZZZZ', repeat('c', 64));
  end loop;
  if public.wedding_unlock(link_id, code, repeat('c', 64))->>'status' is distinct from 'limited'
    then raise exception 'Repeated failures were not throttled'; end if;
end;
$$;

rollback;
