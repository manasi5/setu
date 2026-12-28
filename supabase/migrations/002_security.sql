create function public.is_member(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships where org_id = org and user_id = (select auth.uid()))
$$;

do $$ declare t text; begin
  foreach t in array array['orgs','memberships','customers','operators','cases','case_files','questions',
                           'invites','evidence','replies','promises','ai_usage','events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy member_read on public.%I for select to authenticated using (public.is_member(%s))',
                   t, case when t = 'orgs' then 'id' else 'org_id' end);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  -- Tables members write to directly. Everything else changes only through functions below or the Edge Functions.
  foreach t in array array['customers','operators','cases','case_files','promises'] loop
    execute format('create policy member_insert on public.%I for insert to authenticated with check (public.is_member(org_id))', t);
    execute format('grant insert on public.%I to authenticated', t);
  end loop;
  foreach t in array array['customers','operators','promises','questions'] loop
    execute format('create policy member_delete on public.%I for delete to authenticated using (public.is_member(org_id))', t);
    execute format('grant delete on public.%I to authenticated', t);
  end loop;
  foreach t in array array['customers','operators','cases','evidence','replies','promises'] loop
    execute format('create policy member_update on public.%I for update to authenticated using (public.is_member(org_id)) with check (public.is_member(org_id))', t);
  end loop;
end $$;

drop policy member_insert on public.case_files;
create policy member_insert on public.case_files for insert to authenticated
  with check (public.is_member(org_id) and path like org_id || '/' || case_id || '/%');
create policy member_update on public.orgs for update to authenticated using (public.is_member(id)) with check (public.is_member(id));
create policy member_log on public.events for insert to authenticated
  with check (user_id = (select auth.uid()) and (org_id is null or public.is_member(org_id)));
grant insert on public.events to authenticated;
grant usage on all sequences in schema public to authenticated, service_role;

-- Column-level rights: status, approval and extraction flags cannot be set from the browser.
grant update (name, allow_shared_ai) on public.orgs to authenticated;
grant update (name, contact_name, contact_email, contact_phone) on public.customers to authenticated;
grant update (name, phone, language) on public.operators to authenticated;
grant update (part_name, part_number, lot_number, defect, qty_sent, qty_rejected, rejected_on, reply_due, unclear_fields)
  on public.cases to authenticated;
revoke insert on public.cases from authenticated;
grant insert (org_id, customer_id, source_text) on public.cases to authenticated;
grant update (review, text_en) on public.evidence to authenticated;
grant update (statements) on public.replies to authenticated;
grant update (text, due_on, done_at) on public.promises to authenticated;

create function public.create_org(org_name text, person_name text, ref text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
  select org_id into new_id from public.memberships where user_id = auth.uid() limit 1;
  if new_id is not null then return new_id; end if;
  insert into public.orgs (name, referred_by) values (trim(org_name), left(ref, 8)) returning id into new_id;
  insert into public.memberships (org_id, user_id, full_name) values (new_id, auth.uid(), trim(person_name));
  return new_id;
end $$;

-- A statement may only say "confirmed" while accepted evidence from the same case backs it.
create function public.guard_reply() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s jsonb; fixed jsonb := '[]'; ids uuid[]; good integer;
begin
  if tg_op = 'UPDATE' and old.approved_at is not null then
    raise exception 'An approved reply cannot be changed';
  end if;
  if jsonb_typeof(new.statements) <> 'array' or jsonb_array_length(new.statements) > 60 then
    raise exception 'Invalid reply';
  end if;
  for s in select * from jsonb_array_elements(new.statements) loop
    if coalesce(s->>'status', '') not in ('confirmed', 'not_confirmed', 'owner')
       or coalesce(s->>'section', '') not in ('problem', 'containment', 'cause', 'action')
       or char_length(coalesce(s->>'text', '')) not between 1 and 2000 then
      raise exception 'Invalid statement';
    end if;
    if s->>'status' = 'confirmed' then
      ids := array(select jsonb_array_elements_text(coalesce(s->'evidence_ids', '[]'))::uuid);
      select count(*) into good from public.evidence e
        where e.id = any(ids) and e.case_id = new.case_id and e.review = 'accepted';
      if cardinality(ids) = 0 or good <> cardinality(ids) then
        s := jsonb_set(s, '{status}', '"not_confirmed"');
      end if;
    end if;
    fixed := fixed || jsonb_build_array(s);
  end loop;
  new.statements := fixed;
  return new;
end $$;
create trigger guard_reply before insert or update on public.replies for each row execute function public.guard_reply();

create function public.guard_evidence() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select status from public.cases where id = new.case_id) = 'approved' then
    raise exception 'This reply is approved. Reopen the rejection to change answers';
  end if;
  if new.text_en is distinct from old.text_en then new.text_edited := true; end if;
  return new;
end $$;
create trigger guard_evidence before update on public.evidence for each row execute function public.guard_evidence();

create function public.approve_reply(reply uuid) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare r public.replies; stamp timestamptz := now();
begin
  select * into r from public.replies where id = reply for update;
  if r.id is null or not public.is_member(r.org_id) then raise exception 'Reply not found'; end if;
  if r.approved_at is not null then return r.approved_at; end if;
  if jsonb_array_length(r.statements) = 0 then raise exception 'The reply is empty'; end if;
  if exists (select 1 from public.replies n where n.case_id = r.case_id and n.created_at > r.created_at) then
    raise exception 'There is a newer reply for this rejection';
  end if;
  update public.replies set approved_by = auth.uid(), approved_at = stamp where id = reply;
  update public.cases set status = 'approved', approved_at = stamp where id = r.case_id;
  return stamp;
end $$;

create function public.reopen_case(target uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.cases set status = 'review', approved_at = null
    where id = target and status = 'approved' and public.is_member(org_id);
  if not found then raise exception 'Rejection not found'; end if;
end $$;

create function public.log_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.events (user_id, name) values (new.id, 'signed_up');
  return new;
end $$;
create trigger setu_log_signup after insert on auth.users for each row execute function public.log_signup();

revoke execute on all functions in schema public from public, anon;
grant execute on function public.is_member, public.create_org, public.approve_reply, public.reopen_case to authenticated, service_role;

-- Files live at <org>/<case>/<file> in one private bucket.
insert into storage.buckets (id, name, public, file_size_limit) values ('case-files', 'case-files', false, 10485760)
  on conflict (id) do nothing;
create policy setu_files_read on storage.objects for select to authenticated
  using (bucket_id = 'case-files' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy setu_files_add on storage.objects for insert to authenticated
  with check (bucket_id = 'case-files' and public.is_member(((storage.foldername(name))[1])::uuid));
