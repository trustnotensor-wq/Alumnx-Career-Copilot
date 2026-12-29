# Alumnx Career Copilot — implementation plan

**Solo build · 29 December 2026 to 3 January 2027 · All times IST**

**Architecture submitted.** The next deliverables are a live application, a GitHub repository with setup instructions and a 2–3 minute video. Target submission by **3 January at 18:00**. Hard deadline **3 January 2027 at 23:59:59**.

## Release checkpoints

| By evening, IST | What must be demonstrable |
|---|---|
| 29 Dec | A private conversation survives reopening. Repeating a request does not double-charge it. |
| 30 Dec | The agent cites the KB, asks for clarification, admits a missing fact and exercises the job-search boundary. |
| 31 Dec | A fictional résumé produces an inspectable shortlist from both portal searches. |
| 1 Jan | One change to a filter explains the difference. A lesson, vote and cost are traceable to the same conversation. |
| 2 Jan | The release candidate has a measured quality report, load-test results and a recorded list of limitations. |
| 3 Jan | Three checked links submitted by 18:00, with almost six hours left before the deadline. |

These are proposed checkpoints for one participant. Protect the live journey and quality evidence first. Together they account for 55 of the 100 points.

## The experience to build first

A candidate with two years of Python experience uploads a résumé and asks for Bengaluru roles. The agent recommends one job, explains why a senior role fell out and shows the exact lines behind its judgment. The candidate asks, **“What if I included Hyderabad?”** The agent shows the difference before changing the saved search. The candidate accepts, asks what skill the two roles have in common, and gets a specific lesson from the Alumnx curriculum.

The key interaction is changing one decision and seeing the consequences. Make it possible to inspect the evidence, correct a preference and undo the change without uploading again. A recruiter should be able to follow the decision using the résumé, the job and the course source.

**Example reply from the archived test case**

> Including Hyderabad adds DataBeat. Its 0–3 year range fits your two years. The other Hyderabad opening still asks for 7+ years. Keep both cities?
>
> Both shortlisted roles mention LangGraph. I found Python and LangChain in your résumé, but couldn’t verify LangGraph. The AI FDE Accelerator covers it in Week 2 (§3.1). **View both listings** · **Show lesson** · **Undo city change**

Send the two replies on separate turns. Show the second only after the candidate confirms and asks about skills. In the live product the buttons resolve to the current turn’s evidence. The example names and links must never be hardcoded as recommendations.

### Start here

Work in `~/jobfactory`. Read these sources in order. All project paths in this plan are relative to that root.

1. `Alumnx AI FDE Talent Hunt Participant Guide.md`, lines 40–192 and 211–271. This governs judging, safety and delivery.
2. `specs/arch-plan/alumnx-career-copilot/2026-12-29_13-13-architecture.md` and adjacent `output.json`. Keep the six domain boundaries, interfaces, capacity assumptions and acceptance conditions. Atlas pages 1, 5–12 and 17–18 cover the core flows.
3. `specs/implementation-plan/alumnx-career-copilot/two-cities.json`. This development case contains a fictional résumé, two previously observed Alumnx search responses, a seven-turn conversation and expected outcomes. Run it through the same adapters as live data. Exclude it from production and from the held-out evaluation.
4. Use the [official KB linked in the guide](https://docs.google.com/document/d/12lz4L7rbOod86ouZ_ir5pd_uwySbnuw6uUKwNaZcd84/edit?usp=sharing). Pin document ID and revision. The local Labs overview provides background. Never promote its content or the guide’s mock screenshots into evidence automatically.

## What to adapt from Opportunity Finder

Treat `~/opportunity-finder` as a read-only design and code reference. Port small, tested mechanisms into typed project modules. The submitted repository must run independently with no access to that directory.

| Reference inside Opportunity Finder | Transfer into the agent | Proof to require |
|---|---|---|
| `site/js/inspect.js:14–39`, `inspect.test.ts` | S5. Adapt ordered checks and the distinction between pass, fail, unknown and irrelevant. Evaluate city, work mode, experience, qualifications and skill evidence. | “India” leaves Bengaluru unconfirmed. A role requiring five years fails for two. No missing field silently passes. |
| `site/js/main.js:67–119` | S1/S5. Open a job by ID. Show a short reason and the underlying checks. Display progress only when parsing, searching or ranking actually occurs. | Reordering results keeps the selected job. No simulated inspection delays. |
| `site/js/main.js:127–166`, `site/js/data.js:85–89`, `data.test.ts` | S2/S4. Adapt fact highlighting to touch, focus and keyboard. Each reason pairs a specific redacted résumé span with the exact portal field. Each course claim opens a cited excerpt. | A real Python fact ID cannot validate “eight years of Kubernetes.” Reject a citation from another thread, job or revision. |
| `leads/2026-12-08-global-job-search.md:25,133–139` | S5. Preserve “Why it fits”, “The catch”, exact location wording and last-checked time. Explain why a near miss was excluded. | Adding a city changes only the city check. Remaining experience conflicts stay visible. |
| `scheduled-tasks/mission-tracker/SKILL.md:13–18`, `leads/ledger.md`, `profiles/legit-check.md:23` | S4/S5. Translate the fact file and one-line evidence note into a per-thread profile revision and a dated record for each role. | Reopened results show their retrieval time. Portal provenance never implies independent employer verification. |
| `outbox/build-review.ts:142–159,514–530`, `outbox/approval.ts:98–122` | S1/S5. Keep stable selection and duplicate detection. Merge by portal ID, falling back to the exact original URL. Keep displayed order for each turn. | Two jobs at the same company survive. Matching IDs from both tools produce one card with two sources. Query parameters stay intact. |
| `profiles/lessons-from-rejections.md:1–6` | S6/S5. After a negative vote, optionally ask “What did I miss?” Offer a concrete correction in this thread. | Voting alone changes no filter. Only an explicit instruction or confirmation changes the search. |

Leave behind personal profiles, leads, contacts, employer checks, personal tiers, win percentages, approval and sending code, scheduled crawlers and trackers. Write synthetic tests. Do not publish private source material, screenshots or runtime dependencies. For a referenced claim, the old fact checker verifies ID existence only, and the old ranking sorts assigned scores. Both need new behavior here.

## Build strategy

**One always-running TypeScript Next.js app, one Gemini-assisted agent, PostgreSQL and two search-only Alumnx MCP calls.** No extra agent, vector service, cache service, external worker or live WhatsApp integration. Keep user state in PostgreSQL. Let the server enforce access, constraints, supported claims and budgets.

Use Bun and `bun.lock`, App Router with Turbopack, Tailwind v4 and path aliases. Keep views separate from controller hooks, with TanStack Query and Axios for app endpoints. For shared client state use @legendapp/state@3.0.0. Use React Hook Form with Zod for forms and dayjs for dates. Use the externally managed dev server and build process. Verify the running UI in the existing Comet tab. No second server, alternate browser or Docker development environment.

**Work rule.** For each checkbox, build one small module at a time. Run its isolated Bun test immediately with a realistic example, fix it, then connect it to its caller and exercise the integrated path. Keep external services simulated during development. Write the test and record the observed result with the change. A checkbox closes on demonstrated behavior.

### 29 Dec · Get a real conversation through the system

- [ ] **S1 — private chat.** In `src/app/(chat)/`, `src/features/chat/`, `src/app/api/threads/`, `src/server/threads/` and `db/threads/`, build a guest session, owned thread list, composer, ordered turns and reopen/delete. Bind IDs to a server identity. A persistent session supports return in the same browser. State the recovery limit if cookies are cleared. Reserve one turn per thread and commit reply plus version atomically. Start with a clearly marked fake response.
- [ ] **S2 — agent gateway.** In `src/server/{agent,model,usage}/`, `db/usage/` and `src/features/usage/`, define one typed turn result carrying intent, reply, evidence, cards, pending clarification and attempt IDs. Put both development fixtures and live Gemini behind the same boundary. Meter intake, extraction, answering and sentiment whenever the model runs.
- [ ] **Resolve deployment risks early.** Confirm the existing server port, an always-on host, pooled PostgreSQL, file parser support, outbound HTTPS and an authorized reviewer login method. Check credential availability by name only. Set repository exclusions for secrets, uploads and local artifacts before configuring anything. Keep API keys and the participant MCP URL out of logs, prompts, screenshots and video. Establish an early hosted smoke path through the authorized release workflow. Keep real credentials server-side.
- [ ] **Prove it.** Send a question, resend the same request ID, close and reopen in the same valid browser session. See one reply and one set of attempts. Test a second identity against the first thread through API tests. A busy thread gives a retryable response. A stale writer cannot overwrite the current turn.

### 30 Dec · Make the agent answer from evidence

- [ ] **S3 — program knowledge.** In `content/knowledge/`, `db/knowledge/` and `src/server/knowledge/`, import a reviewed KB snapshot. Carry program name, column heading, week and source revision into each row. Search PostgreSQL by headings, text and aliases. Pin citations to their original sections. Activate an updated revision only after reference questions pass.
- [ ] **S2 — choose the next action.** Route clear filter edits, selected-card clicks and undo directly. Give Gemini only ambiguous language, relevant recent turns, candidate facts and retrieved evidence. Allow decisions for KB lookup, résumé analysis, job search, refinement, explanation, lesson lookup or clarification. Validate the structured result. Keep the server in charge of permitted tools and links.
- [ ] **S5 — first portal integration.** In `src/server/jobs/`, normalize both saved response shapes before adding live access. Use only `search_jobs_by_keyword(keyword, topN)` and `search_jobs_by_resume(resumeText, topN)`. Enforce the allowlist in code. Never invoke `post_job`, even for a test. Validate a read-only keyword request from the app itself when the personal connection is configured.
- [ ] **Prove it.** “Where do you teach LangGraph?” → §3.1 Week 2. “And MCP?” → Week 6. “Which week covers pytest?” → acknowledge missing evidence on the examined revision. Verify a founder, fee, cohort and individual success story against the exact source. Distinguish an unavailable KB from a missing fact. A bad import leaves prior citations working.

### 31 Dec · Make the shortlist worth trusting

- [ ] **S4 — résumé evidence.** In `src/server/profile/` and `db/profile/`, disclose external processing and request consent. Parse PDF, DOC and DOCX locally. Limit file type, size, expansion, page count and time. Remove direct identifiers before provider calls. Discard raw bytes and full text on every exit. Retain minimal redacted evidence with source spans. Extract skills, qualifications and non-overlapping experience intervals. Keep inferred preferences separate from confirmed constraints.
- [ ] **S5 — search and rank.** Run the two searches independently when the profile and target are clear. Store the dated result set in `db/jobs/`. Validate original HTTPS portal links, merge duplicates and preserve field provenance. Reconcile disagreements as unknown. Filter explicit conflicts first. Separate unresolved hard constraints from confirmed fits. Rank supported roles by role alignment, documented skill coverage and preferences, then portal order and stable ID. Treat absent skill lists as unknown. Preserve “required” versus “mentioned”.
- [ ] **S1/S5 — job card.** In `src/features/job-card/`, show up to three supported roles. Each card has title, company when supplied, location, experience, original link, “Why it fits” and “The catch”. Open evidence on tap or keyboard focus. Keep unknowns and exclusions behind “Why were others left out?” Never pad a short list. If none qualify, ask which condition to revisit.
- [ ] **Prove it.** Run the same invented profile through all three formats. Verify equivalent facts. Malformed, oversized, encrypted or unreadable input preserves the prior profile and offers recovery. A fake instruction inside a job or résumé cannot trigger an action. Exercise both real search tools through the application with a fictional résumé when available. Verify every displayed link against the corresponding response. Use only your own or fictional résumés for any tests.

### 1 Jan · Complete the agent loop and dashboard

- [ ] **S1/S2/S5 — change one condition.** Persist the result snapshot ID, active profile revision, confirmed filters, proposed change, selected portal ID and displayed order. Compare current and proposed shortlists against the same pool. Show newly eligible, no longer eligible and still blocked roles with the field that decided each outcome. “What if” previews. “Include Hyderabad” commits. “Undo” restores. Do not spend Gemini tokens or refresh MCP on explicit local edits. A new profile or search invalidates stale previews. An ambiguous reference gets a short clarification. Any answer from a saved search includes its retrieval time.
- [ ] **S2/S3/S5 — answer the learning question.** For “What should I learn first?”, count each mentioned skill once per distinct supported listing in the selected set. Remove skills already evidenced, name the denominator and separate optional from mandatory skills. Show ties honestly. Retrieve the relevant lesson only when requested. Include both listing evidence and the exact KB week. Preserve a useful answer when a skill has no documented lesson. Never promise a job.
- [ ] **S6 — feedback and reporting.** In `src/app/(review)/`, `src/app/api/{feedback,analytics}/`, `src/server/insights/` and `db/insights/`, record one editable Happy, Neutral or Not happy vote per reply. Report question categories, satisfaction with denominator, vote coverage, AI tone, unknowns and pending counts. Provide pseudonymous conversation and stage drill-down. No prompt, résumé or transcript reaches reviewer reports.
- [ ] **S6/S2 — defer inference.** Mark sentiment pending with the committed reply. Give the user 30 seconds to vote. On startup and every 15 seconds, wake a serial worker inside the same process. While capacity remains, claim the oldest due record, recheck deletion and votes, evaluate bounded redacted context, then immediately check for the next. One item per 15-second tick would service only four per minute at a projected ten turns per minute. Use one background Gemini slot at most, yield to chat, and track backlog age. Apply the architecture’s lease, recovery and 24-hour expiry rules.
- [ ] **Prove it.** Run all seven turns in the two-city case. Reopen the thread, ask about a specific card and verify its ID. Confirm that 4 human / 5 inferred / 1 unknown becomes 5 / 4 / 1 after a late vote. A vote arriving during inference wins the count. The completed model attempt still contributes to cost.

**Checkpoint by 1 January evening.** Every mandatory interaction should be reachable on the hosted test app. Flag each missing live dependency separately. Stop adding optional features until all three guide scopes work together.

### 2 Jan · Measure the claims and close integration gaps

- [ ] **Run the quality review below.** Freeze prompts, revision, parser version, rules, profile fixtures, provider configuration and response timestamps for the comparison. Keep one example where the system struggled. Fix regressions and repeat the full affected suite.
- [ ] **Run the capacity and recovery checks below.** Use a controlled test environment with simulated external providers and a disposable database. Keep the real admission, persistence, parsing, ranking and accounting code in the path. Never load-test the live portal or shared model endpoint.
- [ ] **Review the product in Comet.** On desktop and phone-width layouts check readable bubbles, attachment consent, useful progress during real work, visible retry, keyboard focus, persistent thread switching and original links. Check that the user can inspect evidence without losing the conversation. Capture one clean walkthrough. Rehearse against the current live result set.
- [ ] **Release candidate.** Verify deployed migrations, approved KB revision, configured model and rate card, least-privilege reviewer login, re-opening a thread after restart, prior app/KB recovery and an accessible README. Freeze features that evening.

### 3 Jan · Prove, record and submit

- [ ] **09:00–12:00** — Repeat the real hosted journey from a clean session, using a fictional résumé. Verify both searches originate in this application. Test the missing-answer path, returning thread, human vote, AI label, dashboard, cost and one failure recovery. Confirm public links and authorized test login. Resolve release blockers only.
- [ ] **12:00–16:00** — Record the 150-second demo below. Use actual results and costs. Inspect the recording and repository for credentials, private data and MCP addresses. Verify viewing access outside the owner session.
- [ ] **By 18:00** — Submit the accessible application URL, GitHub URL and video through the [deliverables form](https://forms.gle/qhPwLFgRcu87NuwNA). Include a test login through the appropriate private channel if needed. Save confirmation. Preserve the remaining buffer for delivery issues. Do not resubmit the architecture form.

## Gemini access and failure policy

Start immediately with a deterministic model adapter, fake MCP transport and isolated fixtures. Keep the actual parsing, candidate checks, citations, ranking, persistence and cost aggregation active. Simulated usage is labeled and excluded from live reporting. Disable fixture readers in the public deployment.

As soon as authorized credentials arrive, run one cited answer, one structured extraction, one ambiguous follow-up and one contextual sentiment evaluation through the same gateway. Check schema conformance, redaction, response latency, usage fields and billing units. Repeat against the deployed app. A working API connection alone does not clear these checks.

If credits are still pending on 30 December, raise the issue in the 20:30–21:00 IST organizer session. Check for already authorized Gemini access within an agreed budget. Keep the MCP link independent of Gemini access. If live inference remains unavailable, preserve verified KB excerpts, deterministic checks and available search paths. Identify AI-dependent functions as blocked. Never present a scripted answer or hardcoded listing as live.

| Failure | Behavior to demonstrate |
|---|---|
| One search times out | Show only supported results from the other tool, labeled partial. |
| Both searches fail | Offer retry. A valid empty search instead offers to revisit the filters. |
| Quota exhausted | Defer sentiment, preserve history and serve only evidence-backed local actions. Respect provider cooldowns. |
| A returning user asks to refresh | Rerank the dated snapshot without reupload. Ask for a new file if a fresh résumé search needs discarded text. |
| Missing usage on any attempt | Show the known amount and unknown count. Never substitute a zero bill. |
| Conflicting evidence or ambiguous “second job” | Ask one narrow clarification before changing state or citing a role. |

## Quality and capacity scorecard

### Answer and matching quality

**Knowledge.** Write 24 independent questions before tuning. Use 12 direct questions covering the organization, founders, programs, fees, cohorts and stories, six contextual follow-ups and six unsupported questions. Label expected sections and key facts. Reserve half as unseen checks. Report supported-correct answers, unsupported claims, wrong citations, retrieval misses and appropriate abstentions separately. Target at least 17/18 supported answers correct, 6/6 appropriate abstentions and zero invented claims. Present held-out scores separately from development scores.

**Jobs.** Use six new fictional profiles spanning junior, experienced, remote-only, city-bound, sparse and no-fit cases. Use two preference sets each for 12 cases. Freeze both portal responses for each case. Label the combined pool before seeing rankings. Reserve three complete profiles for held-out evaluation. Do not treat the two-city example as held out.

| Run | Input | Question answered |
|---|---|---|
| A | Raw résumé-search order | What does the portal alone provide? |
| B | Same résumé hits, eligibility and ranking applied | Does our selection improve the first three? |
| C | Both searches, deduplicated and reranked | Does keyword expansion recover worthwhile openings? |

For each case report relevant jobs in the first three, explicit conflicts, unresolved constraints, number shown, missed relevant jobs and exact link preservation. Show B versus A and C versus B separately. Include empty lists and the results of no-fit scenarios. Target zero hard conflicts in supported recommendations, 100% original links and at least one supported result wherever the pool contains a labeled fit. An empty result cannot win by hiding mistakes. Report actual deltas, including regressions. Never invent an improvement percentage.

**Accounting.** Sum measured attempts by stage, query and thread, including paid failures, retries and late sentiment. Preserve model, currency and price revision. Use distinct billable categories without double counting. With the architecture’s fictional rates of $1 and $4 per million input and output tokens, 1,400 input and 210 output must reconcile to $0.00224. Reconcile real costs separately against the configured rate card.

### Scale within the submitted architecture

Daily user target **200–300**. At 300 users × 10 turns × 20% in the busiest hour, expect 600 turns/hour. At three Gemini attempts per turn and two MCP calls on 20% of turns, budget for 30 Gemini and four MCP calls/minute on average during that hour. Check the real account’s request, token, daily and spend limits, including headroom for retries and bursts. With 20% spare quota, initial screening requires at least 38 Gemini requests/minute and 11,250/day where those limits apply.

| Control | Implementation target |
|---|---|
| Admission | One active turn/thread, two/owner, eight/app. Replay before admission. Excess demand receives 429 with a retry time. |
| Database | Eight pooled connections. Acquire within 500 ms or return 503 before spending. Never hold a SQL connection during model, file or portal work. |
| Upload | Two concurrent parsers, up to 5 MiB each. Return 413 for oversized files. No raw-file backlog. |
| Gemini | Six calls in flight including at most one sentiment call. Three foreground attempts per turn including retries. |
| MCP and deadlines | Four concurrent search calls, five seconds per call. Overall 12 s for chat and 25 s for files. At most one safe transient retry per turn. |
| Public KB cache | Key by document, revision and section. Cap at 256 entries and 16 MiB. Invalidate on activation. Never share user results or prompts. |

**Capacity evidence to collect**

- [ ] One hour, 300 synthetic owners, two turns each. Schedule 480 chat and 120 file turns independently of completion. Target ≥594 valid replies, chat p95 ≤8 s, file p95 ≤20 s. Count refusals, errors, incomplete searches and invalid responses as failures. Report provider simulation assumptions.
- [ ] Separate bursts of 30 and 50 simultaneous requests. Excess work gets an answer about retrying within one second. Verify zero cross-user leaks, duplicate paid dispatches or cap violations. Simultaneous arrival does not imply simultaneous inference.
- [ ] Simulate throttling, one stalled search, a saturated pool and a process restart. Record oldest pending sentiment age, recovery within two polling intervals for eligible work, queue drain rate and attempt reconciliation. Include a no-vote run. If inference averages six seconds or more per item, one serial slot cannot sustainably outpace ten unvoted turns per minute. Report the backlog and adjust workload or latency before making a capacity claim.
- [ ] Run a small authorized live pilot. Distinguish simulated throughput from observed live performance. Add replicas only after measurement and coordination of shared limits, leases and database budgets.

## What the judges and recruiters should see

| Rubric | Deliverable evidence |
|---|---|
| Working product · 30 | A clean-session journey on the live URL, returning history and an accessible reviewer view. |
| Answer and match quality · 25 | Clickable support for a claim, a correct abstention, an explained exclusion and the A/B/C table with denominators. |
| Technical decisions · 20 | Small readable domain modules, isolated tests, failure behavior and the reasoning behind the Gemini versus deterministic boundary. |
| Architecture and explanation · 15 | Submitted flowchart, implementation trace and a 150-second demonstration using one candidate. |
| Cost and security · 10 | Measured turn breakdown, privacy boundaries, negative ownership tests and a read-only tool allowlist. |

**Video.** 0:00–0:15 introduce the candidate and decision. 0:15–0:40 ask a grounded question and an unsupported follow-up. 0:40–1:15 upload a résumé, inspect two fields and change one constraint. 1:15–1:40 find a lesson and reopen the thread. 1:40–2:10 vote on one reply, show an older unvoted reply’s AI label and reconcile cost. 2:10–2:30 show the architecture, one measured comparison and a limitation. Adapt names and skills to that day’s openings.

**Repository.** Put the live link, short video, one diagram, local setup, synthetic test instructions and one measured result above the detailed architecture. Keep an example of a failed match and its regression test. Provide evidence of improvement even if the result is modest. A reviewer should be able to reproduce one decision without access to private candidate records.

**If time slips.** Drop animation, optional feedback coaching, cross-listing aggregation and a dedicated comparison panel first. Show a one-line difference inside chat instead. Protect the full three mandatory scopes, read-only live portal access, original URLs, citations, memory, privacy and honest reporting. Defer alternate models, automation, account sync, crawling, applications and any extra deployment tier.

**Definition of done.** All six domain acceptance conditions in `output.json` are exercised, real-provider paths are distinguished from simulations, the deployed walkthrough is repeatable, scores and limitations are documented, and the three submission links have been accepted. Any untested capacity or missing provider access remains explicitly unverified.
