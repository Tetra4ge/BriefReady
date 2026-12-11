# @briefready/db

Schema, migrations, row-level security, the query layer and seed data (Phase 10).

- **May import:** contracts
- **Entry points:** `.`

## Choices (Phase 10)

| Concern       | Choice                                                                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Migrations    | SQL files in `supabase/migrations`, applied by the Supabase CLI. The CLI requires that folder                                                           |
| Queries       | Kysely. `src/types.ts` is generated from the database (`npm run types`); CI runs `types:check`                                                          |
| Contact email | `pgcrypto`, with a random key that a migration puts in Supabase Vault. Only `br_encrypt` and `br_decrypt` read it. Losing the vault loses the addresses |
| Vectors       | pgvector with an HNSW cosine index, 1,024 dimensions                                                                                                    |
| Identity      | `withUser` runs `set local role br_member` and sets `request.jwt.claims` inside the transaction                                                         |

`npm run test:db` needs the local platform.
