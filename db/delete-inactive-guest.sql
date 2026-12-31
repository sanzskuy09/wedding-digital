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
