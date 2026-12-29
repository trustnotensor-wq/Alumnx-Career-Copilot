# How we evaluate Career Copilot

Local review, 30 December 2026. Offline tests use PostgreSQL and the application handlers with simulated model and portal responses. The live check below is reported separately. No result below estimates a judge's score.

## What failed first

A question asking what a portfolio README should explain triggered “Which role would you like me to explain?” The answer was in the document. Retrieval never ran. Recording the route and citation IDs let us distinguish that failure from a search miss. We changed routing for explicit organization questions and kept job references tied to saved results.

An unrelated failure surfaced when the digit 3 in “3 years of experience” matched a section number. We now check the career-stage range in the row. The tests include a contradictory nine-year example and an unrelated project with no documented programming language.

## Knowledge and context

The [original benchmark](../tests/kb-benchmark.test.ts) contains 12 direct questions, six follow-ups and six unsupported requests. Half were reserved. The original development record reports 6/12 on the first reserved run. All 24 now pass. The target was at least 17/18 supported and 6/6 unsupported. Supported answers need both an answer and matching evidence. These tests check named facts and source support. They cannot detect every irrelevant excerpt or misleading omission.

| Additional sample | Initial observation | After changes |
| --- | --- | --- |
| [Conversational phrasing](../tests/eval/questions.ts) | 11/18 supported and 6/6 unsupported | 18/18 and 6/6 |
| [Programs and careers](holdout.md) | 0/9 supported and 3/3 unsupported | 9/9 and 3/3 |
| [Independent review](../tests/kb-integration.test.ts) | 4/8 supported and 5/8 unsupported | 8/8 and 8/8 |
| [Secondary topics](final-check.md) | 0/9 supported and 3/3 unsupported | 9/9 and 3/3 |

The samples overlap in intent. We used their failures to change routing, topic matching and constraints. **Every post-change number is regression coverage.** On unfamiliar questions, excessive abstention remains the clearest risk. The system uses English lexical search and explicit topic constraints. Gemini selects excerpts after retrieval and cannot recover a missed section. An independent assessment needs new questions labeled before running the next release.

[Chunk comparison](chunking.md) measures whether the top three retrieved chunks contain all required evidence. Preserving headings and table rows covered 13/16 queries versus 5/16 for 25-word windows and 4/16 for shifted windows. Structured chunks were longer. Capping the structured context at 75 words gave 11/16. This is a retrieval experiment, separate from answer quality.

## Live knowledge replay

Run `rtk bun tests/eval/live.ts --live` only with an authorized, already running localhost:3000 in measured mode. This opt-in command makes billable requests and deletes each temporary conversation. It stops on a failed or unpriced provider attempt. It checks answer facts, source, revision, topic, week and abstentions. The live model may choose a subset of source sentences, so the offline exact-excerpt assertion is intentionally stricter.

The first replay scored 23/24. The model routed a CrewAI follow-up to a job explanation despite the preceding MCP lesson. A direct teaching-context rule corrected it. The second scored 23/24, missing a duration question beginning with “And”. The route now handles that connective. A regression test forces an incorrect intake prediction for all six contextual questions. Each bypasses intake while an explicit job search can still switch intent.

The final local HTTP replay scored **24/24**, including six unsupported questions. The 24 measured model calls including primers cost an estimated $0.0015115. The two earlier runs were $0.0015786 and $0.0015893. These results are from the same known evaluation set. [Live stage receipts and the portal check](gemini.md) are recorded separately.

## Recommendations

[Six fictional candidates](jobs-evaluation.md) each have two sets of preferences. The labeled pool contains 17 relevant appearances across the 12 cases. Raw résumé order surfaced four, reranking the same pool surfaced eight, and adding the keyword search surfaced 16. All 16 links matched the source strings. None of the 16 conflicted with a hard constraint or had unresolved evidence. All eight cases with supported jobs received at least one. Four had none. A top-three cap can omit a fourth qualified role.

## Observability and feedback

Each turn records its outcome, elapsed time, route, source IDs, tool outcomes and model attempts. [The reviewer view](../src/server/review/report.ts) projects the last 1,000 turns. Conversation totals are limited to that window. The private chat retains its own history. A missing receipt is unknown. No model call and an unpriced call have different meanings.

A ten-reply fixture moves from four human ratings, five inferred and one unknown to five human, four inferred and one unknown after a late vote. Inference costs remain in the ledger. Tests cover deletion, expired leases, worker restart, concurrent claims, separate simulated and measured queues, and insufficient quota. The simulated sentiment test measures workflow correctness. Sentiment accuracy on real conversations is unmeasured.

## Reproduction

Use the [local setup](../README.md) and an isolated test database. The two independent runners print outcomes even when a case misses. Read their scores.

```sh
rtk bun test --force-exit
rtk bun run typecheck
rtk bun tests/eval/questions.ts
rtk bun tests/eval/holdout.ts
rtk bun tests/eval/final-check.ts
rtk bun tests/eval/chunks.ts
rtk proxy env JOBS_EVAL_REPORT=1 bun test tests/jobs-benchmark.test.ts
rtk proxy node --test tests/profile/upload-runtime.ts
rtk bun tests/eval/capacity.ts --quota-probe
rtk bun tests/eval/capacity.ts --bursts
rtk bun tests/eval/ceilings.ts
rtk bun tests/eval/recovery.ts
rtk bun tests/eval/capacity.ts --hour
```

A burst of 42 sequential uploads admitted 38 at the simulated 38 requests/minute cap. Raising only the test limit to 120 admitted all 42. The normal limit stays in place. The Node pooled client recovered immediately after HTTP 413. Bun 1.3.14 previously reset a pooled connection in this sequence. The application uses Node for serving requests.

## One-hour local capacity runs

Two overlapping runs used separate processes and disposable schemas. Each scheduled 600 turns every six seconds across 300 guest owners, comprising 360 founder questions, 120 searches, and 120 fictional PDF, DOC and DOCX uploads. Both used the in-process HTTP handlers, real parser and PostgreSQL, simulated external providers and the normal timer. The first started before the admission changes. The second included them. Both started before the final live follow-up routing changes. The repeated inputs do not exercise those follow-ups.

| Run | Valid | Chat p95 | File p95 | Assessments at final reply |
| --- | ---: | ---: | ---: | ---: |
| Initial | 600/600 | 12 ms | 156 ms | 593 evaluated, 7 pending |
| With final drain observation | 600/600 | 13 ms | 180 ms | 593 evaluated, 7 pending |

On the second run, the oldest pending assessment was 36 seconds old. Two of seven were eligible. The worker averaged 9.9 assessments per minute during traffic. After the last voting window closed, two remained. One 15-second polling interval later all 600 were evaluated, with zero pending, running or unknown. The fictional cost was $0.324.

In the second run, synchronized bursts of 30 and 50 admitted eight each. The other 22 and 42 received HTTP 429 and retry guidance within 44 ms and 23 ms respectively. Holding all eight database connections produced HTTP 503 in 502 ms without dispatch. Another owner received 404 and the legitimate owner recovered. Separate integration tests exercise row lock timeout and deadline fencing. A host must also enforce transport timeouts for stalled body uploads. These local timings exclude external provider latency and public network overhead.

## Resource limits and fault recovery

The [overlapping limits probe](../tests/eval/ceilings.ts) holds eight real SQL connections, four simulated MCP transports and six simulated model calls including one background assessment while starting two isolated PDF readers. The next model request, second simultaneous sentiment request, fifth portal search and third PDF reader were rejected. Both admitted readers extracted Python. The extra SQL checkout timed out. A separate handler run with all eight clients held returned 503 in 502 ms, with retry guidance and zero dispatches.

A simulated portal 429 with a one-second retry interval blocked a second client before dispatch. A request at 1,052 ms succeeded. With just the résumé search stalled, the application aborted it after 5,003 ms and preserved the keyword result and a partial-coverage warning. The model transport tests also exercise a simulated 429 and 503, including cooldown and prevention of duplicate spend.

The [real-time recovery probe](../tests/eval/recovery.ts) takes about a minute. Deliberately stalled coordinators returned HTTP 409 after 12,002 ms for chat and 25,002 ms for a PDF. Their late replies did not advance either conversation. These are application handler measurements with normal timer jitter.

Six unvoted replies aged through the 30-second voting window. A child worker exited after durably reserving its first model call and before returning a receipt. At restart, the oldest pending item was 30.22 seconds old. A fresh process waited for the 30-second lease to expire. By its second scheduled poll, it had classified all five remaining replies. The parent observed completion in 30.149 seconds including process startup and sampling, or 9.95 evaluations per minute including the lease wait. The unfinished call stayed unknown and was never replayed. Six distinct turns produced six attempts. The five known simulated charges totaled $0.000460. No amount is assumed for the lost receipt.

These probes use a dedicated test database, simulated services and real local file workers. They establish behavior for one process and a replacement worker. Public host limits, sustained provider throughput and cross-replica budgets require separate validation.

## Questions for Alumnx

- Which entry point will automated checks use, and how will they preserve the guest session across turns?
- Will knowledge answers be judged against a fixed document revision or the latest published copy?
- The overview and participant guide give different announcement dates. Which source should govern event questions? The agent currently uses the designated knowledge document only.
- For changing job listings, will assessment compare against contemporaneous portal results or a saved response?

No organizer response is assumed. [Gemini activation](gemini.md) requires authorized credentials and confirmed quotas. The hosted application, sustained provider capacity and submission video remain unverified.
