-- Dead-letter index table for failed event deliveries (Phase 11 Part 1).
create table dead_letter (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace(id) on delete cascade,
  project_id uuid references project(id) on delete set null,
  event_id uuid not null,
  event_type text not null,
  topic text not null,
  consumer_group text not null,
  partition_key text not null,
  envelope jsonb not null,
  error_code text not null,
  error_message text,
  attempts integer not null check (attempts >= 0),
  first_failed_at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open', 'replayed', 'discarded')),
  resolution_reason text,
  resolved_at timestamptz,
  resolved_by uuid,
  created_at timestamptz not null default now()
);

create index dead_letter_workspace_status_idx
  on dead_letter (workspace_id, status, first_failed_at desc);

create index dead_letter_event_idx
  on dead_letter (event_id);

alter table dead_letter enable row level security;

create policy dead_letter_read on dead_letter
  for select to br_member
  using (workspace_id = any ((select public.br_workspaces('{owner,editor,viewer}'))::uuid[]));

create policy dead_letter_write on dead_letter
  for update to br_member
  using (workspace_id = any ((select public.br_workspaces('{owner,editor}'))::uuid[]))
  with check (workspace_id = any ((select public.br_workspaces('{owner,editor}'))::uuid[]));

grant select, update on dead_letter to br_member;
