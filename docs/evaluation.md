# How we evaluate Career Copilot

Release review, 30 December 2026 IST. [Hosted chat](https://alumnx-career-copilot.vercel.app/) · [Release procedure](deployment.md) · [Security checks](security.md#hosted-verification--30-december-2026)

## Hosted evidence

The final HTTPS regression replay scored **104/104** on previously examined cases. The most recent independent sample scored **9/12 before changes**. These figures answer different questions. Only the first attempt on newly labeled examples tests generalization. A passing replay shows that the tested behavior survived the changes.

| Sample | Earlier observation | Hosted release `8ebd6f1` | Supported / abstained | Foreground calls | Estimated USD |
| --- | --- | ---: | ---: | ---: | ---: |
| [Original](../tests/fixtures/knowledge.ts) | 23/24 first live replay | 24/24 | 18 / 6 | 1 | 0.0000796 |
| [Additional wording](../tests/fixtures/blind.json) | 24/36 after adding candidate selection, later 34/36 on a regression | 36/36 | 27 / 9 | 32 | 0.0110352 |
| [Release questions](../tests/fixtures/release-questions.json) | 13/20 first measured run | 20/20 | 16 / 4 | 21 | 0.0077524 |
| [Audit](../tests/fixtures/audit-questions.json) | 10/12 first hosted run | 12/12 | 9 / 3 | 10 | 0.0033658 |
| [Independent questions](../tests/fixtures/independent.json) | 9/12 first hosted run | 12/12 | 9 / 3 | 13 | 0.0053388 |
| **Total on replay** | | **104/104** | **79 / 25** | **77** | **0.0275718** |

The last 12 labels were [committed before execution](https://github.com/trustnotensor-wq/Alumnx-Career-Copilot/commit/e4836dfbae99112f1044eb5188e80a82fc13e5db). They include four follow-ups. The first run returned seven supported answers and two appropriate abstentions. Two facts were missed. The qualifier check treated “at” after “learn” as a topic, and intake could not place a learner's testimonial. A follow-up about attending a workshop in Telugu received generic clarification. We fixed those routes and now require explicit evidence for recognized languages. The earlier audit had selected an irrelevant fee reference for an entry requirement and mishandled a technical comparison. A repeated larger sample also exposed a masked request that picked an unsupported citation. The hosted release keeps fully masked requests on the local evidence path.

The four JSON sets require the pinned official revision, acceptable source lines and every labeled fact in the answer and citations. Unsupported cases must explicitly report missing evidence without citations. The original benchmark checks headings, facts and weeks. Its old scoring rule additionally required an answering call for every supported question. That rule scored **7/24** on the current release. Seventeen answers copied every returned excerpt verbatim in order, one used model selection, and six abstained. The [runner](../tests/eval/live.ts) reports both counts and supports `--require-answering` for the earlier rule. This separates answer correctness from the cost of invoking a model.

Each case uses a fresh guest and deletes its temporary conversation. Counts include context-setting turns and exclude subsequent background assessments. Costs use measured token receipts at configured rates. They exclude hosting and database costs. The sample size, subject overlap and tuning on observed failures limit any prediction of unseen accuracy. Passing these checks cannot rule out other irrelevant, incomplete or unsupported answers.

The simulated adapter deliberately skips semantic section selection. The same four JSON sets in offline mode scored 18/36, 4/20, 6/12 and 3/12 respectively. All 19 unsupported cases abstained. Of 61 supported questions, 49 were missed. These diagnostic runs exit nonzero on a miss. The separate deterministic regression suite passed 618 tests in 40 files, including a clean archive with a frozen lockfile, isolated migration and 191 imported sections.

## Hosted conversation

A new guest uploaded the [fictional PDF](../tests/fixtures/resume/candidate.pdf) after asking about LangGraph, MCP and pytest. The app cited Week 2 and Week 6, abstained for pytest and recovered 36 months of experience. Both live searches returned data. The Python search yielded nine distinct listings. In Bengaluru, two needed confirmation and seven conflicted. The Hyderabad preview added Heizen and DataBeat. Both cards had passing checks, supported evidence and unchanged links. Applying the preview, inspecting skill gaps and undoing the change preserved the date and original order. Five skills tied at one mention in two jobs. The response disclosed the tie. The full set of eight explicit follow-ups used no additional searches or foreground model calls.

In this 13-turn session on the preceding build, one human Happy vote and 12 background assessments appeared separately. After the last pending assessment settled, the private reviewer report matched 13 unique receipts, 925 input tokens, 104 output tokens and **$0.0005375**. Extraction alone cost $0.0002231. A matching retry kept the original turn ID, different content with that ID returned 409, and a second guest's read and vote both returned 404. All 13 turns, the rating and restored Bengaluru filter survived replacement of the deployment. The test session was removed afterward. The [opt-in script](../tests/eval/journey.ts) repeated all 13 turns on release `8ebd6f1` with one foreground attempt at $0.0001856. That replay deleted the session immediately and did not include subsequent assessments. No employer, vacancy or eligibility outcome is guaranteed on a new search.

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

Use only with authorization to incur real provider charges. These commands target the public demo. Omitting `--hosted` from the knowledge checks selects an already running localhost:3000 in measured mode. Each runner has its own foreground stop threshold.

```sh
rtk bun tests/eval/live.ts --live --hosted
rtk bun tests/eval/blind.ts --live --hosted
rtk bun tests/eval/blind.ts --release --live --hosted
rtk bun tests/eval/blind.ts --audit --live --hosted
rtk bun tests/eval/blind.ts --independent --live --hosted
rtk bun tests/eval/journey.ts --live --hosted
```

### Earlier local replay

Run `rtk bun tests/eval/live.ts --live` with the existing measured local server. This opt-in command makes billable requests and deletes each temporary conversation. It stops on a failed or unpriced provider attempt. It checks answer facts, source, revision, topic, week and abstentions. The live model may choose a subset of source sentences, so the offline exact-excerpt assertion is intentionally stricter.

The first replay scored 23/24. The model routed a CrewAI follow-up to a job explanation despite the preceding MCP lesson. A direct teaching-context rule corrected it. The second scored 23/24, missing a duration question beginning with “And”. The route now handles that connective. A regression test forces an incorrect intake prediction for all six contextual questions. Each bypasses intake while an explicit job search can still switch intent.

The final local HTTP replay scored **24/24**, including six unsupported questions. The 24 measured model calls including primers cost an estimated $0.0015115. The two earlier runs were $0.0015786 and $0.0015893. These results are from the same known evaluation set. [Live stage receipts and the portal check](gemini.md) are recorded separately.

## Recommendations

The [larger frozen comparison](jobs-evaluation.md) used eight fictional profiles and 16 preference cases, with 112 appearances of 56 unique requisitions. Raw résumé order showed 6 relevant jobs in 48 positions, including 24 hard conflicts. Reranking the same pool showed 13 relevant jobs in 15 positions. The combined search showed 31 relevant jobs in 31 positions, preserved all 31 links, reached every case with at least one supported job and correctly left the one negative case empty. It surfaced 31 of 32 relevant appearances. The fourth eligible listing fell below the display limit. All costs and labels in this comparison are simulated.

The archived two-city case uses two years of experience. With the target already set to AI Engineer, Bengaluru admitted only Qualcomm. A Hyderabad preview added DataBeat. The seven-year requirement still excluded the senior role. Applying and undoing worked without another search. LangGraph appeared in both listings, as a mention in each. The two-city tests use a frozen sample and never seed the live app.

[Six fictional candidates](jobs-evaluation.md) each have two sets of preferences. The labeled pool contains 17 relevant appearances across the 12 cases. Raw résumé order surfaced four, reranking the same pool surfaced eight, and adding the keyword search surfaced 16. All 16 links matched the source strings. None of the 16 conflicted with a hard constraint or had unresolved evidence. All eight cases with supported jobs received at least one. Four had none. A top-three cap can omit a fourth qualified role.

## Observability and feedback

Each turn records its outcome, elapsed time, route, source IDs, tool outcomes and model attempts. [The reviewer view](../src/server/review/report.ts) projects the last 1,000 turns. Conversation totals are limited to that window. The private chat retains its own history. A missing receipt is unknown. No model call and an unpriced call have different meanings.

A ten-reply fixture moves from four human ratings, five inferred and one unknown to five human, four inferred and one unknown after a late vote. Inference costs remain in the ledger. Tests cover deletion, expired leases, worker restart, concurrent claims, separate simulated and measured queues, and insufficient quota. The simulated sentiment test measures workflow correctness. Sentiment accuracy on real conversations is unmeasured.

## Reproduction

Use the [local setup](../README.md) and an isolated test database. Read each runner’s totals. Some diagnostic commands print the outcome of each case even when the process exits successfully.

```sh
rtk bun test --force-exit
rtk bun run typecheck
rtk bun tests/eval/questions.ts
rtk bun tests/eval/holdout.ts
rtk bun tests/eval/final-check.ts
rtk bun tests/eval/chunks.ts
rtk proxy env JOBS_EVAL_REPORT=1 bun test tests/jobs-benchmark.test.ts
rtk bun tests/eval/jobs-blind.ts --details
rtk proxy node --test tests/profile/upload-runtime.ts
rtk bun tests/eval/capacity.ts --quota-probe
rtk bun tests/eval/capacity.ts --bursts
rtk env VERCEL=1 GEMINI_MODE=simulated rtk bun tests/eval/capacity.ts
rtk bun tests/eval/ceilings.ts
rtk bun tests/eval/recovery.ts
rtk bun tests/eval/capacity.ts --hour
```

A burst of 42 sequential uploads admitted 38 at the simulated 38 requests/minute cap. Raising only the test limit to 120 admitted all 42. Those are local simulated limits. The deployed project uses the separate [live configuration](gemini.md). The Node pooled client recovered immediately after HTTP 413. Bun 1.3.14 previously reset a pooled connection in this sequence. The application uses Node for serving requests.

## One-hour local capacity runs

The release exercise used 300 guest owners, 480 chat turns and 120 uploads of fictional documents. The in-process handlers, PostgreSQL and isolated document readers were real. The external services were simulated. The runner started before the final routing and hosted admission changes. The later compressed run exercised hosted admission separately.

| Measurement | Observed | Target |
| --- | ---: | ---: |
| Valid replies | 600/600 | At least 594 |
| Chat p95 | 14 ms | At most 8,000 ms |
| File p95 | 165 ms | At most 20,000 ms |
| Pending at final reply / end of voting / next poll | 7 / 2 / 0 | Empty within two polls |
| Longest overflow wait in 30 / 50 simultaneous requests | 56 / 24 ms | Under 1,000 ms |

The worker evaluated 593 replies during traffic at 9.9 per minute. The oldest pending assessment was 36 seconds old. After voting closed, two remaining assessments finished within one 15-second poll. All 600 were evaluated without unknowns. The fictional total was $0.324. Each synchronized burst admitted eight requests, rejecting 22 and 42 with retry guidance. Full pool exhaustion returned 503 in 503 ms without dispatch. A foreign owner received 404, and a legitimate request succeeded when the pool was released.

### Earlier runs

Two earlier overlapping runs used separate processes and disposable schemas. Each scheduled 600 turns, one every six seconds across 300 guest owners, comprising 360 founder questions, 120 searches, and 120 fictional PDF, DOC and DOCX uploads. Both used the in-process HTTP handlers, real parser and PostgreSQL, simulated external providers and the normal timer. The first started before the admission changes. The second included them. Both started before the final live follow-up routing changes. The repeated inputs do not exercise those follow-ups.

| Run | Valid | Chat p95 | File p95 | Assessments at final reply |
| --- | ---: | ---: | ---: | ---: |
| Initial | 600/600 | 12 ms | 156 ms | 593 evaluated, 7 pending |
| With final drain observation | 600/600 | 13 ms | 180 ms | 593 evaluated, 7 pending |

On the second run, the oldest pending assessment was 36 seconds old. Two of seven were eligible. The worker averaged 9.9 assessments per minute during traffic. After the last voting window closed, two remained. One 15-second polling interval later all 600 were evaluated, with zero pending, running or unknown. The fictional cost was $0.324.

In the second run, synchronized bursts of 30 and 50 admitted eight each. The other 22 and 42 received HTTP 429 and retry guidance within 44 ms and 23 ms respectively. Holding all eight database connections produced HTTP 503 in 502 ms without dispatch. Another owner received 404 and the legitimate owner recovered. Separate integration tests exercise row lock timeout and deadline fencing. A host must also enforce transport timeouts for stalled body uploads. These local timings exclude external provider latency and public network overhead.

A compressed run with `VERCEL=1` used the shared portal and parser admission logic locally. It scheduled 600 turns 50 ms apart, at a simulated 1,000 RPM. All were valid. Chat p95 was 12 ms and file p95 was 121 ms. In separate bursts of 30 and 50, eight were admitted each time. Overflow returned within 22 ms and 19 ms respectively. The saturated pool returned 503 in 502 ms with zero external calls. The accelerated drain bypasses normal voting delays and cannot measure real background throughput.

## Resource limits and fault recovery

On `8ebd6f1` the [ceiling probe](../tests/eval/ceilings.ts) reached eight SQL connections, two document readers, six model calls including one background assessment, and four portal searches. Overflow took 503 ms. A throttled client recovered after 1,052 ms. A stalled résumé search aborted at 5,009 ms and the keyword result survived. The [recovery run](../tests/eval/recovery.ts) rejected late chat and PDF work at 12,004 ms and 25,003 ms. The replacement worker finished five assessments in 30,127 ms. One interrupted attempt remained unknown. Six distinct requests produced six attempts with $0.000460 in known simulated charges.

### Earlier measurements

The [overlapping limits probe](../tests/eval/ceilings.ts) holds eight real SQL connections, four simulated MCP transports and six simulated model calls including one background assessment while starting two isolated PDF readers. The next model request, second simultaneous sentiment request, fifth portal search and third PDF reader were rejected. Both admitted readers extracted Python. The extra SQL checkout timed out. A separate handler run with all eight clients held returned 503 in 502 ms, with retry guidance and zero dispatches.

A simulated portal 429 with a one-second retry interval blocked a second client before dispatch. A request at 1,052 ms succeeded. With just the résumé search stalled, the application aborted it after 5,003 ms and preserved the keyword result and a partial-coverage warning. The model transport tests also exercise a simulated 429 and 503, including cooldown and prevention of duplicate spend.

The [real-time recovery probe](../tests/eval/recovery.ts) takes about a minute. Deliberately stalled coordinators returned HTTP 409 after 12,002 ms for chat and 25,002 ms for a PDF. Their late replies did not advance either conversation. These are application handler measurements with normal timer jitter.

Six unvoted replies aged through the 30-second voting window. A child worker exited after durably reserving its first model call and before returning a receipt. At restart, the oldest pending item was 30.22 seconds old. A fresh process waited for the 30-second lease to expire. By its second scheduled poll, it had classified all five remaining replies. The parent observed completion in 30.149 seconds including process startup and sampling, or 9.95 evaluations per minute including the lease wait. The unfinished call stayed unknown and was never replayed. Six distinct turns produced six attempts. The five known simulated charges totaled $0.000460. No amount is assumed for the lost receipt.

These probes use a dedicated test database, simulated services and real local file workers. They establish behavior for one process and a replacement worker. Separate PostgreSQL integration tests use two pools to check shared quotas, portal reservations and owner limits. These checks do not establish sustained cloud throughput.

## Questions for Alumnx

- Which entry point will automated checks use, and how will they preserve the guest session across turns?
- Will knowledge answers be judged against a fixed document revision or the latest published copy?
- The overview and participant guide give different announcement dates. Which source should govern event questions? The agent currently uses the designated knowledge document only.
- For changing job listings, will assessment compare against contemporaneous portal results or a saved response?

No organizer response is assumed. [Gemini activation](gemini.md) requires authorized credentials and confirmed quotas. Live provider saturation, physical mobile devices and the submission video were outside this release verification.
