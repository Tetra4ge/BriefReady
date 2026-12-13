[← v2 phase plan](README-v2.md)

# Phase 13 — Live App and Client Loop

> **Before you start:** read the [handover](handover-after-phase-10.md). It gives the folder layout, how to add code, and what Phases 9 and 10 built differently. No phase tags exist, so do not wait for one.

|                |                                                                                                                                                                                                                                                          |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Branch**     | `phase-13-live-app-client-loop`                                                                                                                                                                                                                          |
| **Window**     | Sat 12 Dec 08:00 → Sun 13 Dec 04:00 IST                                                                                                                                                                                                                  |
| **Depends on** | Phase 10 (API, sign-in), Phase 11 (events), Phase 12 (analysis; start the UI against seed data)                                                                                                                                                          |
| **Unblocks**   | Phases 14 and 15                                                                                                                                                                                                                                         |
| **Specs**      | `ARCHITECTURE-v2.md` section 13; v1 `ui-design-system.md`; `events-v2.md` section 3; `ARCHITECTURE-v2.md` section 6.4; `data-model-v2.md` sections 2.5 and 3; `decisions-v2.md` ADR-011; `guard-multisource-spec.md` (portal answers are client sources) |
| **Parts**      | Part 1: Realtime Gateway and Web App v2; Part 2: Client Portal Loop, Approvals and Notifications                                                                                                                                                         |

## Overview

Part 1 gives BriefReady a real application that updates live: a projects dashboard, a project workspace with Sources and Timeline tabs, item history, and Quick analyse kept and bridged. Part 2 closes the loop with the client: approvals, secure portal links, answers as guard-verified client sources, notifications and approved follow-ups. Part 2's portal pages start once Part 1's shell and data layer exist.

| Part | Scope                                           | Window                                  |
| ---- | ----------------------------------------------- | --------------------------------------- |
| 1    | Realtime Gateway and Web App v2                 | Sat 12 Dec 08:00 → Sun 13 Dec 03:00 IST |
| 2    | Client Portal Loop, Approvals and Notifications | Sat 12 Dec 14:00 → Sun 13 Dec 04:00 IST |

Build each part on the phase branch, and tag `phase-13-part-N` when a part's exit gate passes.

## Phase exit gate

`phase-13` tagged when:

- a signed-in user works on a live-updating multi-source project with a visible agent timeline;
- approved questions reach the client through the portal, and the answers update the project live;
- nothing is sent without an approval.

---

## Part 1 — Realtime Gateway and Web App v2

### 1. Goal

Give BriefReady a real application:

- a projects dashboard;
- a project workspace that updates **live**, without reloads, as sources are ingested and agents run;
- a Sources tab showing each source with its evidence;
- a Timeline tab that makes the agents visible;
- Quick analyse, kept exactly as it was.

### 2. Deliverables

1. **`backend/realtime`, push part:**
   - a WebSocket server with ticket-based authentication: the web app asks the API for a short-lived ticket, then connects with it;
   - subscriptions per project, checked against membership;
   - a consumer of the `br.analysis`, `br.sources`, `br.client` and `br.briefs` topics that turns events into small **diff messages**;
   - Redis pub/sub fan-out so any gateway instance can reach any connected browser;
   - heartbeats;
   - resume after reconnect: the client sends the last version it saw per project, and the gateway tells it to refetch if it missed anything.
2. **Diff message format** (add to `shared/contracts/src/v2/realtime`):
   - project id;
   - entity kind (item, question, source, tension, brief, run, approval, portal, call);
   - entity ids;
   - new version numbers;
   - a hint: "refetch" or a small inline payload for tiny changes (status changes, run steps).

   Client text is never pushed; the browser refetches through the API, which applies row-level security.

3. **Web data layer:**
   - a server-state library (for example TanStack Query; check its current version and the framework integration);
   - a realtime client that invalidates or patches the cache from diff messages;
   - optimistic updates for overrides and edits, with rollback on `CONFLICT`.
4. **New routes and screens** (styled with v1's design system):
   - **Projects dashboard:** list with client, status, readiness meter, last activity, unread changes; create project; filter by status.
   - **Project workspace:**
     - top bar: readiness, guard badge (project-level report), status, actions;
     - tabs: Review, Questions, Brief, Checklist (all reused from v1 components, now fed by API data), plus **Sources** and **Timeline**.
   - **Add source panel:**
     - paste a message (with author and channel);
     - upload a file (with the chat-export client picker and the audio speaker mapping);
     - live status per source.
   - **Sources tab:**
     - a list of sources with kind, channel, date and status;
     - selecting one shows its segments, with evidence highlights and speaker tags;
     - this replaces v1's single request pane.
   - **Evidence across sources:** clicking an evidence chip on any card opens the right source and scrolls to the segment. For audio-derived segments, show the timestamp, and a play button if audio is retained.
   - **Timeline tab:** agent runs newest first; each expands into its steps with durations, guard counts, model calls, tokens and cost estimate; degraded runs marked.
   - **Item history drawer:** all versions of an item, with who or what changed it and why (the cause event and source).
   - **Settings:** workspace name, members (invites in Phase 13), retention, redaction, follow-up delay, standard terms (moved from v1's browser storage for signed-in users).
5. **Quick analyse:**
   - unchanged at `/analyse`;
   - adds a "Save as project" button (sign-in required, then the API's save service).
6. **End-to-end tests** for the new flows; the v1 suites still pass.

### 3. Detailed steps

#### Step 1. Gateway (08:00–14:00)

1. A WebSocket server in `backend/realtime` (choose a maintained Node WebSocket library and record it).
2. **Ticket flow:**
   - the API issues a ticket (random, 60 seconds, single use, stored in Redis with the user id);
   - the gateway accepts a connection only with a valid ticket.
3. **Subscribe:** the message names a project id; the gateway checks membership through the database with the user's identity, and holds the subscription in memory and in Redis (for presence).
4. **Event consumer** (consumer group `realtime`):
   - for each event, build the diff and publish it on the Redis channel for that project;
   - every gateway instance subscribed to the channel forwards it to its local sockets.
5. **Reconnect and resume:** keep per-project last-event versions in Redis for one hour. On resume, if the client's version is older than the oldest retained, send "refetch all".
6. **Tests:**
   - two gateway instances: a client on instance A receives a diff produced from an event consumed on instance B;
   - unauthorised subscribe is rejected;
   - the ticket is single use.

#### Step 2. Data layer (09:00–13:00)

1. Query keys per entity (projects, project, sources, source segments, items, questions, brief, runs, approvals).
2. The realtime client maps diff entity kinds to query invalidations. Tiny diffs (run step added, source status) patch the cache directly.
3. Optimistic updates for label override, question edit and reorder, assumption add and hide; on `CONFLICT`, roll back and show a toast: "Someone else changed this; showing the latest."

#### Step 3. Screens (11:00 → Sun 01:00)

1. **Reuse v1 components.** The item card, review tab, questions tab, brief tab and checklist tab get their data from the query layer instead of the v1 store. Do this through an adapter that shapes API data into the props the components already take, so the components barely change.
2. The **request viewer** becomes the **source viewer**: the same highlighting logic, applied per segment and per source, with speaker tags and timestamps.
3. **Dashboard, add source panel, Sources tab, Timeline tab, item history drawer, settings:** follow the v1 design tokens and accessibility rules (keyboard paths, focus, live region announcements such as "Analysis complete: 3 items changed").
4. **Live feedback:**
   - a new source appears at once as "Pending", then "Extracting", "Segmenting", "Analysing", "Done";
   - when a run completes, changed cards briefly pulse (respecting reduced motion);
   - a toast summarises the change: "2 items confirmed from the client's reply".

#### Step 4. Quick analyse bridge (22:00–00:00)

1. "Save as project" on the v1 result screen: if not signed in, sign in, then return.
2. Calls the API, then navigates to the new project, where the analysis runs again with full provenance. Show a note explaining why the result may differ slightly: a newer model run, with every quote linked to a source.

#### Step 5. Tests (00:00–03:00)

1. **End-to-end:**
   - sign in (test user from the seed);
   - create a project;
   - paste a message;
   - watch the status change to Done;
   - items appear;
   - add a reply;
   - one item changes label live;
   - open the item history;
   - open the Timeline.
2. **Two-browser test:** an override made in one browser appears in the other within 2 seconds.
3. v1 end-to-end suites pass unchanged.
4. Accessibility checks on the new screens with the existing automated checker.

### 4. Behaviour specifications

| Situation                             | Expected                                                               |
| ------------------------------------- | ---------------------------------------------------------------------- |
| Source added                          | Appears instantly as Pending; status advances live                     |
| Analysis completes                    | Cards update without reload; toast summary; screen-reader announcement |
| Gateway restarts                      | Clients reconnect, resume or refetch; no stale data remains            |
| User loses membership while connected | Next subscribe or refetch fails; the project closes with a message     |
| Two users override the same item      | The second gets `CONFLICT`, a rollback and a toast                     |
| Not signed in, visits `/analyse`      | v1 tool works as before                                                |

### 5. Acceptance criteria

- [ ] Live updates work across two gateway instances.
- [ ] The dashboard, workspace (all six tabs), add-source flow, item history and settings work with API data.
- [ ] v1 components are reused through adapters, without behaviour changes in Quick analyse.
- [ ] The end-to-end and two-browser tests pass.
- [ ] Accessibility checks pass with no serious or critical issues.

### 6. Pitfalls

- **Pushing client text through the socket.** Send diffs, then refetch through the API, so row-level security always applies.
- **Cache thrash.** Debounce invalidations per entity kind (for example 150 ms), so a run that changes 20 items triggers one refetch.
- **Forking the v1 components.** Adapt the data; don't copy and diverge the components.

### 7. Exit gate

`phase-13-part-1` tagged: a signed-in user works on a live-updating project with multiple sources, a visible agent timeline and item histories, while Quick analyse is unchanged.

---

## Part 2 — Client Portal Loop, Approvals and Notifications

### 1. Goal

Close the loop that a chatbot cannot:

1. The freelancer approves the questions.
2. BriefReady creates a secure **portal link**.
3. The client answers in a clean page with no sign-in.
4. Each answer becomes a client source that is **guard-verified**.
5. Items move to Confirmed live, and questions are re-planned.
6. If the client goes quiet, a **follow-up** draft waits for approval.

### 2. Deliverables

1. **Approval system:**
   - an approval inbox in the project and on the dashboard ("2 drafts waiting");
   - approve, edit then approve, or reject;
   - each decision signals the waiting workflow.
2. **Portal link service** (API):
   - create from an approved question set;
   - token is 32 random bytes, URL-safe;
   - only the hash is stored;
   - expiry (default 14 days);
   - revoke;
   - regenerate (revokes the old link).
3. **Portal pages** (`frontend/web`, route `/p/[token]`, public). The page shows:
   - the freelancer's name and project title;
   - a short privacy notice;
   - each question with its "why" line and an answer box (at most 2,000 characters);
   - the option to skip a question or answer "not sure yet";
   - submit.

   After submitting, a thank-you screen offers "add more" until the link expires. The page is mobile-first and accessible, with no tracking scripts.

4. **Portal submit service:** a security-definer database function, called through the API's public portal routes with the portal rate limit. It:
   - validates the token;
   - stores answers;
   - creates **one Source per submission**, of kind `portal_answer`, author `client`;
   - stores the answers in its plain text as "Question: … / Answer: …" pairs with structure hints, so each answer is its own segment and question text is never quoted as client evidence (the question text is marked `system` in hints and excluded by G7);
   - writes `portal.submitted` and `source.created`.
5. **Notifier** (`backend/workers`, task queue `notify`):
   - email through a transactional email provider (choose one with a free tier, for example Resend; check current limits and domain verification needs);
   - locally, all mail goes to the mail catcher;
   - templates: portal link to client, recap to client, follow-up to client, "client answered" to the freelancer, member invite;
   - plain, accessible HTML plus a text version;
   - every send is recorded in the audit log.
   - **No email provider configured:** the approval shows "Copy link" and "Copy message" instead (Round 2 cut option 4).
6. **Client loop workflow** (Temporal):
   - starts when a portal link is approved and sent;
   - waits for `portal.submitted` signals, or a timer of `follow_up_hours`;
   - on timeout with open Ask-first questions:
     - runs the **follow-up drafter** graph (a short, polite nudge listing only the still-open Ask-first questions);
     - creates an approval;
     - waits for the decision;
     - sends if approved;
     - waits again;
   - at most two follow-ups, then stops and notifies the freelancer;
   - ends when all approved questions are answered or dismissed, the link expires, or the user stops it.
7. **Member invites:** invite by email, accepted through a sign-in link; reuses the notifier.
8. **Project status integration:** sending a portal link moves the project to `awaiting_client`; ingesting answers moves it back to `discovery`.
9. **Stuck-source sweep** (scheduled workflow in `maintenance`): marks sources stuck in `extracting` or `segmenting` for over 15 minutes as failed (Phase 11 dependency).

### 3. Detailed steps

#### Step 1. Approvals (14:00–17:00)

1. API services: list pending, approve (with optional edited payload), reject. Each writes `approval.decided`.
2. A consumer for `approval.decided` signals the workflow identified on the approval (store the workflow id on the approval row; add the column with a migration and update the data model doc).
3. **UI:**
   - inbox list;
   - draft preview exactly as the client will see it;
   - edit text;
   - approve and reject buttons;
   - after approval, "Sent" or "Ready to copy".

#### Step 2. Portal link and pages (16:00–22:00)

1. **Create link service:**
   - generate the token;
   - store the hash;
   - return the full URL once in the approval result, so it can be copied (never retrievable again, only regenerated);
   - create the notification approval if an email is set on the client.
2. **Public API routes:**
   - get portal (token): questions, project title, freelancer display name, expiry;
   - submit (token, answers).

   Both go through the security-definer functions. Rate limit: 30 requests per 10 minutes per token, plus a per-IP limit.

3. **Portal page:**
   - server-rendered;
   - no client-side analytics;
   - a content security policy as strict as v1's;
   - with a clear error for an expired or revoked link: "This link has expired. Ask {freelancer} for a new one."
4. **Opening the page** records `opened_at` once and writes `portal.opened`, which shows in the project as "Client opened your questions".

#### Step 3. Answers as sources (20:00 → Sun 00:00)

1. The submit function creates the Source and its plain text from answered questions only, in question order, with hints marking each question line as `system` and each answer as `client`.
2. **Segmenter:** answer segments get speaker `client`. Question segments get `system` and are excluded from evidence by G7, so the guard can never quote the freelancer's own question as the client's answer.
3. **Analysis:**
   - Phase 12's run picks the source up and reconciles;
   - answers like "20 December" confirm the deadline (R2);
   - answers like "not sure yet" stay Unclear with the reason "Client not sure yet".
4. **Questions** answered this way get status `answered` and link to the answering source.

#### Step 4. Notifier and client loop (21:00 → Sun 03:00)

1. Notifier activity with provider adapter and templates; mail catcher locally.
2. Client loop workflow as specified in deliverable 6, with tests in Temporal's time-skipping test environment:
   - an answer before the timer: no follow-up;
   - no answer: follow-up draft created at `follow_up_hours`;
   - rejected follow-up: no send, the workflow waits again;
   - two follow-ups: stop and notify.
3. **Follow-up drafter graph:**
   - an LLM writes a short message from the open Ask-first questions and the freelancer's tone settings;
   - code checks it contains only those questions and no new claims (no numbers, dates or prices not in the questions);
   - otherwise a fixed template is used.

#### Step 5. End-to-end (02:00–04:00)

1. **Full loop with the local platform:**
   - project from `ex-bakery`;
   - approve questions;
   - copy the portal link;
   - open it in a private window;
   - answer three questions (deadline "20 December", pages "Home, Menu, Order, Contact", revisions "not sure yet");
   - watch the project: deadline and pages Confirmed live, revisions stays Unclear;
   - questions re-planned;
   - readiness rises.
2. **Follow-up path** with the timer shortened through configuration in a test workspace.

### 4. Behaviour specifications

| Situation                                          | Expected                                                           |
| -------------------------------------------------- | ------------------------------------------------------------------ |
| Approve questions                                  | Approval → portal link created; full URL shown once                |
| Client opens link                                  | "Client opened your questions" appears live                        |
| Client answers "20 December"                       | Deadline Confirmed with portal evidence; question answered         |
| Client answers "not sure yet"                      | Stays Unclear, reason "Client not sure yet"                        |
| Expired or revoked link                            | Friendly error page; nothing readable                              |
| Token for project A guessed against project B data | Impossible; functions scope by token hash                          |
| No answer within the follow-up delay               | Follow-up draft in the approvals inbox; nothing sent automatically |
| Email provider missing                             | Approvals show copy buttons instead of send                        |

### 5. Acceptance criteria

- [ ] The full loop works end to end locally, then on staging (Phase 16).
- [ ] Portal security tests pass: expired, revoked, wrong project, rate limit, no direct table access.
- [ ] The client loop workflow tests pass in time-skipping mode.
- [ ] Nothing is sent without an approval (a test asserts the audit log shows an approval for every send).
- [ ] Portal question text can never be evidence (guard test).

### 6. Pitfalls

- **Showing the token again.** Store only the hash; regenerate to get a new one.
- **The client's answer quoting the question.** "Yes to the 4 pages you listed": the guard must find "4 pages" in the client's own words. If it is only in the question, the answer is Unclear, with the reason "Client agreed to your wording; confirm the details". Treat this exactly like G9's assent logic, using the question as the proposal span.
- **Email deliverability** from a new domain is poor. Keep the copy-link path always available.

### 7. Exit gate

`phase-13-part-2` tagged: approved questions reach the client through a secure portal. The answers come back as verified client evidence and update the project live. Follow-ups wait for approval.
