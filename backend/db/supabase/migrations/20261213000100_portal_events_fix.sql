-- The portal functions wrote to outbox columns that do not exist and left
-- `opened_at` ambiguous. Events now go through one helper that writes the same
-- envelope as writeEvent() in backend/db/src/outbox.ts. The submitted answers are
-- stored as a source whose structure hints sit in `extraction_meta` and match
-- the StructureHint contract (the `speaker` enum has no `system` value, so the
-- question lines are `unknown`, never the client).
create or replace function public.br_emit_portal_event(
  event_type text,
  project_id uuid,
  workspace_id uuid,
  link_id uuid,
  event_payload jsonb
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  event_id uuid := gen_random_uuid();
  at timestamptz := now();
begin
  insert into public.outbox (id, aggregate_type, aggregate_id, workspace_id, event_type, payload, occurred_at)
  values (
    event_id,
    'project',
    project_id,
    workspace_id,
    event_type,
    jsonb_build_object(
      'event_id', event_id,
      'event_type', event_type,
      'schema_version', 1,
      'project_id', project_id,
      'workspace_id', workspace_id,
      'occurred_at', to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'actor', jsonb_build_object('kind', 'client', 'id', link_id::text),
      'trace_parent', '00-00000000000000000000000000000000-0000000000000001-01',
      'payload', event_payload
    ),
    at
  );
end $$;

revoke all on function public.br_emit_portal_event(text, uuid, uuid, uuid, jsonb) from public, anon, authenticated, br_portal;

create or replace function public.br_portal_get(token text)
returns table (
  link_id uuid,
  project_title text,
  freelancer_name text,
  expires_at timestamptz,
  submitted_at timestamptz,
  opened_at timestamptz,
  status text
)
language plpgsql security definer set search_path = '' as $$
declare
  link public.portal_link;
  p_title text;
  w_name text;
  first_open boolean := false;
begin
  select * into link
  from public.portal_link
  where token_hash = encode(extensions.digest(token, 'sha256'), 'hex')
  limit 1;

  if link.id is null then
    return query select null::uuid, ''::text, ''::text, null::timestamptz, null::timestamptz, null::timestamptz, 'not_found'::text;
    return;
  end if;

  select p.title, w.name into p_title, w_name
  from public.project p
  join public.workspace w on w.id = p.workspace_id
  where p.id = link.project_id;

  if link.revoked or link.expires_at <= now() then
    return query select link.id, coalesce(p_title, ''), coalesce(w_name, 'the freelancer'), link.expires_at, link.submitted_at, link.opened_at, 'expired'::text;
    return;
  end if;

  if link.opened_at is null then
    update public.portal_link as pl set opened_at = now() where pl.id = link.id and pl.opened_at is null;
    if found then
      first_open := true;
      link.opened_at := now();
    end if;
  end if;

  if first_open then
    perform public.br_emit_portal_event('portal.opened', link.project_id, link.workspace_id, link.id,
      jsonb_build_object('linkId', link.id));
  end if;

  return query select link.id, coalesce(p_title, ''), coalesce(w_name, 'the freelancer'), link.expires_at, link.submitted_at, link.opened_at, 'active'::text;
end $$;

create or replace function public.br_portal_submit(token text, answers jsonb)
returns table (source_id uuid, answer_count integer)
language plpgsql security definer set search_path = '' as $$
declare
  link public.portal_link;
  entry jsonb;
  q_id uuid;
  q_text text;
  a_text text;
  plain_lines text[] := array[]::text[];
  hints jsonb := '[]'::jsonb;
  cursor_pos integer := 0;
  q_line text;
  a_line text;
  new_source_id uuid;
  answered integer := 0;
  answered_ids uuid[] := array[]::uuid[];
  rec record;
begin
  link := public.br_portal_link_for(token);
  if link.id is null then
    raise exception 'this link is not valid' using errcode = 'insufficient_privilege';
  end if;

  for rec in
    select
      q.id as question_id,
      q.text as question_text,
      left(trim(coalesce(e.value->>'text', '')), 2000) as answer_text
    from jsonb_array_elements(answers) as e(value)
    join public.question q
      on q.id = (e.value->>'questionId')::uuid
      and q.project_id = link.project_id
      and q.id = any (link.question_ids)
    where trim(coalesce(e.value->>'text', '')) <> ''
    order by q."position", q.created_at
  loop
    q_id := rec.question_id;
    q_text := rec.question_text;
    a_text := rec.answer_text;

    insert into public.portal_answer (workspace_id, portal_link_id, question_id, answer_text)
    values (link.workspace_id, link.id, q_id, a_text)
    on conflict (portal_link_id, question_id) do update set answer_text = excluded.answer_text;

    q_line := 'Question: ' || q_text;
    a_line := 'Answer: ' || a_text;

    hints := hints || jsonb_build_object(
      'start', cursor_pos,
      'end', cursor_pos + public.br_utf16_length(q_line),
      'kind', 'line',
      'speaker', 'unknown'
    );
    cursor_pos := cursor_pos + public.br_utf16_length(q_line) + 1;

    hints := hints || jsonb_build_object(
      'start', cursor_pos,
      'end', cursor_pos + public.br_utf16_length(a_line),
      'kind', 'line',
      'speaker', 'client'
    );
    cursor_pos := cursor_pos + public.br_utf16_length(a_line) + 1;

    plain_lines := array_append(plain_lines, q_line);
    plain_lines := array_append(plain_lines, a_line);
    answered_ids := array_append(answered_ids, q_id);
    answered := answered + 1;
  end loop;

  if answered = 0 then
    return query select null::uuid, 0;
    return;
  end if;

  insert into public.source (workspace_id, project_id, kind, author, channel_label, plain_text, extraction_meta, status, received_at)
  values (
    link.workspace_id,
    link.project_id,
    'portal_answer',
    'client',
    'Client portal',
    array_to_string(plain_lines, E'\n'),
    jsonb_build_object('hints', hints),
    'pending',
    now()
  )
  returning id into new_source_id;

  update public.question
  set status = 'answered', answered_by_source_id = new_source_id
  where id = any (answered_ids) and project_id = link.project_id;

  update public.portal_link set submitted_at = now() where id = link.id;

  perform public.br_emit_portal_event('portal.submitted', link.project_id, link.workspace_id, link.id,
    jsonb_build_object('linkId', link.id, 'answerCount', answered, 'sourceId', new_source_id));
  perform public.br_emit_portal_event('source.created', link.project_id, link.workspace_id, link.id,
    jsonb_build_object('sourceId', new_source_id, 'kind', 'portal_answer', 'author', 'client'));

  return query select new_source_id, answered;
end $$;

revoke all on function public.br_portal_get(text), public.br_portal_submit(text, jsonb) from public, anon, authenticated;
grant execute on function public.br_portal_get(text), public.br_portal_submit(text, jsonb) to br_portal;
