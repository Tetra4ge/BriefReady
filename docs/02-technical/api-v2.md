[← Documentation home](../README.md)

# BriefReady v2 — API

The binding description of `backend/api` (Phase 10). Request and response shapes are the Zod schemas in `shared/contracts/src/v2/api.ts`; change this document first, then the schemas. The generated OpenAPI file is `backend/api/openapi.json`.

## Rules for every route

- Send `Authorization: Bearer <Supabase access token>`.
- Everything below `/v1/workspaces/{workspaceId}` first checks membership. Someone who is not a member gets `NOT_FOUND`, never `FORBIDDEN`.
- Roles: a **viewer** reads; an **editor** also changes project data; an **owner** also changes settings and members.
- JSON field names are camelCase; times are ISO 8601 strings.
- Items, questions and settings carry `revision`. Send the one you read; a stale one returns `CONFLICT`.
- Errors: `{ "error": { "code", "message", "details"?, "retryAfterSeconds"?, "traceId" } }`.

| Code                                      | Status |
| ----------------------------------------- | ------ |
| `UNAUTHENTICATED`                         | 401    |
| `FORBIDDEN`                               | 403    |
| `NOT_FOUND`                               | 404    |
| `CONFLICT`                                | 409    |
| `PAYLOAD_TOO_LARGE`                       | 413    |
| `UNSUPPORTED_FILE`                        | 415    |
| `VALIDATION_FAILED`, `INVALID_TRANSITION` | 422    |
| `RATE_LIMITED`                            | 429    |
| `INTERNAL`                                | 500    |

## Routes

`W` stands for `/v1/workspaces/{workspaceId}` and `P` for `W/projects/{projectId}`.

| Method and path                                                                     | Role            | Does                                                                                                                                                                                                                                      | Events                                                            |
| ----------------------------------------------------------------------------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `GET /health/live`, `GET /health/ready`                                             | none            | Liveness; readiness of database, Redpanda and Temporal                                                                                                                                                                                    |                                                                   |
| `POST /v1/session`                                                                  | signed in       | Accepts pending invitations; creates a personal workspace on first sign-in; returns the user's workspaces                                                                                                                                 |                                                                   |
| `POST /v1/workspaces`                                                               | signed in       | Creates a workspace; the caller owns it                                                                                                                                                                                                   |                                                                   |
| `GET W`                                                                             | viewer          | Workspace, own role, settings, members, invitations (owner)                                                                                                                                                                               |                                                                   |
| `PATCH W/settings`                                                                  | owner           | Updates settings (with `revision`)                                                                                                                                                                                                        |                                                                   |
| `POST W/invites`                                                                    | owner           | Pending membership for an email                                                                                                                                                                                                           |                                                                   |
| `PATCH W/members/{userId}`, `DELETE W/members/{userId}`                             | owner           | Changes a role or removes a member; the last owner cannot go                                                                                                                                                                              |                                                                   |
| `GET W/clients`, `POST W/clients`, `PATCH W/clients/{id}`, `DELETE W/clients/{id}`  | viewer / editor | Clients; one with projects cannot be deleted                                                                                                                                                                                              |                                                                   |
| `GET W/projects`, `POST W/projects`                                                 | viewer / editor | Projects                                                                                                                                                                                                                                  |                                                                   |
| `GET P`, `PATCH P`, `DELETE P`                                                      | viewer / editor | One project; title and client; cascading delete                                                                                                                                                                                           |                                                                   |
| `POST P/status`                                                                     | editor          | User transitions: discovery→ready, awaiting_signature→ready, signed→in_delivery, in_delivery→closed                                                                                                                                       |                                                                   |
| `GET P/sources`, `GET P/sources/{id}`                                               | viewer          | Sources; one with its segments                                                                                                                                                                                                            |                                                                   |
| `POST P/sources`                                                                    | editor          | Adds a message source (at most 20,000 characters)                                                                                                                                                                                         | `source.created`                                                  |
| `POST P/uploads`                                                                    | editor          | Signed upload URL, valid 10 minutes                                                                                                                                                                                                       |                                                                   |
| `POST P/uploads/confirm`                                                            | editor          | Checks the stored object and creates the source                                                                                                                                                                                           | `source.created`                                                  |
| `POST P/sources/{id}/retry`                                                         | editor          | Queues a failed source again                                                                                                                                                                                                              | `source.created`                                                  |
| `GET P/items`, `GET P/items/{id}/history`                                           | viewer          | Items with current version and evidence; versions                                                                                                                                                                                         |                                                                   |
| `POST P/items/{id}/override`                                                        | editor          | New version with the chosen label                                                                                                                                                                                                         | `items.changed`                                                   |
| `POST P/items/{id}/hidden`                                                          | editor          | Hides or shows an item                                                                                                                                                                                                                    | `items.changed`                                                   |
| `POST P/assumptions`                                                                | editor          | Records a user assumption                                                                                                                                                                                                                 | `items.changed`                                                   |
| `GET P/questions`                                                                   | viewer          | Questions in the user's order                                                                                                                                                                                                             |                                                                   |
| `PATCH P/questions/{id}`, `POST P/questions/{id}/dismiss`, `POST P/questions/order` | editor          | Edit, dismiss, reorder                                                                                                                                                                                                                    | `questions.replanned`                                             |
| `POST P/questions/approve`                                                          | editor          | Approval of kind `portal_link` for draft questions                                                                                                                                                                                        | `approval.requested`                                              |
| `GET W/approvals`                                                                   | viewer          | Pending approvals                                                                                                                                                                                                                         |                                                                   |
| `POST W/approvals/{id}/decision`                                                    | editor          | Approve or reject; rejecting returns questions to draft                                                                                                                                                                                   | `approval.decided`                                                |
| `GET P/briefs`, `GET P/briefs/{number}`                                             | viewer          | Brief versions; one version with its snapshot                                                                                                                                                                                             |                                                                   |
| `GET P/briefs/{number}/diff/{other}`                                                | viewer          | Fields, checklist entries and Not-covered items that differ between two versions                                                                                                                                                          |                                                                   |
| `POST P/briefs/{number}/send`                                                       | editor          | Only from status `ready` and only for the latest draft: creates the sign link and an approval of kind `brief_send`; the project moves to `awaiting_signature`. Rejecting the approval revokes the link and returns the project to `ready` | `brief.sent`, `approval.requested`                                |
| `GET P/change-requests`                                                             | viewer          | Change requests, newest first; `?status=open` filters                                                                                                                                                                                     |                                                                   |
| `POST P/change-requests/{id}/accept`                                                | editor          | The proposed point becomes the current value, a new draft brief version is made and the project returns to `ready`                                                                                                                        | `changerequest.decided`, `items.changed`, `brief.version.created` |
| `POST P/change-requests/{id}/reject`                                                | editor          | Keeps the signed value                                                                                                                                                                                                                    | `changerequest.decided`                                           |
| `POST P/change-requests/{id}/ask`                                                   | editor          | Adds a draft question about the point and closes the request as rejected                                                                                                                                                                  | `questions.replanned`, `changerequest.decided`                    |
| `GET /v1/portal/{token}/brief`                                                      | token           | The brief for signing: state `ready`, `signed`, `outdated` or `expired`, with the snapshot                                                                                                                                                |                                                                   |
| `POST /v1/portal/{token}/sign`                                                      | token           | `{ signerName, agreed: true, comment? }`; checks the content hash; once only                                                                                                                                                              | `brief.signed`                                                    |

| `GET P/memory?q=` | viewer | Ask your project: quote cards from this project only, by hybrid search (meaning plus exact words). Never a generated answer | |
| `GET W/memory?q=` | editor | The same across the workspace (owners and editors only) | |
| `GET W/past-projects`, `POST W/past-projects`, `PATCH W/past-projects/{id}`, `DELETE W/past-projects/{id}` | viewer / editor | The freelancer's completed projects; each is embedded when saved | |
| `GET P/closing-prefill` | editor | Title, types and scope summary taken from the signed brief, for "Mark project closed" | |
| `GET P/estimate` | viewer | The effort estimate from similar past projects, with its basis, or "No estimate: fewer than 3 similar past projects" | |
| `POST P/proposals` | editor | Drafts a proposal from confirmed items (needs the readiness threshold, or `force: true`) and files it as an approval of kind `proposal`; nothing is sent | `approval.requested` |

| `GET P/runs` | viewer | Agent runs with steps | |
| `POST W/quick-import` | editor | "Save as project": client, project and message source | `source.created` |

Workspace, client and project changes write an audit record but no event: `events-v2.md` has none for them.

## Limits

| What                                                    | Limit                            | Counted per |
| ------------------------------------------------------- | -------------------------------- | ----------- |
| Source creation (message, upload confirm, quick import) | 60 per hour                      | workspace   |
| Upload requests                                         | 30 per hour                      | user        |
| All authenticated requests                              | 600 per 10 minutes               | user        |
| All requests                                            | 1,200 per 10 minutes             | IP address  |
| Request body                                            | 64 KB; 128 KB where text is sent | request     |
| Uploaded file                                           | 20 MB; audio at most 60 minutes  | file        |

Allowed upload types: PDF, DOCX, plain text (including WhatsApp exports), EML, PNG, JPEG, MP3, M4A, WAV, OGG and WebM audio.

Dead-letter administration is not built yet: it arrives with the dead letters themselves in Phase 11.

## Signing (Phase 15)

A signature is a record of agreement for project clarity. It is not a legally verified e-signature, and the signing page says so. The sign link is single-use, belongs to one exact brief version, and stops working when that version is changed or superseded ("This brief changed; ask for the latest link").

## Memory and proposals (Phase 15, part 2)

Search returns the client's own words with their source and time, ranked by reciprocal rank fusion of the top 20 by vector and the top 20 by keyword, then cut to 10. Embeddings come from a local, deterministic embedder (`local-hash-1024-v1`: hashed words and character triples, 1,024 dimensions, no network); a hosted model can replace it behind the same interface, and vectors are keyed by model so both can coexist. Keyword search uses PostgreSQL's English configuration; other languages match by plain substring only.

An effort estimate needs at least three similar past projects with recorded hours and a similarity of at least 0.5; otherwise the answer is "No estimate: fewer than 3 similar past projects". The estimate is the median and the range of those projects' own hours. No scaling is applied.
