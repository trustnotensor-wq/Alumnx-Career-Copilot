# Security controls and verification

## Access and retention

Browser sessions use opaque random cookies and hashed database lookups. Thread reads, submissions, feedback and deletion require ownership. Guest access expires after 30 days. Expiration does not erase data. Chat deletion removes associated turns, profiles, feedback and attempt records. Anonymous [Gemini reservations](gemini.md) remain through their budget windows.

The [messaging bridge](whatsapp-api.md) uses a separate service credential and supplies opaque customer IDs. The app hashes these IDs in a separate namespace. The bridge must verify sender identity, provider signatures and event freshness, prevent replay after deletion and keep credentials off devices. Its credential covers all its customers. Partner identities persist until deletion.

The reviewer signs in separately. The report projects activity, evidence IDs, ratings and usage for the latest 1,000 retained turns. It omits transcripts, attachments and tool arguments. Signing out clears the cookie. A copied token remains usable until its one-hour expiry or reviewer key rotation. The dashboard uses a same-origin referrer policy so form submissions retain an origin. Other routes default to no referrer. The content policy restricts framing, base URLs and objects but does not restrict all script sources.

## Data sent outside the app

The application stores chat text for history. The model context uses separate redaction. Recognized phone numbers, email addresses, URLs, introductions, addresses, ID disclosures and salary amounts are masked before sending current or recent messages to Gemini. Sentiment sends categorical signals only. Pattern matching can miss sensitive details or hide useful evidence. Use fictional candidate information.

Résumé processing requires explicit consent. The server parses PDF, DOC and DOCX files in a restricted Node process. It retains supported facts and short excerpts, plus a digest for replay. It does not persist the original file or full extracted document. Gemini receives candidate facts with excerpts. The portal can receive the role keyword and a separate projection of supported résumé values, including in simulated model mode. Salary filters stay local.

Both portal search paths reject recognized contact patterns, introductions, personal IDs and address disclosures. Checks run before stripping search phrases, on saved keywords during refresh and at the transport boundary. A bare name without an introduction can still resemble a job keyword. Response checks reject known endpoint and credential fragments, including URL-encoded forms. The tests use synthetic values. These checks cannot guarantee removal of every private detail from arbitrary text.

## Limits and recovery

| Boundary | Behavior |
| --- | --- |
| Request bodies | The shared reader checks declared and streamed bytes, rejects invalid UTF-8 and cancels after five seconds. Chat JSON is limited to 32 KiB. Browser feedback and reviewer forms are limited to 2 KiB. |
| Résumé upload | The browser reads `X-Resume-Max-Bytes` from the thread list. It checks 4 MiB on Vercel and 5 MiB elsewhere before upload. The server enforces 5 MiB on declared and actual bytes. A host can return 413 before the app receives the body. |
| New conversations | In production or on Vercel, six chats created or updated within the last minute block another creation for that owner. Reopening the current chat remains available. |
| New turns | The same hosted policy admits up to 24 new turns per owner in a rolling minute across conversations, including uploads and failed turns. Matching retries return the stored receipt first. Reusing the ID with different content returns 409. Excess work receives 429 and retry guidance. |
| Concurrent work | PostgreSQL limits active foreground turns to one per conversation, two per owner and eight overall. Two turns may hold a file reservation. On Vercel the database also reserves up to four pending portal calls, one per method. Local process guards remain in place. Live model reservations are shared across instances. |
| Database | Each app pool allows eight connections and a 500 ms acquisition timeout. On Vercel the pool uses a five-second idle timeout and the platform's pool lifecycle hook. The idle-error metric excludes driver messages. |
| Chat reads | Thread-list and history GETs retry one explicit 503 after one second unless the server requests a longer wait. This policy excludes POSTs, including opening a new chat and sending a message. Long histories stream in bounded UTF-8 chunks. The database and browser still materialize full history. |

The 4 MiB browser limit leaves room under [Vercel's default request limit](https://vercel.com/docs/functions/limitations). Enabling native support for larger requests alone does not raise the browser preflight limit. The bridge must also account for the host's request limit. No raw upload staging service is used.

Two independent PostgreSQL pools held four simulated portal requests open. A fifth received a busy response before dispatch. With one slot left, a two-method search returned a partial result. Expiring the stalled reservations restored both methods. These leases last until the turn commits or expires. Deleting an in-flight turn can release a lease before the transport settles. Each worker still bounds its own active transports and handles portal cooldown locally.

The owner limits count retained database records. Deletion removes their contribution. They do not limit new guest identities or replace ingress controls. A public host still needs TLS, network timeouts, ingress throttling, log safeguards and a retention policy. A slow database wake can still produce 503. On Vercel, delayed sentiment checks depend on best-effort callbacks and subsequent traffic for [recovery](gemini.md#unvoted-replies).

## Hosted verification · 30 December 2026

The production demo used a separate pooled application role. The runtime could write its own application tables and read the reviewed knowledge sections. Schema changes and knowledge writes stayed with the migration role. The optional messaging credential was absent.

- A fresh guest received a Secure, HttpOnly, SameSite=Lax cookie. A second guest received 404 on a private read and a feedback attempt. The first guest's vote was unchanged. Replaying a search kept its turn ID. Reusing that ID for a different request returned 409.
- The anonymous review API and the unconfigured partner message endpoint each returned 401. A private sign-in returned 303 and a Secure, HttpOnly, SameSite=Strict cookie. Authenticated API access returned 200 with private, no-store. Logout returned 303 with Max-Age=0. The report contained neither the tested provider values nor the tested job and conversation strings.
- On release `8ebd6f1`, five public responses and eight linked client assets were checked against 20 local and production configuration values in raw and URL-encoded form. No matches were found. The five responses were the home and dashboard pages, thread list, review API and partner message endpoint. Each had frame, content-type, referrer and permissions headers. The thread list advertised measured mode with a 4 MiB browser limit. A separate local test with production settings and the live key removed returned a generic 503, with no fallback to doubles.
- The repository scan included 230 tracked files at the time of the check. It found none of the same values. The local environment files were ignored and had mode 0600. This check covers specific values in the current tree and downloaded responses. It does not cover transformed fragments, every possible lazy-loaded asset, repository history or platform logs.

## Historical local review · 30 December 2026

The earlier review covered the local Node application, server request handlers, PostgreSQL integration tests, provider fixtures and development client assets at that time. No load was directed at external providers. It did not cover a deployed host, third-party account controls, dependencies' advisory status, backups or all historic revisions.

- **Secrets.** Both local environment files had mode 0600 and matched the repository ignore rule. A local exact-value scan compared six populated credentials or connection strings, raw and URL-encoded, against 189 repository text files and 122 client asset files. Zero matches at review time. The authenticated reviewer response contained none of the five production-facing values checked. Binary artifacts and transformed values were outside this check.
- **Guest boundary.** Browser sessions use opaque random cookies and hashed lookup. Tests exercised guest ownership, deletion, retry, origin checks and alternate sessions. Authenticated reviewer data comes from the explicit projected report. The anonymous local review endpoint returned 401. Form authentication redirected with 303, and the resulting private report returned 200 with private, no-store.
- **Partner boundary.** An unauthenticated POST to /api/v1/messages returned 401 with a Bearer challenge and private, no-store. The v1 handler uses a separate service credential, namespaced customer hashes, thread-scoped request IDs and an allowlisted response projection. The customer identifier is supplied by the trusted service. It does not authenticate an end user. The current design trusts one bridge across its customer records.
- **Browser controls.** Requests to /, /dashboard, /api/threads, /api/review and /api/v1/messages returned nosniff, no-referrer, frame denial, a content policy restricting framing, base and object loading, and disabled camera, microphone and geolocation access. File selection remains available. This policy does not restrict all script sources.

The historical suite passed 132 tests across nine files. An oversized JSON request returned 413 without a persisted turn, followed by a successful normal message. The secret scan and local HTTP observations above apply only to that review.

## Current local checks

Use a dedicated local `TEST_DATABASE_URL` ending in `_test`. The expanded suite passed 258 tests across 14 files. It includes two independent connection pools competing for an owner's last admission slot, recovery from an idle PostgreSQL disconnect, mocked browser uploads and read retries, and sentiment recovery with simulated callbacks. It does not establish deployed transport limits, cloud behavior or end-to-end WhatsApp delivery.

```sh
rtk proxy bun test tests/reviewer.test.ts tests/chat-pool.test.ts tests/integration-api.test.ts tests/jobs-mcp.test.ts tests/jobs-privacy.test.ts tests/threads.test.ts tests/sentiment.test.ts tests/sentiment-schedule.test.ts tests/agent.test.ts tests/profile-extract.test.ts tests/profile/upload.test.ts tests/resume-parser.test.ts tests/jobs-normalize.test.ts src/features/chat/chat.test.tsx
```
