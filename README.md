# Alumnx Career Copilot

**[Open the live chat](https://alumnx-career-copilot.vercel.app/)** · [Download a fictional résumé](https://raw.githubusercontent.com/trustnotensor-wq/Alumnx-Career-Copilot/main/tests/fixtures/resume/candidate.pdf) · [Reviewer sign-in](https://alumnx-career-copilot.vercel.app/dashboard)

**[Download the 2½-minute demo](https://raw.githubusercontent.com/trustnotensor-wq/Alumnx-Career-Copilot/main/demo/Alumnx-Career-Copilot.mp4)** · [Chapters and source files](demo/README.md) · [Voiceover script](demo/voiceover.md) · [English captions](demo/english.srt)

A candidate can ask about Alumnx programs, attach a résumé and compare jobs in one WhatsApp-style conversation. Each recommendation connects a job requirement to résumé evidence, flags uncertainty and keeps the original portal link. If a candidate asks what to learn, the answer links back to the selected jobs and the reviewed curriculum.

## Try one conversation

No sign-in is needed for chat. Use the fictional PDF above. Returning with the same browser cookie restores the conversation.

| In chat | What to check |
| --- | --- |
| Ask “Where do you teach LangGraph?” then “And MCP?” and “And pytest?” | Open the curriculum evidence for Week 2 and Week 6. The reviewed document does not establish a pytest lesson. |
| Open the paperclip, review the consent notice and attach the PDF | Check the skill excerpts, B.Tech and 36 months of employment. The parser merges overlapping periods. PDF, DOC and DOCX are supported up to 4 MiB on the public site and 5 MiB locally. |
| Ask “Find Python jobs in Bengaluru” | Inspect the search date, both search methods and any unresolved filters. A valid search may produce zero supported fits. |
| Ask “What if I include Hyderabad?” then “Show me what changed and why.” | Compare the same dated pool. The new city is still a proposal. |
| Say “Apply that change.” If jobs qualify, ask “What skills am I missing for these jobs?”, “Which skill should I learn first and why?”, “Does Alumnx teach these skills?” and “Where exactly in the curriculum?” | Check how many distinct jobs mention each skill, any ties, the job fields and cited lesson rows. A skill omitted from the résumé remains unverified. |
| Say “Undo that change.” Rate one reply and reload. | The original filter and order return. Open the usage breakdown to see which actions needed a model. An authorized reviewer can compare Human Provided and AI Evaluated feedback separately. |

On 30 December 2026 IST the hosted walkthrough produced nine distinct listings. No Bengaluru listing cleared every check. The Hyderabad preview admitted Heizen and DataBeat. Undo restored the original empty result. Portal listings change. The [archived two-city regression](tests/threads.test.ts) uses a different, two-year profile to reproduce Qualcomm, DataBeat and the seven-year exclusion without depending on live openings.

## How it works

```mermaid
flowchart TD
    Chat[Candidate chat] --> API[Next.js request handler]
    API --> State[(PostgreSQL conversations and reservations)]
    API --> Route[Choose an action]
    Route --> KB[Reviewed Alumnx sections]
    Route --> File[Isolated PDF and Word reader]
    File --> Facts[Verified profile facts]
    Route --> Keyword[Keyword search]
    Facts --> Resume[Redacted résumé search]
    Keyword --> Rank[Deduplicate and check eligibility]
    Resume --> Rank
    Rank --> Pool[Dated pool and up to three fits]
    Pool --> Compare[Preview, apply, undo and skill gaps]
    KB --> Compare
    Route -.-> Model[Metered Gemini decisions]
    State --> Review[Private reviewer dashboard]
```

- **Answers.** PostgreSQL preserves table headers and source lines. When needed, Gemini 3.5 Flash-Lite selects from retrieved IDs. The server validates the selection and renders source text. [Retrieval decisions](docs/adr/0001-retrieval-and-evidence.md)
- **Matching.** The server checks constraints before ranking. It holds uncertain cases for confirmation and keeps partial results when one tool fails. Preview, confirmation, undo and gap analysis reuse a saved pool. [Job comparison](docs/jobs-evaluation.md)
- **Privacy and cost.** A short database transaction reserves work before dispatch. The app discards uploaded bytes after processing and retains evidence excerpts. The dashboard shows pseudonymous outcomes, ratings and token costs. The live gateway reserves against a $2 rolling 24-hour limit across instances. [Access and limits](docs/security.md) · [Model receipts](docs/gemini.md)
- **Delivery.** Vercel runs the Next.js server in Singapore alongside Neon PostgreSQL. The demo is a browser chat. The optional messaging bridge is disabled. [Deployment and recovery](docs/deployment.md)

## Results and limits

| Check | Observation |
| --- | --- |
| [Public knowledge replay](docs/evaluation.md#hosted-evidence) | 104/104 after tuning, including 25 explicit abstentions. The last independent set initially scored 9/12. |
| [Frozen job benchmark](docs/jobs-evaluation.md) | 6 of 48 raw results were relevant. With both searches and ranking, 31 of 31 shown were relevant and kept the original links. One additional eligible job fell outside the three-card limit. |
| [Hosted conversation](docs/evaluation.md#hosted-conversation) | 13 turns, one foreground model call and 12 background assessments. The chat receipts and reviewer total agreed at an estimated $0.0005375. |
| [Local capacity](docs/evaluation.md#one-hour-local-capacity-runs) | 600 valid replies across 300 guest sessions in one hour with real PostgreSQL and document readers and simulated external services. |

These are controlled examples. They do not establish unseen accuracy, live portal recall or sustained hosted throughput.

## Local setup

Development runs with deterministic Gemini doubles. Knowledge retrieval, document parsing, ranking and persistence still run. Broader semantic selection is available only in live mode. The jobs portal is independent of the model setting. A configured Jobs endpoint enables real searches even with a simulated model.

Run commands from the repository root. The development environment uses Bun 1.3.14 for packages and tests, Node.js 26.5.0 for Next.js and the isolated document reader, and PostgreSQL 16. Keep `node` on PATH. Commands here use the `rtk` command wrapper. Reviewers without RTK can omit that prefix.

1. Install dependencies from the lockfile.

   ```sh
   rtk bun install --frozen-lockfile
   ```

2. Create two empty databases on a running local PostgreSQL instance. For example, if your local role can create databases, run the following once.

   ```sh
   rtk createdb -h localhost alumnx
   rtk createdb -h localhost alumnx_test
   ```

3. Create an ignored `.env` file in the repository root. Adapt these example URLs to your PostgreSQL authentication settings. The application role needs permission to create tables and triggers. The test role needs permission to create and drop its own temporary schemas in a dedicated database ending in `_test`.

   ```dotenv
   DATABASE_URL=postgresql://localhost:5432/alumnx
   TEST_DATABASE_URL=postgresql://localhost:5432/alumnx_test
   GEMINI_MODE=simulated
   ```

   For dashboard access, add `REVIEWER_KEY` with a private, randomly generated value of at least 32 characters. Keep it server-side. Share the reviewer key privately with authorized reviewers only.

   For live job searches, add `ALUMNX_MCP_URL` with your personal HTTPS endpoint. Without it the agent reports search unavailability. The offline test suite uses fixtures to exercise matching.

4. Apply the schema and import the [reviewed knowledge snapshot](content/knowledge/alumnx.md). The migration checks its digest before activating it.

   ```sh
   rtk bun run db:migrate
   ```

5. Reuse the existing Next.js server if one is running. On a fresh checkout, the human operator starts one local instance with `rtk bun run dev`. Open [the chat](http://localhost:3000/) on the port shown by Next.js. Keep the process running for background sentiment assessments.

The [Gemini integration guide](docs/gemini.md) explains live activation, pricing and quotas. Production rejects simulated mode. Restart the local process after configuration changes. Credentials, private endpoints and real résumés must stay out of the repository, screenshots and recordings.

## Reviewer dashboard

Open [the local dashboard](http://localhost:3000/dashboard) or the hosted reviewer link. Use the separate private reviewer credential. The dashboard summarizes the latest 1,000 retained turns. Expand a conversation to inspect categories, evidence references, tool outcomes, usage and stage costs. An unrated reply becomes eligible for assessment after 30 seconds. A later human rating overrides the estimate and preserves costs already incurred. On Vercel, later traffic can resume interrupted background work.

## Verification and evaluation

Use the dedicated test database. The following checks run without Gemini or portal credentials.

```sh
rtk bun run typecheck
rtk bun test
rtk bun test tests/kb-benchmark.test.ts tests/jobs-benchmark.test.ts
rtk bun test tests/gemini.test.ts tests/sentiment.test.ts
rtk bun test tests/threads.test.ts -t "two-city|five-turn preference demo"
rtk bun tests/eval/jobs-blind.ts
```

The five-turn test replays a fixed job pool. It remains reproducible when live listings change. The Gemini contract tests inject an offline transport. The [live replay](docs/evaluation.md#live-knowledge-replay) and [hosted candidate journey](docs/deployment.md#release-path) are separately opt-in and incur real usage.

For independent checks, see the [evaluation report](docs/evaluation.md), [retrieval comparison](docs/chunking.md), [first knowledge run](docs/holdout.md), [follow-up evaluation](docs/final-check.md) and [job ranking comparison](docs/jobs-evaluation.md). These reports distinguish recorded first attempts from regression runs after tuning.

```sh
rtk bun tests/eval/holdout.ts
rtk bun tests/eval/final-check.ts
rtk bun tests/eval/chunks.ts
rtk bun tests/eval/capacity.ts --bursts
```

For the separate one-hour exercise use `rtk bun tests/eval/capacity.ts --hour` with a disposable test database. The capacity runner simulates external services. A compressed run cannot establish live provider capacity.

## Partner API and reviews

[Messaging integration](docs/whatsapp-api.md) · [OpenAPI](docs/openapi.yaml) · [Accessibility](docs/accessibility.md) · [Security](docs/security.md)

The optional integration uses a separate server-only `COPILOT_API_KEY`. Without it, partner requests are denied. The chat and reviewer dashboard do not need this key.

## Design notes

- [Retrieval and evidence](docs/adr/0001-retrieval-and-evidence.md) explains chunk boundaries, revision-pinned citations and abstention.
- [Agent and review decisions](docs/adr/0002-agent-and-review.md) covers the reasoning behind routing, job matching and reviewer access.
- [Architecture atlas](specs/arch-plan/alumnx-career-copilot/Alumnx-Architecture-Atlas.pdf) and [domain vocabulary](CONTEXT.md) give the system and product context.
