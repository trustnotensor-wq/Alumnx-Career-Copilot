# Direct Gemini integration

Local development uses deterministic model doubles by default. A key on its own never activates Gemini. Production disables those doubles. Missing or invalid live configuration yields HTTP 503 from chat, with no model dispatch. Alumnx Jobs MCP uses separate credentials.

## Cost-optimized text configuration

The [Gemini 3.5 Flash-Lite standard tier](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite#pricing) supports structured output and minimal thinking. The gateway requests minimal thinking for all four stages. These server-only settings reflect the paid text rates checked on 30 December 2026. Recheck pricing before changing models.

```dotenv
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_PRICE_VERSION=google-standard-2026-12-30
GEMINI_INPUT_USD_PER_MILLION=0.30
GEMINI_OUTPUT_USD_PER_MILLION=2.50
GEMINI_CACHED_USD_PER_MILLION=0.03
GEMINI_DAILY_USD=2
```

Recheck project quotas when changing the project, tier or model. The rolling 24-hour limit applies to one running process. With this budget, background assessments stop when their next reservation would take combined spend above $1.60. Restarting the process clears its counters.

## Server configuration

Use the host's secret store or a local, ignored environment file. Keep secrets out of chat, screenshots, recordings, Git and browser-exposed variables. The [Google API key guide](https://ai.google.dev/gemini-api/docs/api-key) explains credential setup.

| Variable | Value |
| --- | --- |
| `GEMINI_MODE` | Set to `live` only after confirming access, pricing and budget. Omit for simulated development. |
| `GEMINI_API_KEY` | Authorized Gemini Developer API key. |
| `GEMINI_MODEL` | Use `gemini-3.5-flash-lite`. The gateway rejects Gemini 1.x, 2.x and unversioned aliases. |
| `GEMINI_PRICE_VERSION` | Short label for the verified rate snapshot, including date and tier. Recorded on each attempt. |
| `GEMINI_INPUT_USD_PER_MILLION` | Nonnegative decimal input price in USD per million text tokens. |
| `GEMINI_OUTPUT_USD_PER_MILLION` | Nonnegative decimal output price including thinking tokens. |
| `GEMINI_CACHED_USD_PER_MILLION` | Optional cached input price. A cached receipt without a known rate leaves estimated cost partial. |
| `GEMINI_RPM`, `GEMINI_TPM`, `GEMINI_RPD` | Positive integer limits for requests/minute, tokens/minute and requests/day. Use the project's actual limits with headroom. |
| `GEMINI_DAILY_USD` | Positive decimal spend cap in USD for the in-process request budget. |

Use the authorized project's [quotas](https://ai.google.dev/gemini-api/docs/rate-limits) and [published rates](https://ai.google.dev/gemini-api/docs/pricing). The calculator assumes one text pricing tier across the app's bounded inputs. Promotional credits are a payment balance, not a zero token rate. The shared limiter resets on process restart. It is designed for one running app process. Apply provider-side billing controls separately.

Configuration is read on process initialization. A clean restart by the process manager is required after changes. Live mode can bill interactive turns and assessments of unvoted live turns. The worker skips simulated turns, including any demo backlog. Background requests stop at 80% of each configured limit to preserve headroom for chat. Use a clean database for release checks. The `X-Career-Mode` chat response header reports `simulated`, `measured` or `unavailable`. It identifies the selected adapter. Check individual receipts to see whether a call actually occurred.

## What goes to Gemini

All four stages use the [generateContent REST endpoint](https://ai.google.dev/api/generate-content) with an API key header and no executable tools.

- Intake chooses from five allowed routes using a bounded request and recent context. Contact-like strings and URLs are redacted.
- Answering selects IDs from retrieved evidence. The server renders original excerpts and retains the local answer when a selection fails validation.
- Extraction validates locally supported facts against redacted excerpts. The original file stays local. A missing, invented or reordered value fails extraction.
- Sentiment uses categorical signals, including follow-up tone when available. No raw transcript is sent by this stage. Human votes take precedence.

The ledger subtracts cached input from regular prompt tokens and adds thinking tokens to output. Provider totals are used for reconciliation. Inconsistent usage remains unknown. Throttling triggers cooldown. Ambiguous failures do not trigger a second paid call.

## Verification

With a dedicated `TEST_DATABASE_URL` ending in `_test`, run `rtk bun test tests/gemini.test.ts`. These tests inject an offline HTTP transport, including a full chat, PDF, evidence and background assessment scenario against an isolated PostgreSQL schema. Simulated receipts exercise the measured adapter path and never establish actual provider performance.

## Local live check · 30 December 2026

The running application reported measured mode. Google returned the configured model via its model lookup. The following rows came from one temporary conversation on Gemini 3.5 Flash-Lite. Prices use the [standard text rates](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite) above. Times measure provider calls. Estimates exclude application hosting and may differ from billing after credits.

| Stage | Observed behavior | Input tokens | Output tokens | ms | Estimated USD |
| --- | --- | ---: | ---: | ---: | ---: |
| Answering | Founder answer included Vijender and L29 | 158 | 7 | 790 | 0.0000649 |
| Intake | Ambiguous follow-up requested clarification | 71 | 12 | 494 | 0.0000513 |
| Extraction | Fictional PDF produced 36 months and three skills | 177 | 68 | 570 | 0.0002231 |
| Sentiment | Unrated reply classified neutral after the voting window | 62 | 3 | 465 | 0.0000261 |
| Total | Four successful attempts | 468 | 90 | | 0.0003654 |

Two other replies received human votes. Neither was inferred. A second session used the fictional résumé with both live job searches. Keyword and résumé tool calls took 628 and 651 ms. The agent showed one supported AI Engineer fit with an HTTPS link, held seven listings for confirmation and excluded two. Portal results change. The authenticated report contained measured activity and tool names. Neither secret, the raw query nor the tested identifiers appeared in the response. Temporary threads were deleted after verification.

The local daily cap is $2. Credit balance is separate from request limits. The local limit is per process. Avoid multiple replicas without shared enforcement.

## Account quota verification · 30 December 2026

Google AI Studio showed the alumnx project on Tier 1. The displayed masked key suffix matched the configured server key. The Gemini 3.5 Flash Lite text-output row matched all three environment limits.

| Limit | Project | Configured |
| --- | ---: | ---: |
| Requests per minute | 4,000 | 4,000 |
| Tokens per minute | 4,000,000 | 4,000,000 |
| Requests per day | 150,000 | 150,000 |

These limits are shared with any other consumers of the project. The $2 rolling daily cap is enforced by this app process. This check did not measure available credits, change limits or load-test Google.
