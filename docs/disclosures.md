[← Documentation home](README.md)

# Disclosures

## AI in the product

The app is built to call Google Gemini (default model `gemini-3.6-flash`) to propose findings. Code then checks every proposal. No run against the live model has been made yet. The guard demo uses a reply written by hand, and the screen says so.

## AI assistance in building it

The application code, tests and much of the repository documentation were written with Claude Code (Anthropic) under the team's direction.

## Libraries

| Library | Licence | Use |
|---|---|---|
| Next.js, React, React DOM | MIT | App framework and screens |
| @google/genai | Apache-2.0 | Gemini client |
| Radix UI (dialog, dropdown menu, tabs, toggle group, tooltip) | MIT | Accessible controls |
| Zod | MIT | Data validation |
| Zustand | MIT | Client state |
| Lucide | ISC | Icons |
| Tailwind CSS | MIT | Styling |
| TypeScript, Playwright | Apache-2.0 | Development and testing |
| Vitest, Vite, ESLint, Prettier, type packages | MIT | Development and testing |
| @axe-core/playwright | MPL-2.0 | Accessibility checks, testing only |

## Fonts

Inter and Poppins, under the SIL Open Font License 1.1.

## Starter

The project was scaffolded with `create-next-app`.

## Data

The example requests were written for this project. The evaluation set is empty.
