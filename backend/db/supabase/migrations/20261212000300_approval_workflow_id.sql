-- Stores the Temporal workflow id awaiting a decision on each approval row.
alter table public.approval
  add column if not exists workflow_id text;

create index if not exists approval_workflow_id_idx
  on public.approval (workflow_id)
  where workflow_id is not null;
