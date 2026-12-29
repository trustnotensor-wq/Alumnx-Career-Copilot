# Alumnx Career Copilot

A candidate can ask about Alumnx programs, attach a résumé, compare job openings and find a relevant lesson in one persistent, WhatsApp-style web chat. A separate reviewer dashboard shows feedback, inferred sentiment and model usage.

**Start locally without a Gemini key.** The development model uses deterministic responses. Knowledge retrieval, file parsing, ranking and PostgreSQL persistence still run. The jobs portal is independent of the model setting. Configuring an Alumnx Jobs MCP endpoint enables real searches even in demo mode.

## Local setup

Run commands from the repository root. The development environment uses Bun 1.3.14 for packages and tests, Node.js 26.5.0 for Next.js and the isolated document reader, and PostgreSQL 16. Keep `node` on PATH. Commands here use the repository's `rtk` wrapper. Reviewers without RTK can omit that prefix.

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

The [Gemini integration guide](docs/gemini.md) explains live activation, pricing and quotas. Production rejects simulated mode. Use a single long-running Node process and a clean restart after configuration changes. Credentials, private endpoints and real résumés must stay out of the repository, screenshots and recordings.

## Reviewer walkthrough

| Try this | What to inspect |
| --- | --- |
| Ask “Where do you teach LangGraph?” then “And MCP?” | Open the cited curriculum rows for Week 2 and Week 6. Ask “Which week teaches pytest?” to check how missing evidence is handled. |
| Refresh the page in the same browser | The guest session restores the conversation. Clearing cookies removes access. |
| Select the paperclip, consent and upload [the fictional candidate PDF](tests/fixtures/resume/candidate.pdf) | Inspect supporting evidence and 36 months of experience after overlapping dates are merged. PDF, DOC and DOCX are supported up to 5 MiB. A rejected document leaves the previous profile intact. |
| With MCP configured, ask “Find Python jobs in Pune” | Inspect original portal links, qualification evidence and uncertainties. After an upload, matching can send redacted profile facts to Alumnx Jobs. Actual listings vary. |
| With a saved shortlist, ask “What if I include Hyderabad?” then “Apply that change” and “Undo that change” | Compare the same dated listings under different constraints. Only confirmation changes the saved preference. |
| Rate a reply and leave a second reply unrated | Sign in at [the dashboard](http://localhost:3000/dashboard) and reload after the 30-second voting window and next 15-second poll. A later human rating overrides inferred sentiment. Model costs already incurred remain visible. |

The dashboard summarizes the latest 1,000 turns. Reviewers see pseudonymous conversation details, evidence references, tool outcomes and usage. Simulated costs use fictional rates. Expand a conversation to inspect individual turns. An empty dashboard needs an interaction in the same application's database.

## Verification and evaluation

Use the dedicated test database. The following checks run without Gemini or portal credentials.

```sh
rtk bun run typecheck
rtk bun test
rtk bun test tests/kb-benchmark.test.ts tests/jobs-benchmark.test.ts
rtk bun test tests/gemini.test.ts tests/sentiment.test.ts
rtk bun test tests/threads.test.ts -t "five-turn preference demo"
```

The five-turn test replays a fixed job pool. It remains reproducible when live listings change. The Gemini contract tests inject an offline transport. The [live replay](docs/evaluation.md#live-knowledge-replay) is separately opt-in and incurs real usage.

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
