# BriefReady

> Turn a vague project request into a clear, editable brief, without guessing.

BriefReady reads one pasted client request and labels every point **Confirmed**, **Unclear** or **Missing**. Confirmed and Unclear points carry a quote that code has verified in the original text. The gaps become a ranked list of questions ready to send.

## Documentation

| Start here | |
|---|---|
| [Overview](docs/README.md) | Milestones, document map, phases, rules of the build |
| [Product](docs/01-product/PRD.md) | What we build and why |
| [Technical](docs/02-technical/TRD.md) | Architecture and specifications |
| [Phases](docs/03-phases/phase-0-foundation.md) | Step-by-step build, Phase 0 to 8 |
| [Quality](docs/04-quality/test-plan.md) | Test plan and acceptance checklist |

## Run it

```bash
npm install
npm run dev     # http://localhost:3000
npm test
```

Needs Node 24 or later. Copy `.env.example` to `.env.local` and fill in the values.
