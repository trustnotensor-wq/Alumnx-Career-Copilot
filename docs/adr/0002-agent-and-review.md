# 0002 · One conversation, bounded tools and separate review access

Accepted 30 December 2026

Candidates return to the same chat using a browser-specific guest cookie. Identity lasts up to 30 days in that browser. The application has no live WhatsApp connection or verified cross-device identity. The optional [messaging bridge](../whatsapp-api.md) trusts a separate server to verify sender identity and supply an opaque customer and message ID. The public demo leaves it disabled.

The server commits a short reservation before model or portal work. Repeated request IDs replay their receipt. A thread version and deadline fence late writers. Per-process limits alone allow a burst to multiply across serverless instances. PostgreSQL therefore counts pending turns across workers, reserving at most one per conversation, two per owner and eight overall. Two file reservations can be active. On Vercel, four shared portal slots bound the two methods independently. A keyword result remains useful if the résumé search times out. Each process has an eight-connection pool and releases connections before network calls.

The [durable budget](../../db/usage/budget.ts) admits up to six active Gemini calls including at most one background assessment. A short transaction serializes reservations, using the database clock and a conservative cost estimate. Receipt settlement replaces that estimate when usage is known. Deletion removes identifiable attempt history while anonymous reservations continue to count against the rolling limit. The cost of this design is an extra database round trip on model calls. Without a saved reservation, spending stops. Simulated development retains local counters.

## Which decisions belong to the agent?

Explicit actions follow deterministic routes. Ambiguous questions use a bounded intake decision. The provider can choose an allowed intent, while the server owns tool arguments, credentials and execution. A preference preview reranks a saved snapshot. It cannot silently change a hard constraint. Only a confirmed change updates preferences.

Both the displayed order and the selected requisition matter. “The second one” refers to the displayed list. After sorting, an existing selection follows the same requisition. A preview records the proposed query separately and keeps the original retrieval date. Applying it stores the preceding query for undo. A new search or résumé revision invalidates that preview. Reusing the same pool makes the comparison explainable and costs no new search. It can miss jobs that only a fresh portal query would find.

With consent, local extraction produces evidence-backed facts from a PDF or Word document. The live model validates those facts. It does not receive the raw file. Keyword and redacted-profile searches contribute to one pool. The server merges requisitions by portal ID or exact URL and separates supported fits, conflicts and missing evidence. [The simulated ranking comparison](../jobs-evaluation.md) measures what reranking and expanding the pool contribute separately. A skill missing from a résumé remains unverified.

## Who can see which data?

Feedback belongs to an existing completed turn and its owner. Human votes replace one another. A database trigger queues unrated replies. After a 30-second grace period, the worker checks categorical context and records the attempt even when a human vote arrives mid-call. A long-running server polls every 15 seconds. The [hosted worker](../../src/server/sentiment/schedule.ts) instead uses a post-response callback and catch-up on later traffic. This avoids a paid queue for the demo. An interrupted callback can leave an assessment pending on a quiet site. A late vote takes precedence. Simulated work remains separate from live work. The background path leaves 20% of each rolling quota window for interactive turns.

Reviewers see recent pseudonymous traces, vote totals and timing. They cannot read candidate transcripts or portal arguments through that report. The dashboard window includes at most 1,000 turns and can truncate an older conversation. Per-turn p95 covers timed work from reservation through the reply write, excluding the later sentiment task and network transit. Unknown charges remain partial. The reviewer credential is a shared secret suitable for a small private demonstration. A wider deployment needs individual accounts, revocation and access auditing.
