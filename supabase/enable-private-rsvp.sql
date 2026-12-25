-- Apply after the private Vercel deployment passes verification.
-- Keep historical RSVP rows. Disable direct inserts used by older deployments.
revoke insert (id, name, attendance, guests, message) on public.rsvps from anon, authenticated;
revoke insert on public.rsvps from anon, authenticated;
