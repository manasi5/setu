-- Each person's own name and photo. The photo is a small JPEG made in the browser, so it needs no storage bucket.
alter table public.memberships add column photo text
  check (char_length(photo) <= 150000 and photo ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$');
create policy own_profile on public.memberships for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- Only these two columns: a person cannot change their role or workshop.
grant update (full_name, photo) on public.memberships to authenticated;
