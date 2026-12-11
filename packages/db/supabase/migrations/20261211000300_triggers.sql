create function br_touch() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;

create function br_revise() returns trigger language plpgsql set search_path = '' as $$
begin
  new.revision := old.revision + 1;
  return new;
end $$;

do $$
declare t text;
begin
  for t in select table_name from information_schema.columns
           where table_schema = 'public' and column_name = 'updated_at' loop
    execute format('create trigger br_touch before update on public.%I for each row execute function public.br_touch()', t);
  end loop;
  foreach t in array array['workspace_settings', 'item', 'question'] loop
    execute format('create trigger br_revise before update on public.%I for each row execute function public.br_revise()', t);
  end loop;
end $$;

-- Checked at commit, so ownership can move between two members in one transaction.
create function br_require_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.workspace w where w.id = old.workspace_id)
     and not exists (select 1 from public.member m where m.workspace_id = old.workspace_id and m.role = 'owner') then
    raise exception 'a workspace needs at least one owner' using errcode = 'check_violation';
  end if;
  return null;
end $$;
create constraint trigger br_require_owner after update or delete on member
  deferrable initially deferred for each row execute function br_require_owner();

-- The guard counts positions in UTF-16 code units, as JavaScript does.
create function br_utf16_length(value text) returns integer
language sql immutable set search_path = '' as $$
  select coalesce(sum(case when ascii(c) > 65535 then 2 else 1 end), 0)::integer
  from string_to_table(value, null) as c
$$;

create function br_utf16_substr(value text, from_unit integer, to_unit integer) returns text
language sql immutable set search_path = '' as $$
  select coalesce(string_agg(c, '' order by n), '')
  from (
    select c, n, w, sum(w) over (order by n) - w as at
    from (
      select c, n, case when ascii(c) > 65535 then 2 else 1 end as w
      from string_to_table(value, null) with ordinality as s(c, n)
    ) units
  ) placed
  where at >= from_unit and at + w <= to_unit
$$;

-- The storage-layer repeat of the guard: no code path can store an unverified quote.
create function br_check_evidence() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  segment_text text;
  segment_project uuid;
  item_project uuid;
begin
  select g.text, s.project_id into segment_text, segment_project
    from public.segment g join public.source s on s.id = g.source_id
    where g.id = new.segment_id;
  select i.project_id into item_project
    from public.item_version v join public.item i on i.id = v.item_id
    where v.id = new.item_version_id;
  if segment_project is distinct from item_project then
    raise exception 'evidence points at a segment of another project' using errcode = 'check_violation';
  end if;
  if public.br_utf16_length(new.quote) <> new."end" - new.start
     or public.br_utf16_substr(segment_text, new.start, new."end") is distinct from new.quote then
    raise exception 'evidence quote does not match the segment text' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger br_check_evidence before insert or update on evidence
  for each row execute function br_check_evidence();

create function br_freeze_signed_brief() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status = 'signed' or (old.status = 'superseded' and old.signed_at is not null) then
    if not (old.status = 'signed' and new.status = 'superseded'
            and to_jsonb(new) - 'status' - 'updated_at' = to_jsonb(old) - 'status' - 'updated_at') then
      raise exception 'a signed brief version cannot be changed' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;
create trigger br_freeze_signed_brief before update on brief_version
  for each row execute function br_freeze_signed_brief();

create function br_append_only() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'audit_event is append only' using errcode = 'insufficient_privilege';
end $$;
create trigger br_append_only before update or delete on audit_event
  for each row execute function br_append_only();
create trigger br_no_truncate before truncate on audit_event
  for each statement execute function br_append_only();

-- Must agree with topicFor() in packages/contracts.
create function br_topic(event_type text) returns text language sql immutable set search_path = '' as $$
  select case split_part(event_type, '.', 1)
    when 'source' then 'br.sources'
    when 'call' then 'br.calls'
    when 'analysis' then 'br.analysis'
    when 'items' then 'br.analysis'
    when 'questions' then 'br.analysis'
    when 'tensions' then 'br.analysis'
    when 'portal' then 'br.client'
    when 'approval' then 'br.client'
    when 'brief' then 'br.briefs'
    when 'changerequest' then 'br.briefs'
    when 'retention' then 'br.system'
    when 'evaluation' then 'br.system'
  end
$$;

create function br_set_topic() returns trigger language plpgsql set search_path = '' as $$
begin
  new.topic := public.br_topic(new.event_type);
  return new;
end $$;
create trigger br_set_topic before insert on outbox
  for each row execute function br_set_topic();
