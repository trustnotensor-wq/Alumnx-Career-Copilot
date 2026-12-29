# 14: Capacity and recovery

**What to build:** Verify the 200–300 daily-user design under controlled peak, burst and failure scenarios. Use simulated external providers, real application paths and a disposable test database.

**Blocked by:** 07, 11

**Status:** ready-for-agent

- [x] Schedule 480 chat and 120 fictional file turns across 300 owners over one hour. Target 594 valid replies, chat p95 at most 8 seconds and file p95 at most 20 seconds. Count incorrect, partial, rejected or timed-out responses as baseline failures.
- [x] Test synchronized bursts of 30 and 50. Limit active turns to one per thread, two per owner and eight overall. Reject overflow within one second with 429 and retry guidance. Ensure no duplicate dispatch or cross-owner access.
- [x] Verify ceilings of eight SQL connections, two parsers, six Gemini calls including one sentiment call and four MCP calls. Fail reservation after 500 ms with 503 before spending. Enforce overall 12-second chat and 25-second file deadlines.
- [x] Inject throttling, one stalled search, pool exhaustion and restart. Verify eligible sentiment resumes within two polls and report backlog age and drain rate with no votes. Measure costs and waits. Never stress shared live services.

## Comments

30 Dec 2026 · Accelerated local run using simulated providers and real PostgreSQL and file parsing. All 600 valid, chat p95 10 ms and file p95 115 ms. Bursts admitted eight and rejected 22/30 and 42/50 with retry guidance. Pool exhaustion returned 503 in 502 ms without dispatch. A separate held-row test also returned 503 before dispatch.

30 Dec 2026 · Both one-hour schedules recorded 600/600 valid responses. Second run p95 chat 13 ms, file 180 ms. Seven assessments pending at final reply, two when voting closed, zero one poll later. See docs/evaluation.md. Fault and ceiling checks span separate suites. All-provider simultaneous saturation and actual host behavior remain unverified.

30 Dec 2026 · Follow-up probes closed the remaining local checks. Simultaneous saturation hit all four ceilings using isolated real PDF workers and PostgreSQL with simulated provider transports. The throttled client recovered, a stalled résumé search aborted in 5,003 ms, and the keyword branch survived. Chat and file expiry returned 409 in 12,002 and 25,002 ms respectively. A replacement process classified five pending replies by the second poll while preserving one ambiguous dispatch as unknown without duplicate charges. See docs/evaluation.md for commands, timings, costs and limitations. No sustained live-provider load or hosted validation was attempted.

30 Dec 2026 · The additional one-hour local run returned 600/600 valid replies for 300 guest owners. Chat p95 was 14 ms and file p95 was 165 ms. The assessment backlog moved from seven at the last reply to two after voting closed and zero at the first poll. This run used simulated providers. It began before the final hosted reservation changes. The later compressed Vercel-mode run also returned 600/600. The [evaluation report](../../../docs/evaluation.md#one-hour-local-capacity-runs) separates these from ordinary single-user traffic on the public site.
