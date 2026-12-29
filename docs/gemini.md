# Direct Gemini integration

Local development uses deterministic model doubles by default. A key on its own never activates Gemini. Production disables those doubles. Missing or invalid live configuration yields HTTP 503 from chat, with no model dispatch. Alumnx Jobs MCP uses separate credentials.

## Cost-optimized text configuration

For [Gemini 3.5 Flash-Lite](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite#pricing), the gateway requests structured output and minimal thinking for all four stages. These example server settings reflect the paid text rates recorded on 30 December 2026. Recheck the applicable tier and rates before release.

```dotenv
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_PRICE_VERSION=google-standard-2026-12-30
GEMINI_INPUT_USD_PER_MILLION=0.30
GEMINI_OUTPUT_USD_PER_MILLION=2.50
GEMINI_CACHED_USD_PER_MILLION=0.03
GEMINI_DAILY_USD=2
```

With this example budget, background assessments stop when the next reservation would take combined estimated spend above $1.60 in a rolling 24 hours. Interactive calls can use the remaining headroom up to $2. Request and token limits can stop either kind of work sooner.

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
| `GEMINI_DAILY_USD` | Positive decimal limit on estimated USD spend in a rolling 24 hours. |

Use the authorized project's [quotas](https://ai.google.dev/gemini-api/docs/rate-limits) and [published rates](https://ai.google.dev/gemini-api/docs/pricing). The calculator assumes one text pricing tier across the app's bounded inputs. Promotional credits affect the payment balance. Keep the token rates configured. Apply provider-side billing controls separately.

Configuration is read on process initialization. All instances sharing a database need consistent limits and pricing. The `X-Career-Mode` chat response header reports `simulated`, `measured` or `unavailable`. It identifies the selected adapter. Check individual receipts to see whether a call actually occurred.

## Reservations and receipts

The live app reserves capacity in PostgreSQL before dispatch. Instances sharing the same tables count requests and tokens over one minute, and requests and estimated USD over 24 hours. Admission serializes in a short transaction. No database connection stays checked out during generation. Missing reservation tables or a failed pending receipt write prevent dispatch. Simulated calls use process-local counters.

The gateway allows six active calls, including at most one sentiment call. Background work yields at 80% of each quota and cannot start when five slots are occupied. A crashed instance's active reservation counts toward concurrency for one minute. The longer spend and request windows survive restarts and chat deletion.

The reservation uses the UTF-8 context size plus an instruction allowance and the stage's output ceiling. Known usage replaces that estimate. Cached input is subtracted from regular input and priced separately. Thinking tokens count toward output. Missing, inconsistent or unpriced usage leaves cost unknown on the receipt and retains the conservative budget reservation. An unknown cost is never counted as free.

The initial migration seeds recent measured USD receipts with known costs once, using recorded dispatch times or turn deadlines as available. Unknown historic charges and activity outside this database cannot be reconstructed. The reviewer's latest 1,000 retained turns can omit older or deleted charges. Use the provider's billing records for reconciliation.

The direct adapter treats transport failures and HTTP 429 or 503 as ambiguous. It does not repeat a potentially billable call. For 429 and 503, settlement records a shared cooldown using a positive numeric `Retry-After` in seconds, capped at a day, or 60 seconds by default. Each foreground turn allows at most three model attempts across stages. Sentiment allows one.

## What goes to Gemini

All four stages use the [generateContent REST endpoint](https://ai.google.dev/api/generate-content) with an API key header and no executable tools.

- Intake chooses from five allowed routes using a bounded request and recent context. The server masks recognized contact details, introductions, personal identifiers and salary disclosures before truncating each message. See [privacy limits](security.md).
- Answering selects IDs from retrieved evidence. The server renders original excerpts and retains the local answer when a selection fails validation.
- Extraction validates locally supported facts against redacted excerpts. The application server parses the file and sends only candidate values and their excerpts. A missing, invented or reordered value fails extraction.
- Sentiment uses categorical signals, including follow-up tone when available. No raw transcript is sent by this stage. Human votes take precedence.

## Unvoted replies

Completing a turn queues an assessment with a 30-second voting window. Live workers skip simulated replies. A human vote supersedes inference, even if the call was already billed. The local worker polls every 15 seconds. On Vercel, successful turn requests schedule a bounded check with Next.js `after()`. Later history reads can pick up overdue work. Callback execution is best effort. Without further traffic, interrupted work may remain pending. Recovery marks uncertain dispatches and work older than 24 hours unknown. It does not repeat a potentially paid assessment.

## Verification

With a dedicated local `TEST_DATABASE_URL` ending in `_test`, run the following offline checks.

```sh
rtk proxy bun test tests/gemini.test.ts tests/model.test.ts tests/model-budget.test.ts
```

The local run passed 39 tests across three files. Injected transports and isolated PostgreSQL schemas exercised chat, PDF extraction, evidence selection, background assessment, concurrent gateways, restart accounting, cooldown and missing usage. These checks do not measure provider latency or validate a deployed account.

## Historical local live check · 30 December 2026

The running application reported measured mode. Google returned the configured model via its model lookup. The following rows came from one temporary conversation on Gemini 3.5 Flash-Lite. Prices use the [standard text rates](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite) above. Times measure provider calls. Estimates exclude application hosting and may differ from billing after credits.

| Stage | Observed behavior | Input tokens | Output tokens | ms | Estimated USD |
| --- | --- | ---: | ---: | ---: | ---: |
| Answering | Founder answer included Vijender and L29 | 158 | 7 | 790 | 0.0000649 |
| Intake | Ambiguous follow-up requested clarification | 71 | 12 | 494 | 0.0000513 |
| Extraction | Fictional PDF produced 36 months and three skills | 177 | 68 | 570 | 0.0002231 |
| Sentiment | Unrated reply classified neutral after the voting window | 62 | 3 | 465 | 0.0000261 |
| Total | Four successful attempts | 468 | 90 | | 0.0003654 |

Two other replies received human votes. Neither was inferred. A second session used the fictional résumé with both live job searches. Keyword and résumé tool calls took 628 and 651 ms. The agent showed one supported AI Engineer fit with an HTTPS link, held seven listings for confirmation and excluded two. Portal results change. The authenticated report contained measured activity and tool names. Neither secret, the raw query nor the tested identifiers appeared in the response. Temporary threads were deleted after verification.

This earlier run used a $2 process-local cap. The current live runtime uses the shared reservation tables described above.

## Historical account quota verification · 30 December 2026

Google AI Studio showed the alumnx project on Tier 1. The displayed masked key suffix matched the configured server key. The Gemini 3.5 Flash Lite text-output row matched all three environment limits.

| Limit | Project | Configured |
| --- | ---: | ---: |
| Requests per minute | 4,000 | 4,000 |
| Tokens per minute | 4,000,000 | 4,000,000 |
| Requests per day | 150,000 | 150,000 |

These recorded limits were shared with any other consumers of the project. This check did not measure available credits, change limits or load-test Google. Confirm the project's current limits independently of this historical snapshot.
