[← v2 phase plan](README-v2.md)

# Handover: Phases 9 and 10 are built

For whoever builds Phase 11 onwards. Read this, then your phase document.

## Where the code is

Phases 9 and 10 are on the branch `phase-10-data-api`, which contains everything before it. Start `phase-11-events-ingestion` from it.

## Start it

Follow [local development](../local-development.md): `npm install`, `npm run platform:up`, `npm run platform:seed`, `npm run dev`. Sign in at `/signin` as `demo-owner@example.test`; the link arrives in the local mail inbox, http://127.0.0.1:54324.

Check your setup with `npm run test` (no Docker needed) and `npm run test:db` (platform running).

## Folders

| Folder         | Holds                                                                                               |
| -------------- | --------------------------------------------------------------------------------------------------- |
| `frontend/web` | The Next.js app                                                                                     |
| `backend/`     | `api`, `workers`, `realtime`, `extractor`, `db`, `auth`, `events`, `llm`, `agents`, `observability` |
| `shared/`      | `contracts`, `config`, `core`: used by both sides                                                   |
| `tooling/`     | `testing` (fixtures and the demo seed), `tsconfig`, `eslint-config`                                 |

Do not create `apps/`, `packages/` or `services/`: nothing builds them.

## Adding code without build errors

| You are adding                                                         | Also do this                                                                                                                                                                                |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A dependency on another of our packages                                | Add `"@briefready/<name>": "*"` to your `package.json`, then `npm install` at the root                                                                                                      |
| An import between packages                                             | Check it is allowed in `tooling/eslint-config/boundaries.js`, or lint fails                                                                                                                 |
| A folder in `shared/core/src` with an `index.ts` (such as `segmenter`) | Add an entry under `exports` in `shared/core/package.json`; without it `@briefready/core/segmenter` does not resolve                                                                        |
| A new module in the v2 contracts                                       | Export it from `shared/contracts/src/v2/index.ts`                                                                                                                                           |
| Database tests in a package without them                               | Copy `vitest.config.mts` and `vitest.db.config.mts` from `backend/db`, add a `test:db` script, name the files `*.db.test.ts`                                                                |
| A program that `npm run dev` should start (workers, realtime)          | Give its `package.json` a `dev` script                                                                                                                                                      |
| An environment variable for a backend service                          | Add it to `backendEnv` in `infra/lib/env-files.mjs` (with a test) and to `backend/.env.example`. All backend services share `backend/.env.local`; the web app has `frontend/web/.env.local` |
| A development dependency from `core` on `testing`                      | Don't: the task runner rejects the cycle                                                                                                                                                    |

## What you can build on

| Need                               | Use                                                                                             |
| ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| Event types and payload checks     | `@briefready/contracts/v2` (`eventPayloads`, `topicFor`, `EventEnvelope`)                       |
| Python models of the source events | `backend/extractor/generated/`, made by `npm run schemas`                                       |
| Database access                    | `@briefready/db`: one module per aggregate, `withUser` for requests, `withInternal` for workers |
| Writing an event                   | Every state-changing function in the query layer writes its own; `emit` for new ones            |
| Segmenter output                   | `sources.saveSegments` stores segments and rule hits and writes `source.ingested`               |
| Agent output                       | `agentRuns.start/addStep/finish`, `items.add`, `items.addVersion`, `questions.add`              |
| Portal, briefs, calls, embeddings  | `portal`, `briefs`, `calls`, `embeddings` in the same package                                   |
| HTTP routes                        | [API description](../02-technical/api-v2.md); add a row to `backend/api/src/routes.ts`          |

## Things that will bite you

- **Workers connect as `br_internal`,** which skips row-level security. Its password is `INTERNAL_DB_PASSWORD` in `infra/compose/.env`. Request handlers must never use it.
- **Kafka header values are JSON.** `eventType` arrives as `"source.created"`, quotes included. `JSON.parse` it. The message key is the project id, the value is the whole envelope.
- **Sources wait as `pending`.** Nothing consumes `source.created` yet. That is Phase 11.
- **Evidence positions count UTF-16 code units** within the segment, like JavaScript strings. The database rejects a quote that does not match.
- **A new table** needs `workspace_id`, a composite foreign key, row-level security policies and a line in the table list in `backend/db/tests/security.db.test.ts`. A test fails until you add it.
- **Never edit a migration** that is on a shared branch. Add a new one, then run `npm run types --workspace=@briefready/db`.
- **Keep email confirmation on** in Supabase. Invitations are matched by email address.
- **Request logs contain URLs.** When the portal arrives (Phase 13), keep its token out of the path and query.
- **The IP limit sees the web server's address** for calls made from Next.js. Before launch, forward the visitor's address or raise that limit.
- **Embedding vectors are 1,024 numbers** until Phase 15 picks a model.

## Not built, on purpose

| What                                                                    | Belongs to                      |
| ----------------------------------------------------------------------- | ------------------------------- |
| Dead-letter routes (list, replay, discard)                              | Phase 11, with the dead letters |
| Sending invitation emails; turning an approval into a portal link       | Phase 13                        |
| Screens for clients, projects and review (`/app` only lists workspaces) | Phase 13                        |
| Storing tensions from an analysis (the seed has none)                   | Phase 12                        |

## Still open from Phases 9 and 10

These need an account or a second person:

- **Google sign-in.** The code is there; it needs OAuth credentials (see local development).
- **CI.** The workflows have never run on GitHub.
- **A clean-machine run** by a teammate.
- **No cloud resources** exist, and nothing is deployed.
- **No phase tags** were created, by the team's choice.
