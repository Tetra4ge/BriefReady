[← v2 phase plan](README-v2.md)

# Phase 10 — Data Model and API

> **Built.** What differs from this plan is listed in the [codebase structure](../02-technical/codebase-structure-v2.md) deviations and the [handover](handover-after-phase-10.md).

|                |                                                                                                                                                                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Branch**     | `phase-10-data-api`                                                                                                                                                                                                                        |
| **Window**     | Fri 11 Dec 16:00 → Sat 12 Dec 12:00 IST                                                                                                                                                                                                    |
| **Depends on** | Phase 9                                                                                                                                                                                                                                    |
| **Unblocks**   | Phases 11, 12 and 13                                                                                                                                                                                                                       |
| **Specs**      | `data-model-v2.md` (primary), `events-v2.md` section 9, `decisions-v2.md` ADR-003, ADR-008, ADR-012; `ARCHITECTURE-v2.md` sections 10, 12; `data-model-v2.md` sections 3–4; `events-v2.md` section 4; `codebase-structure-v2.md` section 5 |
| **Parts**      | Part 1: Database and Domain Model; Part 2: API Service, Authentication and Workspaces                                                                                                                                                      |

## Overview

Part 1 creates the full v2 schema: migrations, integrity triggers, row-level security, a typed query layer, an outbox writer and seed data. Part 2 builds the Fastify API: sign-in, workspaces, projects, sources, items, questions and approvals. Every use case is one transaction that writes state and outbox events together. Part 2 starts once Part 1's core tables and query layer exist.

| Part | Scope                                      | Window                                  |
| ---- | ------------------------------------------ | --------------------------------------- |
| 1    | Database and Domain Model                  | Fri 11 Dec 16:00 → Sat 12 Dec 02:00 IST |
| 2    | API Service, Authentication and Workspaces | Fri 11 Dec 20:00 → Sat 12 Dec 12:00 IST |

Build each part on the phase branch, and tag `phase-10-part-N` when a part's exit gate passes.

## Phase exit gate

`phase-10` tagged when:

- all database tests are green;
- a signed-in user can create a workspace, client, project and message source through the API;
- the outbox shows `source.created`.

---

## Part 1 — Database and Domain Model

### 1. Goal

Create the complete v2 schema with:

- migrations;
- integrity triggers;
- row-level security policies with tests;
- a typed query layer;
- demo seed data.

After this phase, every table in `data-model-v2.md` exists and is protected, and every rule the document says is "enforced in the database" is enforced and tested.

### 2. Tooling decisions (record them in `backend/db/README.md`)

| Concern                      | Choice                                                                                                                                                        | Notes                                                                                                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Migration format             | SQL migration files in `backend/db/supabase/migrations`, applied by the Supabase CLI locally and by CI in the cloud                                           | One ordered folder; never edit an applied migration, add a new one                                                                                                          |
| Typed queries                | A TypeScript query builder or ORM with good Postgres support (for example Drizzle or Kysely) whose types are **generated from the database** after migrations | Generated types are committed and checked for staleness in CI                                                                                                               |
| Encryption of contact fields | The column-encryption mechanism your host supports (for example Supabase Vault or the pgcrypto extension)                                                     | Verify availability; document the key management                                                                                                                            |
| Vectors                      | pgvector; the index type chosen per pgvector's current guidance for the expected row count                                                                    | The dimension depends on the embedding model chosen in Phase 15; create the table now with the dimension as a migration parameter, and change it with a migration if needed |

### 3. Deliverables

1. Migrations creating, in order:
   - extensions;
   - enum types;
   - tables from `data-model-v2.md` section 2;
   - indexes;
   - triggers;
   - row-level security policies;
   - the outbox and processed-event tables;
   - grants per role.
2. Triggers:
   - `updated_at` maintenance;
   - at least one owner per workspace;
   - evidence segment belongs to the same project;
   - evidence quote equals the segment substring;
   - signed brief versions are immutable;
   - audit events are append-only;
   - item `current_version_id` points to a version of the same item;
   - call status cannot be `live` without consent.
3. Row-level security policies for the member roles, the portal role and the internal role (section 3 of the data model).
4. A query layer in `backend/db`:
   - one module per aggregate (workspace, project, source, item, question, approval, portal, brief, call, agent run, audit, embedding);
   - functions take a transaction handle, so services can compose them inside one transaction;
   - an outbox writer function that validates the event payload with `shared/contracts` before inserting.
5. Seed data as described in `data-model-v2.md` section 5, loaded by `platform:seed`.
6. Database tests (run against the local platform in CI using containers): constraints, triggers, policies and seed.
7. `docs/02-technical/data-model-v2.md` updated with anything that changed during implementation.

### 4. Detailed steps

#### Step 1. Contracts first (16:00–17:00)

1. In `shared/contracts/src/v2`, define the enum value lists and the row-shaped schemas for every table, matching `data-model-v2.md`. These are the application-level shapes the API returns, not the generated database types.
2. Define the outbox envelope and each event payload schema from `events-v2.md`.
3. Export JSON Schema for the event payloads and the extractor messages (used in Phase 11).

#### Step 2. Core tables (17:00–20:00)

1. **Extensions migration:** vector, plus the encryption extension if used, plus a UUID generator if the Postgres version needs one.
2. **Enum types**, one per enumerated column.
3. **Tables in dependency order:**
   - workspace, member, workspace_settings;
   - client, project;
   - source, segment, rule_hit;
   - item, item_version, evidence, tension;
   - question, approval, portal_link, portal_answer;
   - brief_version, change_request;
   - call;
   - agent_run, agent_step;
   - audit_event;
   - embedding, past_project;
   - outbox, processed_event.
4. **Foreign keys** cascade from project down to its children; audit events keep a project id but do not cascade (they record deletions).
5. **Indexes:** every foreign key, plus:
   - (project_id, slot) on item;
   - (project_id, status) on question;
   - (source_id, position) unique on segment;
   - (project_id, content_hash) unique on source;
   - token_hash unique on portal_link;
   - (consumer_group, event_id) primary key on processed_event;
   - an index supporting the polling relay's "unpublished in order" read on outbox.

#### Step 3. Triggers and checks (20:00–22:00)

For each trigger in the deliverables list, write the test first:

- insert a violating row and expect a specific error;
- insert a valid row and expect success.

Then write the trigger. Key cases:

- **Evidence quote check.** The quote must equal the substring of the segment's text from start to end. This repeats the guard's guarantee at the storage layer, so no code path can store an unverified quote.
- **Signed immutability.** Updating any column of a signed brief version fails, except changing the status from signed to superseded.
- **Audit append-only.** Revoke update and delete on `audit_event` from every role, including the internal role; only insert remains.

#### Step 4. Row-level security (22:00–00:30)

1. Enable row-level security on every tenant table.
2. **Member policies.**
   - Read: a row is visible if its workspace has a member row for the requesting user.
   - Write rules by role: viewer none, editor project data, owner settings and members too.
3. **Portal policies.** The portal role can read questions and insert answers only through a security-definer function that takes the token, hashes it, checks expiry and revocation, and returns or accepts only that link's data. The portal role has no direct table access.
4. **Internal role:** bypasses row-level security for workers and the relay; used only with server-side credentials.
5. **Identity passing.**
   - Document exactly how `backend/api` passes the user identity to the database per request, following the host's documented pattern.
   - The request handler sets it at the start of each transaction.
   - A test proves that a missing identity sees zero rows.
6. **Policy tests**, one per table: member of workspace A cannot read B; viewer cannot write; editor cannot change settings; portal token for project X cannot read project Y; expired token reads nothing.

#### Step 5. Query layer and outbox writer (00:00–01:30)

1. Generate the database types from the migrated local database and commit them.
2. Write the aggregate modules. Every write function that changes state also takes the event (or events) to write, and writes the outbox row in the same transaction. A function that changes state without an event is a review blocker.
3. The outbox writer:
   - validates the payload against the event schema;
   - fills the envelope (event id from the row, occurred-at from the database clock, workspace and project ids, actor, trace parent from the current trace context).

#### Step 6. Seed (01:00–02:00)

1. Build the seed from the v1 examples, as `data-model-v2.md` section 5 describes.
2. **Seeded analyses** are created by running the real v1 pipeline in "recorded" mode, so seeded items carry verified evidence. Never hand-write labels.
3. The seed's demo workspace and members are clearly named as demo data.

### 5. Behaviour specifications

| Action                                                         | Expected                         |
| -------------------------------------------------------------- | -------------------------------- |
| Insert evidence whose quote differs from the segment substring | Rejected by trigger              |
| Insert evidence pointing at a segment of another project       | Rejected                         |
| Update a signed brief version's snapshot                       | Rejected                         |
| Delete an audit event as the internal role                     | Permission denied                |
| Remove the last owner of a workspace                           | Rejected                         |
| Set call status `live` with no consent time                    | Rejected                         |
| Same message source added twice to one project                 | Unique violation on content hash |
| Query any tenant table with no identity set                    | Zero rows                        |

### 6. Acceptance criteria

- [ ] All migrations apply from empty and are idempotent through the migration tool.
- [ ] Every trigger and policy has passing allowed and denied tests.
- [ ] Generated types are committed and the CI staleness check passes.
- [ ] Seed loads, and the seeded projects carry evidence that passes the quote trigger.
- [ ] The data model document matches the database.

### 7. Pitfalls

- **Policies that silently allow everything** because a role bypasses row-level security. Test with the exact role the API uses.
- **Missing indexes** on foreign keys used by row-level security subqueries; policies get slow fast.
- **Editing applied migrations.** Always add a new migration.
- **Vector dimension.** Choose the embedding model before Phase 15 creates real vectors. Changing the dimension later needs a migration and a re-embed.

### 8. Exit gate

`phase-10-part-1` tagged: schema, triggers, policies, query layer and seed complete, with all database tests green in CI.

---

## Part 2 — API Service, Authentication and Workspaces

### 1. Goal

Build `backend/api`, the HTTP entry point for every signed-in action. Each request:

- authenticates the user;
- authorises against workspace roles;
- validates input with the shared contracts;
- runs exactly one application service in one transaction, which writes state and outbox events;
- returns a typed response or a stable error.

The API is documented by a generated OpenAPI description.

### 2. Deliverables

1. `backend/api` on Fastify (TypeScript), with plugins for:
   - request context (request id, trace context, user identity, workspace);
   - authentication;
   - role authorisation;
   - rate limiting;
   - the error envelope;
   - security headers;
   - CORS limited to the web app's origins;
   - body size limits;
   - OpenAPI generation from the shared schemas.

   Check how the current Fastify version integrates Zod schemas, and use the documented integration.

2. `backend/auth`:
   - verification of access tokens issued by Supabase Auth (check whether the project uses asymmetric signing keys and fetch the public keys accordingly);
   - role checks;
   - helpers used by `backend/api`, `backend/realtime` and the web app's server code.
3. Sign-in in `frontend/web`: email magic link and Google sign-in through Supabase Auth, using the framework-specific server helpers (check Supabase's current guide for this framework version).
4. **Application services**, one per use case:

   | Group                                            | Services                                                                                                                                                        |
   | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | Workspace                                        | create workspace (creator becomes owner), invite member (Phase 13 sends email; here create a pending membership), change role, remove member, update settings   |
   | Client                                           | create, update, delete                                                                                                                                          |
   | Project                                          | create, update title and client, change status (state machine), delete                                                                                          |
   | Source                                           | add message source (text, author, channel label, received at), request file upload (pre-signed URL), confirm file upload, list, get with segments, retry failed |
   | Items                                            | list with current version and evidence, item history, override label, add assumption, hide                                                                      |
   | Questions                                        | list ranked, edit text, reorder, dismiss, approve a set (creates an approval; Phase 13 turns it into a portal link)                                             |
   | Approvals                                        | list pending, approve, reject                                                                                                                                   |
   | Agent runs                                       | list runs with steps                                                                                                                                            |
   | Quick analyse import                             | "save as project": create a project from a v1 analysis result by adding the text as a message source                                                            |
   | Admin (owner only, for the team's own workspace) | dead letters list, replay, discard (Phase 11 provides the data)                                                                                                 |
   | Health                                           | liveness and readiness (database, Redpanda producer reachable, Temporal reachable)                                                                              |

5. Error envelope with a stable code list:

   | Code                 | Meaning                                                                 |
   | -------------------- | ----------------------------------------------------------------------- |
   | `UNAUTHENTICATED`    | No or invalid token                                                     |
   | `FORBIDDEN`          | Role does not allow the action                                          |
   | `NOT_FOUND`          | Also used when row-level security hides the row; never reveal existence |
   | `VALIDATION_FAILED`  | Body or query invalid, with field details                               |
   | `CONFLICT`           | Duplicate source, stale version                                         |
   | `INVALID_TRANSITION` | Project state machine                                                   |
   | `RATE_LIMITED`       | With retry-after                                                        |
   | `PAYLOAD_TOO_LARGE`  |                                                                         |
   | `UNSUPPORTED_FILE`   |                                                                         |
   | `INTERNAL`           | With a trace id                                                         |

6. **Optimistic concurrency.** Items, questions and settings carry a version number. Updates send the version they read, and a stale version returns `CONFLICT`, so two people editing at once never overwrite each other silently.
7. Tests against the local platform (Postgres in containers in CI):
   - each service: happy path, permission denial, validation failure, and outbox event written with the correct payload;
   - each route: status codes and envelope.
8. A generated OpenAPI document published at a docs route in development, and committed as a file for the README.

### 3. Detailed steps

#### Step 1. Skeleton (20:00–22:00)

1. Create the Fastify app with structured logging (JSON lines, request id, no request bodies).
2. Use the observability package for tracing; the full wiring comes in Phase 16, so here just create the span per request.
3. Request context plugin: request id (accept an incoming one or generate one), trace parent, start time.
4. Error plugin: maps known error classes to the envelope; anything unknown becomes `INTERNAL` with the trace id, and is logged with its stack but never with request content.
5. Health routes. Readiness fails if the database or the event producer is unreachable.

#### Step 2. Authentication and authorisation (21:00–00:00)

1. `backend/auth` verifies the bearer token:
   - signature (public keys fetched and cached with a refresh on unknown key id);
   - expiry;
   - audience;
   - issuer.
2. The authentication plugin attaches the user id. Routes declare whether they need a workspace role, and the role plugin loads the membership.
3. Every database transaction opened for a request sets the identity for row-level security first (Phase 10, Part 1, step 4). Make this impossible to forget: the only way a service gets a transaction handle is through a helper that sets it.
4. Web sign-in pages:
   - sign-in screen with magic link and Google;
   - a callback route;
   - sign-out.

   The web app keeps the session using the provider's server helpers and sends the access token to the API.

5. First sign-in creates a personal workspace automatically, which makes the demo smooth.

#### Step 3. Services and routes (22:00 → Sat 10:00)

Write each service as:

1. validate input (shared schema);
2. open a transaction with the identity;
3. load and check (existence, role, state machine, version);
4. change state through the query layer;
5. write outbox events through the outbox writer;
6. commit;
7. return the result shape.

Notes per group:

- **Add message source.** Compute the content hash of the trimmed text; reject duplicates with `CONFLICT` and the date of the earlier source. Text limit: 20,000 characters (v1's 6,000 was for single requests; projects get more room). Write `source.created`.
- **File upload.** The request returns a pre-signed upload URL to Storage under a path including workspace and project ids, valid for 10 minutes. Allowed types:
  - PDF;
  - DOCX;
  - plain text;
  - EML email;
  - a WhatsApp chat export (text);
  - PNG and JPEG screenshots;
  - common audio types.

  The size limit is 20 MB, and audio is limited to 60 minutes. Confirming the upload checks the object exists and its size and type, creates the Source as `pending`, and writes `source.created`.

- **Override label, add assumption, hide.** Create a new item version with `changed_by = user`, and write `items.changed`. Overrides never touch evidence.
- **Questions edit and reorder.** Store the user's text and order. A later re-plan keeps user-edited questions in place (Phase 12 respects a `user_edited` flag).
- **Approve questions.** Create an Approval of kind `portal_link` with the chosen question ids, and write `approval.requested`. Phase 13 completes it.
- **Change project status.** Apply the state machine table; anything else returns `INVALID_TRANSITION`.
- **Save as project from Quick analyse.** Takes the request text plus the client name; creates client, project and source. The v1 result itself is not stored, because the agent runtime re-analyses it with full provenance.

#### Step 4. Rate limits and limits (09:00–10:30)

1. Generalise v1's rate limiter into a shared helper backed by Redis, so limits hold across instances. Keys: per user, per IP and per workspace.
2. Limits:

   | Action               | Limit                       |
   | -------------------- | --------------------------- |
   | Source creation      | 60 per hour per workspace   |
   | File upload requests | 30 per hour                 |
   | Everything else      | 600 per 10 minutes per user |

   Put them in configuration.

3. Body size limits per route, so a message body over the limit returns `PAYLOAD_TOO_LARGE`.

#### Step 5. OpenAPI and tests (10:00–12:00)

1. Generate the OpenAPI description from route schemas and commit it.
2. Make sure every service has its tests, including the outbox assertion: after the call, exactly the expected outbox rows exist with valid payloads.
3. Run the v1 end-to-end suite to prove Quick analyse is untouched.

### 4. Behaviour specifications

| Request                               | Expected                                                       |
| ------------------------------------- | -------------------------------------------------------------- |
| No token                              | 401 `UNAUTHENTICATED`                                          |
| Viewer adds a source                  | 403 `FORBIDDEN`                                                |
| A project in another workspace        | 404 `NOT_FOUND` (never 403)                                    |
| Duplicate message text in one project | 409 `CONFLICT`, naming when it was first added                 |
| Stale item version on override        | 409 `CONFLICT`                                                 |
| Status change ready → signed          | 422 `INVALID_TRANSITION`                                       |
| Upload confirm for a missing object   | 422 `VALIDATION_FAILED`                                        |
| Any successful state change           | Exactly the catalogue's events in the outbox, same transaction |

### 5. Acceptance criteria

- [ ] Sign-in works with magic link and Google locally, and first sign-in creates a workspace.
- [ ] Every service has happy-path, permission and validation tests, plus the outbox assertion.
- [ ] Row-level security identity is set on every request transaction (a test proves a missing identity yields no rows).
- [ ] Rate limits are shared across two API instances (test with two processes).
- [ ] The OpenAPI document is generated and committed.
- [ ] The v1 end-to-end suite passes.

### 6. Pitfalls

- **Using the internal role in request handlers.** It bypasses row-level security. Only workers and the relay may use it.
- **Leaking existence through 403.** Use 404 for rows the user cannot see.
- **Writing events outside the transaction.** The outbox writer must use the same transaction handle.
- **Auth library drift.** Follow the current Supabase guide for this exact framework version; older examples may not work with the installed one.

### 7. Exit gate

`phase-10-part-2` tagged: a signed-in user can create a workspace, a client, a project and a message source through the API. The outbox shows `source.created`.
