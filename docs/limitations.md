[← Documentation home](README.md)

# Limitations

What BriefReady does not do well, what has not been checked, and how to operate it when something goes wrong.

## Understanding the request

- **English only.** The wording rules know English words. When more than 30% of the letters are in another script, the app shows a warning and still runs.
- **Amounts without a currency** are compared as rupees. "50k" and "$50k" are treated as different values.
- **Numeric dates with dashes** (for example 3-4) count as dates only with a year or a date word nearby, so number ranges are not read as dates.
- **Rules-only results** (when the AI is unavailable) never mark anything Confirmed. Findings are Unclear or Missing, and the "many features" conflict checks do not fire, because they count lists that the AI quoted.
- The Assumption Guard checks that quotes exist and that numbers, dates and technologies are supported. It cannot tell whether the AI understood a sentence correctly. See [Assumption Guard](assumption-guard.md).

## Privacy and storage

- Nothing about a request is saved by BriefReady. Reloading the page loses your work.
- Standard terms are saved in your browser only.
- The request text is sent to the AI provider when a key is configured.

## Security

- The rate limit (10 analyses per 10 minutes per address) is held in the memory of each server instance. It slows abuse down but is not a hard limit. It relies on the hosting platform setting the forwarded-for header.
- The content security policy allows inline scripts, which the framework needs for static pages.
- Dependency audit on 11 December 2026: no known vulnerabilities.

## Not yet checked

- No run against the live AI model has been made, so there are no recorded example results. Until they exist, an example falls back to rules-only like any other request.
- The app has not been deployed, so production headers and production speed are unmeasured.
- Safari, screen readers (VoiceOver, NVDA) and 200% zoom have not been tested by hand. Automated accessibility checks run in Chromium.

## Operations

- **Turn the AI off:** set `FORCE_RULES_ONLY=true` in the hosting provider's environment variables and redeploy. The provider is then never called.
- **Change the limit:** set `RATE_LIMIT_PER_10_MIN`.

## Not built yet (Round 3)

- Client reply merge: paste the client's answer and move items from Missing to Confirmed, with quotes from the reply.
- More project types (marketing, consulting) and non-English input.
- Shareable read-only links.
- Only one AI provider is supported.
