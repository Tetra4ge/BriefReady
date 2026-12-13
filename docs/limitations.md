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

## Agreements, memory and proposals

- A typed name is a record of agreement, not a legally verified e-signature.
- The scope sentinel reads each new source after a brief is signed. It raises a request only when the model and the wording checks agree; otherwise it asks a question. Its model half has not been measured.
- Memory search uses a local embedder (hashed words and character triples). It finds shared wording; on the test set it did not beat plain keyword search. Keyword search uses the English text configuration, so other languages match only by plain substring.
- An effort estimate needs three or more similar past projects with recorded hours and says "no estimate" otherwise. Similarity from the local embedder is rough; the threshold (0.5) was set by hand on the demo data.
- The freelancer is not emailed when a client signs; the project status and change request badge update instead.
- Retention deletes sources, their segments, evidence and vectors. Items stay, but lose the evidence that was removed. The daily schedule is not created automatically (see the runbook).
- Logs: only the API's output has been scanned for client text.
- Chaos and load tests have not been run. Nothing has been deployed.

## AI provider limits

- Groq's documented limits for this model are about 8,000 tokens a minute and 200,000 a day, shared by everyone using the app. By estimate that is one or two analyses a minute and a few dozen a day. Check the limits on your own account.
- Over the limit, the app falls back to wording rules and says so. Record the example answers before a demo, so the examples still show AI results.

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
