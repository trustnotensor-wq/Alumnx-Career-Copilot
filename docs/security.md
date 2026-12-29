# Local security review · 30 December 2026

## Scope and evidence

The review covered the local Node application, server request handlers, PostgreSQL integration tests, provider fixtures and the current development client assets. No load was directed at external providers. This review does not cover a deployed host, third-party account controls, dependencies' advisory status, backups or all historic revisions.

- **Secrets.** Both local environment files had mode 0600 and matched the repository ignore rule. A local exact-value scan compared six populated credentials or connection strings, raw and URL-encoded, against 189 repository text files and 122 client asset files. Zero matches at review time. The authenticated reviewer response contained none of the five production-facing values checked. Binary artifacts and transformed values were outside this check.
- **Guest boundary.** Browser sessions use opaque random cookies and hashed lookup. Tests exercised guest ownership, deletion, retry, origin checks and alternate sessions. Authenticated reviewer data comes from the explicit projected report. The anonymous local review endpoint returned 401. Form authentication redirected with 303, and the resulting private report returned 200 with private, no-store.
- **Partner boundary.** An unauthenticated POST to /api/v1/messages returned 401 with a Bearer challenge and private, no-store. The v1 handler uses a separate service credential, namespaced customer hashes, thread-scoped request IDs and an allowlisted response projection. The customer identifier is supplied by the trusted service. It does not authenticate an end user. The current design trusts one bridge across its customer records.
- **Browser controls.** Requests to /, /dashboard, /api/threads, /api/review and /api/v1/messages returned nosniff, no-referrer, frame denial, a content policy restricting framing, base and object loading, and disabled camera, microphone and geolocation access. File selection remains available. This policy does not restrict all script sources.

## Changes exercised

An oversized JSON request previously reached turn dispatch despite the text-length check. The shared reader now checks declared size and counts stream bytes, cancels at overflow or after five seconds, and rejects invalid UTF-8. Chat payloads are limited to 32 KiB. Ratings and reviewer forms are limited to 2 KiB. The test observed HTTP 413 with no persisted turn, followed by a successful normal message. Binary attachments retain their own 5 MiB streaming boundary. The reviewer endpoint rejects unrelated form media types and cross-site browser signals.

The MCP résumé path rejects contact-like strings before transport while retaining canonical date ranges, degrees and technology names. Previously only the keyword path independently checked these strings. A synthetic portal response containing a standalone credential fragment could also survive the original full-URL check. The handler now rejects the full endpoint, long path segments, query values of at least eight characters and session IDs of at least eight characters, including their URL-encoded forms. Tests used synthetic values only. The primary privacy control remains the shortlist's projection of extracted facts. Contact detection does not guarantee removal of every name, URL or sensitive detail from arbitrary text.

## Operating limits

Guest access expires after 30 days. Access expiry alone does not erase database records. Partner identities persist until deletion. The bridge must verify provider callbacks, use opaque customer identifiers, prevent replay of deleted requests and keep the service token off devices. The service token authorizes access across the bridge. Rotate credentials after suspected disclosure. Clearing a reviewer cookie does not revoke an already copied signed token before its one-hour expiry. Reviewer key rotation invalidates existing signatures.

The public host needs TLS, request and connection timeouts, ingress rate limits, secret-free logs and an agreed data-retention policy. In-process admission and spend controls are shared only within one process. The tests do not establish public transport, gateway throttling or end-to-end WhatsApp delivery.

## Reproduction

Use a dedicated TEST_DATABASE_URL ending in _test. The original review ran the following suite with 132 passing tests across nine files.

```sh
rtk proxy bun test tests/reviewer.test.ts tests/jobs-mcp.test.ts tests/jobs-privacy.test.ts tests/threads.test.ts tests/sentiment.test.ts tests/profile-extract.test.ts tests/resume-parser.test.ts tests/gemini.test.ts tests/jobs-normalize.test.ts
rtk proxy bun run typecheck
```
