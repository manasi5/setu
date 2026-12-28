-- Software never confirms a cause or a future action, and a source must be accepted evidence from the same case.
create or replace function public.guard_reply() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s jsonb; fixed jsonb := '[]'; asked text[]; good jsonb;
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
    asked := array(select jsonb_array_elements_text(coalesce(s->'evidence_ids', '[]')));
    select coalesce(jsonb_agg(e.id), '[]') into good from public.evidence e
      where e.id::text = any(asked) and e.case_id = new.case_id and e.review = 'accepted';
    if s->>'status' = 'confirmed' and (s->>'section' in ('cause', 'action')
       or cardinality(asked) = 0 or jsonb_array_length(good) <> cardinality(asked)) then
      s := jsonb_set(s, '{status}', '"not_confirmed"');
    end if;
    fixed := fixed || jsonb_build_array(jsonb_set(s, '{evidence_ids}', good));
  end loop;
  new.statements := fixed;
  return new;
end $$;

-- Evidence stays while an approved reply rests on the case. Deleting the whole case still works,
-- because by then the case row is already gone.
create function public.keep_evidence() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.cases where id = old.case_id)
     and exists (select 1 from public.replies where case_id = old.case_id and approved_at is not null) then
    raise exception 'An approved reply uses the evidence in this case, so it cannot be deleted';
  end if;
  return old;
end $$;
create trigger keep_evidence before delete on public.evidence for each row execute function public.keep_evidence();
revoke execute on function public.keep_evidence() from public, anon, authenticated;
