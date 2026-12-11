# @briefready/api

Fastify HTTP API (Phase 10).

- **May import:** any package, never another app
- **Entry points:** `src/server.ts`; routes in `src/routes.ts`, one use case each in `src/services/`
- **Description:** [api-v2.md](../../docs/02-technical/api-v2.md) and `openapi.json`; the live page is `/docs` in development
- **Run:** `npm run dev` here, after `npm run platform:up`
- **Rule:** a use case reaches the database only through `inWorkspace` or `inProject` (`src/context.ts`), which check the role and set the identity
