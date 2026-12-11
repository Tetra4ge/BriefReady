-- Roles (data-model-v2.md section 3). Passwords are set outside migrations, per environment.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'br_member') then create role br_member nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'br_portal') then create role br_portal nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'br_api') then create role br_api login noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'br_internal') then create role br_internal login bypassrls; end if;
  if not exists (select 1 from pg_roles where rolname = 'br_debezium') then create role br_debezium login replication; end if;
end $$;
grant br_member, br_portal to br_api;
grant usage on schema public to br_member, br_portal, br_internal, br_debezium;
grant usage on schema extensions to br_member, br_internal;

-- Supabase's own roles get nothing: the hosted Data API cannot write around the services.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;

create function br_claim(name text) returns text language sql stable set search_path = '' as $$
  select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> name
$$;
create function br_user_id() returns uuid language sql stable set search_path = '' as $$
  select public.br_claim('sub')::uuid
$$;

-- Security definer: the policies on member would otherwise recurse into themselves.
create function br_workspaces(roles public.member_role[]) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(workspace_id), '{}') from public.member
  where user_id = public.br_user_id() and role = any (roles)
$$;

do $$
declare
  t text;
  anyone constant text := 'workspace_id = any ((select public.br_workspaces(''{owner,editor,viewer}''))::uuid[])';
  writer constant text := 'workspace_id = any ((select public.br_workspaces(''{owner,editor}''))::uuid[])';
  owner constant text := 'workspace_id = any ((select public.br_workspaces(''{owner}''))::uuid[])';
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;

  -- project data: every member reads, owners and editors write
  foreach t in array array['client', 'project', 'source', 'segment', 'rule_hit', 'item', 'item_version',
      'evidence', 'tension', 'question', 'approval', 'portal_link', 'portal_answer', 'brief_version',
      'change_request', 'call', 'embedding', 'past_project'] loop
    execute format('grant select, insert, update, delete on public.%I to br_member', t);
    execute format('create policy br_read on public.%I for select to br_member using (%s)', t, anyone);
    execute format('create policy br_insert on public.%I for insert to br_member with check (%s)', t, writer);
    execute format('create policy br_update on public.%I for update to br_member using (%s) with check (%s)', t, writer, writer);
    execute format('create policy br_delete on public.%I for delete to br_member using (%s)', t, writer);
  end loop;

  -- written by workers only
  foreach t in array array['agent_run', 'agent_step'] loop
    execute format('grant select on public.%I to br_member', t);
    execute format('create policy br_read on public.%I for select to br_member using (%s)', t, anyone);
  end loop;

  -- settings and members: owners only
  foreach t in array array['member', 'workspace_settings', 'workspace_invite'] loop
    execute format('grant select, insert, update, delete on public.%I to br_member', t);
    execute format('create policy br_read on public.%I for select to br_member using (%s)', t,
      case when t = 'workspace_invite' then owner else anyone end);
    execute format('create policy br_insert on public.%I for insert to br_member with check (%s)', t, owner);
    execute format('create policy br_update on public.%I for update to br_member using (%s) with check (%s)', t, owner, owner);
    execute format('create policy br_delete on public.%I for delete to br_member using (%s)', t, owner);
  end loop;

  grant select, update on public.workspace to br_member;
  execute 'create policy br_read on public.workspace for select to br_member using
    (id = any ((select public.br_workspaces(''{owner,editor,viewer}''))::uuid[]))';
  execute 'create policy br_update on public.workspace for update to br_member using
    (id = any ((select public.br_workspaces(''{owner}''))::uuid[]))';

  grant select, insert on public.audit_event to br_member;
  execute format('create policy br_read on public.audit_event for select to br_member using (%s)', anyone);
  execute format('create policy br_insert on public.audit_event for insert to br_member with check (%s)', writer);

  grant insert on public.outbox to br_member;
  execute format('create policy br_insert on public.outbox for insert to br_member with check (%s)', writer);
end $$;

grant select, insert, update, delete on all tables in schema public to br_internal;
revoke update, delete on audit_event from br_internal;
grant select on outbox to br_debezium;
create policy br_debezium_read on outbox for select to br_debezium using (true);
create publication br_outbox for table outbox with (publish = 'insert');

-- Contact details are encrypted with a key held in Supabase Vault.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'br_contact_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'br_contact_key');
  end if;
end $$;

create function br_encrypt(plain text) returns bytea
language sql security definer set search_path = '' as $$
  select extensions.pgp_sym_encrypt(plain,
    (select decrypted_secret from vault.decrypted_secrets where name = 'br_contact_key'))
$$;
create function br_decrypt(cipher bytea) returns text
language sql stable security definer set search_path = '' as $$
  select extensions.pgp_sym_decrypt(cipher,
    (select decrypted_secret from vault.decrypted_secrets where name = 'br_contact_key'))
$$;

create function br_create_workspace(workspace_name text, workspace_slug text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare made uuid;
begin
  if public.br_user_id() is null then
    raise exception 'you must be signed in' using errcode = 'insufficient_privilege';
  end if;
  insert into public.workspace (name, slug) values (workspace_name, workspace_slug) returning id into made;
  insert into public.member (workspace_id, user_id, role) values (made, public.br_user_id(), 'owner');
  insert into public.workspace_settings (workspace_id) values (made);
  return made;
end $$;

-- A pending invitation becomes a membership when its email first signs in.
create function br_accept_invites() returns integer
language plpgsql security definer set search_path = '' as $$
declare accepted integer;
begin
  if public.br_user_id() is null or public.br_claim('email') is null then return 0; end if;
  with taken as (
    delete from public.workspace_invite where email = lower(public.br_claim('email'))
    returning workspace_id, role
  )
  insert into public.member (workspace_id, user_id, role)
  select workspace_id, public.br_user_id(), role from taken
  on conflict (workspace_id, user_id) do nothing;
  get diagnostics accepted = row_count;
  return accepted;
end $$;

-- The client portal: no table access, only these three functions.
create function br_portal_link_for(token text) returns public.portal_link
language sql stable security definer set search_path = '' as $$
  select * from public.portal_link
  where token_hash = encode(extensions.digest(token, 'sha256'), 'hex')
    and not revoked and expires_at > now()
$$;

create function br_portal_questions(token text)
returns table (question_id uuid, text text, why text, "position" integer, answer_text text)
language sql stable security definer set search_path = '' as $$
  select q.id, q.text, q.why, q."position", a.answer_text
  from public.br_portal_link_for(token) l
  join public.question q on q.id = any (l.question_ids) and q.project_id = l.project_id
  left join public.portal_answer a on a.portal_link_id = l.id and a.question_id = q.id
  order by q."position", q.created_at
$$;

create function br_portal_answer(token text, question uuid, answer text) returns void
language plpgsql security definer set search_path = '' as $$
declare link public.portal_link;
begin
  link := public.br_portal_link_for(token);
  if link.id is null or link.submitted_at is not null then
    raise exception 'this link is not valid' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.question q
                 where q.id = question and q.project_id = link.project_id and q.id = any (link.question_ids)) then
    raise exception 'that question is not part of this link' using errcode = 'insufficient_privilege';
  end if;
  insert into public.portal_answer (workspace_id, portal_link_id, question_id, answer_text)
  values (link.workspace_id, link.id, question, answer)
  on conflict (portal_link_id, question_id) do update set answer_text = excluded.answer_text;
end $$;

create function br_portal_sign(token text, signer text) returns void
language plpgsql security definer set search_path = '' as $$
declare link public.portal_link;
begin
  link := public.br_portal_link_for(token);
  if link.id is null then
    raise exception 'this link is not valid' using errcode = 'insufficient_privilege';
  end if;
  if char_length(trim(signer)) not between 1 and 120 then
    raise exception 'a name is required to sign' using errcode = 'check_violation';
  end if;
  update public.brief_version set status = 'signed', signed_by_name = trim(signer), signed_at = now()
  where id = link.brief_version_id and project_id = link.project_id and status = 'sent';
  if not found then
    raise exception 'there is nothing to sign' using errcode = 'check_violation';
  end if;
end $$;

-- Policies and triggers call these as the member role; everything else stays closed.
revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function br_claim(text), br_user_id(), br_workspaces(member_role[]), br_encrypt(text),
  br_decrypt(bytea), br_create_workspace(text, text), br_accept_invites(), br_terms_ok(text[]),
  br_topic(text), br_utf16_length(text), br_utf16_substr(text, integer, integer) to br_member, br_internal;
grant execute on function br_portal_questions(text), br_portal_answer(text, uuid, text),
  br_portal_sign(text, text) to br_portal;
