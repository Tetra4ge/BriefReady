# BriefReady — project instructions

## Git commits

- Never add Claude or any AI assistant as author, co-author or contributor. No `Co-Authored-By` trailer and no "Generated with" line in commit messages or pull request descriptions.
- Commit with the repository's configured git user as the only author.
- Write commit messages in the imperative mood, one small change per commit.
- Name branches after the phase's technical name (`phase-1-core-pipeline`, `phase-2-assumption-guard`, …) and prefix commit messages with it, for example `core-pipeline: add the text layer`.

## How to build

- The plan is in `docs/03-phases/`, built one phase at a time. Start from `docs/README.md`.
- The specs in `docs/02-technical/` are binding. To change a data shape, edit `docs/02-technical/data-contracts.md` first, then the code.
- Write the test before the code. No unit or integration test may call the real model.

@AGENTS.md
