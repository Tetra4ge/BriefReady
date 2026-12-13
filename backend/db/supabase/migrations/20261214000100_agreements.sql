-- Signed brief versions: the sign link remembers which exact content it was made for,
-- and signing checks that the version is still that one.
alter table public.portal_link add column if not exists content_hash text;

-- A version that has been sent can no longer change its content; a new edit makes a new version.
create function br_freeze_sent_brief() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status = 'sent' and (new.snapshot is distinct from old.snapshot or new.content_hash is distinct from old.content_hash) then
    raise exception 'a sent brief version cannot be changed' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger br_freeze_sent_brief before update on public.brief_version
  for each row execute function br_freeze_sent_brief();

-- What the signing page shows. `state` is one of: ready, signed, outdated, expired, not_found.
create function br_portal_brief(token text)
returns table (
  state text,
  version_number integer,
  snapshot jsonb,
  content_hash text,
  signed_by_name text,
  signed_at timestamptz,
  project_title text,
  freelancer_name text,
  expires_at timestamptz
)
language plpgsql security definer set search_path = '' as $$
declare
  link public.portal_link;
  v public.brief_version;
  p_title text;
  w_name text;
begin
  select * into link from public.portal_link
  where token_hash = encode(extensions.digest(token, 'sha256'), 'hex') and brief_version_id is not null
  limit 1;
  if link.id is null then
    return query select 'not_found'::text, null::integer, null::jsonb, null::text, null::text, null::timestamptz, ''::text, ''::text, null::timestamptz;
    return;
  end if;
  select * into v from public.brief_version where id = link.brief_version_id;
  select p.title, w.name into p_title, w_name
  from public.project p join public.workspace w on w.id = p.workspace_id where p.id = link.project_id;

  return query select
    case
      when link.revoked or link.expires_at <= now() then 'expired'
      when v.status = 'signed' then 'signed'
      when v.status = 'sent' and v.content_hash is not distinct from link.content_hash then 'ready'
      else 'outdated'
    end,
    v.number, v.snapshot, v.content_hash, v.signed_by_name, v.signed_at,
    coalesce(p_title, ''), coalesce(w_name, 'the freelancer'), link.expires_at;
end $$;

-- The old two-argument version had no hash check.
drop function br_portal_sign(text, text);

create function br_portal_sign(token text, signer text, comment text default null)
returns table (version_number integer, signed_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  link public.portal_link;
  v public.brief_version;
  name text := trim(coalesce(signer, ''));
  note text := left(trim(coalesce(comment, '')), 2000);
  at timestamptz := now();
  new_source_id uuid;
  q_line text;
begin
  link := public.br_portal_link_for(token);
  if link.id is null or link.brief_version_id is null then
    raise exception 'this link is not valid' using errcode = 'insufficient_privilege';
  end if;
  if link.submitted_at is not null then
    raise exception 'this brief is already signed' using errcode = 'check_violation';
  end if;
  if char_length(name) not between 1 and 120 then
    raise exception 'a name is required to sign' using errcode = 'check_violation';
  end if;

  select * into v from public.brief_version where id = link.brief_version_id;
  if v.status <> 'sent' or v.content_hash is distinct from link.content_hash then
    raise exception 'This brief changed; ask for the latest link' using errcode = 'check_violation';
  end if;

  update public.brief_version set status = 'superseded'
  where project_id = link.project_id and status = 'signed' and id <> v.id;
  update public.brief_version set status = 'signed', signed_by_name = name, signed_at = at where id = v.id;
  update public.project set status = 'signed', signed_brief_version = v.number, updated_at = at
  where id = link.project_id;
  update public.portal_link set submitted_at = at where id = link.id;

  insert into public.audit_event (workspace_id, project_id, actor_kind, actor_id, action, entity, entity_id)
  values (link.workspace_id, link.project_id, 'client', link.id::text, 'sign', 'brief_version', v.id);
  perform public.br_emit_portal_event('brief.signed', link.project_id, link.workspace_id, link.id,
    jsonb_build_object('version', v.number));

  -- an optional comment becomes a client source, analysed like any answer
  if note <> '' then
    q_line := 'Comment on brief version ' || v.number || ': ' || note;
    insert into public.source (workspace_id, project_id, kind, author, channel_label, plain_text, extraction_meta, status, received_at)
    values (link.workspace_id, link.project_id, 'portal_answer', 'client', 'Brief signature comment', q_line,
            jsonb_build_object('hints', jsonb_build_array(jsonb_build_object(
              'start', 0, 'end', public.br_utf16_length(q_line), 'kind', 'line', 'speaker', 'client'))),
            'pending', at)
    returning id into new_source_id;
    perform public.br_emit_portal_event('source.created', link.project_id, link.workspace_id, link.id,
      jsonb_build_object('sourceId', new_source_id, 'kind', 'portal_answer', 'author', 'client'));
  end if;

  return query select v.number, at;
end $$;

revoke all on function public.br_portal_brief(text), public.br_portal_sign(text, text, text)
  from public, anon, authenticated;
grant execute on function public.br_portal_brief(text), public.br_portal_sign(text, text, text) to br_portal;
