[← Documentation home](README.md)

# Disclosures

## AI in the product

The app is built to call the open-weight model `openai/gpt-oss-120b` (with `openai/gpt-oss-20b` as fallback) for structured JSON proposals, and `whisper-large-v3-turbo` for batch audio transcription, all served by Groq. Code then checks every proposal via the Assumption Guard. Groq price-table estimates in `backend/llm/src/routing.ts` were checked on `2026-12-12`. The guard demo uses a reply written by hand, and the screen says so.

For Phase 14 live discovery calls, the realtime STT bridge uses an adapter interface with **Deepgram Streaming (`nova-2`)** as the primary real-time provider and **AssemblyAI Streaming** as the backup provider, falling back to browser-local recording + Groq `whisper-large-v3-turbo` batch transcription if both streaming providers are unavailable.

## AI assistance in building it

The application code, tests and much of the repository documentation were written with Claude Code (Anthropic) under the team's direction.

## Libraries

| Library                                                                                     | Licence                | Use                                                        |
| ------------------------------------------------------------------------------------------- | ---------------------- | ---------------------------------------------------------- |
| Next.js, React, React DOM                                                                   | MIT                    | App framework and screens                                  |
| Radix UI (dialog, dropdown menu, tabs, toggle group, tooltip)                               | MIT                    | Accessible controls                                        |
| Zod                                                                                         | MIT                    | Data validation                                            |
| Zustand                                                                                     | MIT                    | Client state                                               |
| TanStack Query                                                                              | MIT                    | Server-state caching and optimistic mutations (v2 web app) |
| Lucide                                                                                      | ISC                    | Icons                                                      |
| Tailwind CSS                                                                                | MIT                    | Styling                                                    |
| TypeScript, Playwright                                                                      | Apache-2.0             | Development and testing                                    |
| Vitest, Vite, ESLint, Prettier, type packages                                               | MIT                    | Development and testing                                    |
| @axe-core/playwright                                                                        | MPL-2.0                | Accessibility checks, testing only                         |
| Fastify and its CORS, Helmet and Swagger plugins, fastify-type-provider-zod, openapi-types  | MIT                    | HTTP API                                                   |
| Kysely, kysely-codegen, node-postgres                                                       | MIT                    | Database access                                            |
| jose, @supabase/ssr, supabase-js, Supabase CLI                                              | MIT                    | Sign-in and local platform                                 |
| ioredis, KafkaJS, Temporal SDK (`client`, `worker`, `workflow`, `activity`)                 | MIT                    | Rate limits, event bus, and durable workflows              |
| ws                                                                                          | MIT                    | Realtime WebSocket gateway (`backend/realtime`)            |
| OpenTelemetry API                                                                           | Apache-2.0             | Tracing                                                    |
| Python extractor (`pydantic`, `pypdf`, `python-docx`, `Pillow`, `httpx`, `kafka-python-ng`) | MIT / BSD / Apache-2.0 | File and audio extraction                                  |
| tsx, Turborepo                                                                              | MIT                    | Running and building                                       |

The local platform runs Supabase (Postgres, Auth, Storage), Redpanda, Debezium, Temporal, Redis, the OpenTelemetry collector and Jaeger as containers, each under its own licence. Redpanda uses the Business Source Licence.

## Fonts

Inter and Poppins, under the SIL Open Font License 1.1.

## Starter

The project was scaffolded with `create-next-app`.

## Data

The example requests were written for this project. The evaluation set is empty.
