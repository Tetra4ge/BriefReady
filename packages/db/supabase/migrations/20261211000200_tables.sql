-- Every child repeats workspace_id and its foreign key covers (parent id, workspace_id),
-- so a row can never point into another workspace.

create function br_terms_ok(terms text[]) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(cardinality(terms), 0) <= 10
     and not exists (select 1 from unnest(terms) t where t is null or char_length(t) not between 1 and 120)
$$;

create table workspace (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  slug text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table member (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace on delete cascade,
  user_id uuid not null,
  role member_role not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);
create index on member (user_id);

create table workspace_invite (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace on delete cascade,
  email text not null check (email = lower(email) and char_length(email) between 3 and 254),
  role member_role not null,
  invited_by uuid not null,
  created_at timestamptz not null default now(),
  unique (workspace_id, email)
);

create table workspace_settings (
  workspace_id uuid primary key references workspace on delete cascade,
  retention_days integer check (retention_days > 0),
  keep_call_audio boolean not null default false,
  redact_personal_details boolean not null default true,
  follow_up_hours integer not null default 48 check (follow_up_hours between 12 and 336),
  standard_terms text[] not null default '{}' check (br_terms_ok(standard_terms)),
  readiness_threshold integer not null default 70 check (readiness_threshold between 0 and 100),
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table client (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 120),
  contact_email bytea,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id)
);
create index on client (workspace_id);

create table project (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace on delete cascade,
  client_id uuid not null,
  title text not null check (char_length(title) between 1 and 120),
  status project_status not null default 'discovery',
  project_types project_type[] not null default '{}',
  active_slots text[] not null default '{}',
  readiness_percent integer not null default 0 check (readiness_percent between 0 and 100),
  current_brief_version integer,
  signed_brief_version integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id),
  foreign key (client_id, workspace_id) references client (id, workspace_id)
);
create index on project (workspace_id);
create index on project (client_id);

create table source (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace on delete cascade,
  project_id uuid not null,
  kind source_kind not null,
  author source_author not null,
  channel_label text not null default '',
  received_at timestamptz not null,
  status source_status not null default 'pending',
  failure_reason text,
  content_hash text,
  file_name text,
  mime_type text,
  size_bytes bigint check (size_bytes >= 0),
  storage_path text,
  plain_text text,
  extraction_meta jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id),
  unique (project_id, content_hash),
  foreign key (project_id, workspace_id) references project (id, workspace_id) on delete cascade
);
create index on source (workspace_id);

create table segment (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace on delete cascade,
  source_id uuid not null,
  position integer not null check (position >= 1),
  text text not null,
  start_in_source integer not null check (start_in_source >= 0),
  end_in_source integer not null check (end_in_source >= start_in_source),
  speaker speaker not null default 'unknown',
  started_ms integer,
  ended_ms integer,
  confidence real check (confidence between 0 and 1),
  is_final boolean not null default true check (is_final),
  created_at timestamptz not null default now(),
  unique (id, workspace_id),
  unique (source_id, position),
  foreign key (source_id, workspace_id) references source (id, workspace_id) on delete cascade
);
create index on segment (workspace_id);

create table rule_hit (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace on delete cascade,
  segment_id uuid not null,
  kind rule_hit_kind not null,
  term text not null,
  slot text not null,
  category text not null,
  severity smallint not null check (severity in (1, 2)),
  is_vague boolean not null,
  date_kind date_kind,
  amount_kind amount_kind,
  start integer not null check (start >= 0),
  "end" integer not null check ("end" > start),
  dismissed boolean not null default false,
  dismissal_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (segment_id, workspace_id) references segment (id, workspace_id) on delete cascade
);
create index on rule_hit (workspace_id);
create index on rule_hit (segment_id);

create table item (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace on delete cascade,
  project_id uuid not null,
  slot text not null,
  current_version_id uuid,
  is_assumption boolean not null default false,
  hidden boolean not null default false,
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id),
  foreign key (project_id, workspace_id) references project (id, workspace_id) on delete cascade
);
create index on item (workspace_id);
create index on item (project_id, slot);
create index on item (current_version_id);

create table item_version (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace on delete cascade,
  item_id uuid not null,
  number integer not null check (number >= 1),
  label item_label not null,
  summary text not null check (char_length(summary) <= 300),
  reason text not null check (char_length(reason) <= 400),
  origin item_origin not null,
  changed_by changed_by not null,
  user_id uuid,
  cause_event_id uuid,
  agent_run_id uuid,
  overridden boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, workspace_id),
  unique (id, item_id),
  unique (item_id, number),
  foreign key (item_id, workspace_id) references item (id, workspace_id) on delete cascade
);
create index on item_version (workspace_id);
create index on item_version (agent_run_id);

alter table item add foreign key (current_version_id, id)
  references item_version (id, item_id) deferrable initially deferred;

create table evidence (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace on delete cascade,
  item_version_id uuid not null,
  segment_id uuid not null,
  start integer not null check (start >= 0),
  "end" integer not null check ("end" > start),
  quote text not null,
  match_method match_method not null,
  role evidence_role not null default 'statement',
  proposed_quote text,
  created_at timestamptz not null default now(),
  unique (id, workspace_id),
  foreign key (item_version_id, workspace_id) references item_version (id, workspace_id) on delete cascade,
  foreign key (segment_id, workspace_id) references segment (id, workspace_id) on delete cascade
);
create index on evidence (workspace_id);
create index on evidence (item_version_id);
create index on evidence (segment_id);

create table tension (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace on delete cascade,
  project_id uuid not null,
  rule_id text not null,
  title text not null,
  explanation text not null,
  evidence_a uuid not null,
  evidence_b uuid not null,
  status tension_status not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id),
  foreign key (project_id, workspace_id) references project (id, workspace_id) on delete cascade,
  foreign key (evidence_a, workspace_id) references evidence (id, workspace_id) on delete cascade,
  foreign key (evidence_b, workspace_id) references evidence (id, workspace_id) on delete cascade
);
create index on tension (workspace_id);
create index on tension (project_id);
create index on tension (evidence_a);
create index on tension (evidence_b);

create table question (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace on delete cascade,
  project_id uuid not null,
  slot text,
  tension_id uuid,
  text text not null check (char_length(text) between 1 and 500),
  why text not null default '',
  text_source text_source not null,
  score real not null default 0,
  tier question_tier not null,
  status question_status not null default 'draft',
  answered_by_source_id uuid,
  position integer not null default 0,
  user_edited boolean not null default false,
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id),
  foreign key (project_id, workspace_id) references project (id, workspace_id) on delete cascade,
  foreign key (tension_id, workspace_id) references tension (id, workspace_id) on delete set null (tension_id),
  foreign key (answered_by_source_id, workspace_id) references source (id, workspace_id) on delete set null (answered_by_source_id)
);
create index on question (workspace_id);
create index on question (project_id, status);
create index on question (tension_id);
create index on question (answered_by_source_id);

create table approval (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace on delete cascade,
  project_id uuid not null,
  kind approval_kind not null,
  payload jsonb not null,
  status approval_status not null default 'pending',
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (project_id, workspace_id) references project (id, workspace_id) on delete cascade
);
create index on approval (workspace_id);
create index on approval (project_id, status);

create table brief_version (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace on delete cascade,
  project_id uuid not null,
  number integer not null check (number >= 1),
  status brief_status not null default 'draft',
  snapshot jsonb not null,
  content_hash text not null,
  signed_by_name text check (char_length(signed_by_name) between 1 and 120),
  signed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id),
  unique (project_id, number),
  foreign key (project_id, workspace_id) references project (id, workspace_id) on delete cascade
);
create index on brief_version (workspace_id);

create table portal_link (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace on delete cascade,
  project_id uuid not null,
  token_hash text not null unique,
  question_ids uuid[] not null default '{}',
  expires_at timestamptz not null default now() + interval '14 days',
  opened_at timestamptz,
  submitted_at timestamptz,
  revoked boolean not null default false,
  brief_version_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id),
  foreign key (project_id, workspace_id) references project (id, workspace_id) on delete cascade,
  foreign key (brief_version_id, workspace_id) references brief_version (id, workspace_id) on delete set null (brief_version_id)
);
create index on portal_link (workspace_id);
create index on portal_link (project_id);
create index on portal_link (brief_version_id);

create table portal_answer (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace on delete cascade,
  portal_link_id uuid not null,
  question_id uuid not null,
  answer_text text not null check (char_length(answer_text) <= 2000),
  source_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (portal_link_id, question_id),
  foreign key (portal_link_id, workspace_id) references portal_link (id, workspace_id) on delete cascade,
  foreign key (question_id, workspace_id) references question (id, workspace_id) on delete cascade,
  foreign key (source_id, workspace_id) references source (id, workspace_id) on delete set null (source_id)
);
create index on portal_answer (workspace_id);
create index on portal_answer (question_id);
create index on portal_answer (source_id);

create table change_request (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace on delete cascade,
  project_id uuid not null,
  against_version integer not null,
  kind change_kind not null,
  slot text not null,
  evidence_id uuid not null,
  signed_value text not null,
  impact_note text not null,
  status change_status not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (project_id, workspace_id) references project (id, workspace_id) on delete cascade,
  foreign key (evidence_id, workspace_id) references evidence (id, workspace_id) on delete cascade
);
create index on change_request (workspace_id);
create index on change_request (project_id);
create index on change_request (evidence_id);

create table call (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace on delete cascade,
  project_id uuid not null,
  status call_status not null default 'starting',
  consent_confirmed_at timestamptz,
  stt_provider text,
  stt_model text,
  client_source_id uuid,
  you_source_id uuid,
  started_at timestamptz,
  ended_at timestamptz,
  latency_p50_ms integer,
  latency_p95_ms integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'live' or consent_confirmed_at is not null),
  foreign key (project_id, workspace_id) references project (id, workspace_id) on delete cascade,
  foreign key (client_source_id, workspace_id) references source (id, workspace_id) on delete set null (client_source_id),
  foreign key (you_source_id, workspace_id) references source (id, workspace_id) on delete set null (you_source_id)
);
create index on call (workspace_id);
create index on call (project_id);
create index on call (client_source_id);
create index on call (you_source_id);

create table agent_run (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace on delete cascade,
  project_id uuid not null,
  graph agent_graph not null,
  trigger_event_id uuid not null,
  status agent_run_status not null default 'running',
  model_calls integer not null default 0,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost_estimate numeric(12, 6) not null default 0,
  temporal_workflow_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id),
  foreign key (project_id, workspace_id) references project (id, workspace_id) on delete cascade
);
create index on agent_run (workspace_id);
create index on agent_run (project_id, created_at desc);

alter table item_version add foreign key (agent_run_id, workspace_id)
  references agent_run (id, workspace_id) on delete set null (agent_run_id);

create table agent_step (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace on delete cascade,
  agent_run_id uuid not null,
  node text not null,
  position integer not null,
  duration_ms integer not null,
  summary text not null,
  guard_actions jsonb not null default '{}',
  detail jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (agent_run_id, position),
  foreign key (agent_run_id, workspace_id) references agent_run (id, workspace_id) on delete cascade
);
create index on agent_step (workspace_id);

-- No foreign keys: the audit trail records deletions and outlives what it describes.
create table audit_event (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid,
  actor_kind actor_kind not null,
  actor_id text not null,
  action text not null,
  entity text not null,
  entity_id uuid not null,
  before_digest text,
  after_digest text,
  created_at timestamptz not null default now()
);
create index on audit_event (workspace_id, created_at desc);
create index on audit_event (project_id);

create table embedding (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace on delete cascade,
  entity_kind entity_kind not null,
  entity_id uuid not null,
  model text not null,
  vector extensions.vector(1024) not null,
  created_at timestamptz not null default now(),
  unique (entity_kind, entity_id, model)
);
create index on embedding (workspace_id);
create index on embedding using hnsw (vector extensions.vector_cosine_ops);

create table past_project (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspace on delete cascade,
  title text not null,
  project_types project_type[] not null default '{}',
  scope_summary text not null default '',
  actual_effort_hours numeric(10, 1),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on past_project (workspace_id);

create table outbox (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  aggregate_type text not null,
  aggregate_id uuid not null,
  workspace_id uuid not null,
  event_type text not null,
  topic text not null,
  payload jsonb not null,
  occurred_at timestamptz not null default now(),
  published_at timestamptz,
  created_at timestamptz not null default now()
);
create index outbox_unpublished on outbox (seq) where published_at is null;
create index on outbox (aggregate_id);

create table processed_event (
  consumer_group text not null,
  event_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (consumer_group, event_id)
);
