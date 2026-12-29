# Fresh knowledge evaluation

**First run scored 3/12.** The local development agent answered none of six direct questions and none of three follow-ups correctly. It abstained appropriately on all three unsupported requests. Eight supported requests received a missing-evidence response. The remaining request about studying alongside a full-time job was routed to job search. The development tool returned a disconnected-search message. No unsupported factual claims were observed, but the agent failed to retrieve information that exists.

## How to reproduce

Run `rtk bun tests/eval/holdout.ts` from the repository root with a dedicated `TEST_DATABASE_URL` whose database name ends in `_test`. Each run creates an isolated PostgreSQL schema, applies the application migrations, calls the real thread handler and removes the schema. No Gemini or live portal calls. The script prints JSON records and exits nonzero on any miss. It is deliberately separate from the ordinary regression suite.

The [12 cases](../tests/eval/holdout.ts) were written from the supplied [organization overview](../Copy%20of%20Alumnx-AI-Labs-Overview.md). The fixture digest was frozen before execution. The selected cases were new to this evaluation and were not sampled randomly. Each case starts a separate guest conversation. For follow-ups the primer must complete, and only the final answer counts. Supported answers require all listed phrases in the reply and in revision-tagged citations to the official document. Checks ignore case and repeated whitespace. A correct paraphrase could fail this strict test. Unsupported requests must explicitly abstain with no citations.

- Case digest (SHA-256) `6adf183e78482903dddae20b498336a0b8aa347ddc0ad68302ba0fff7e84cd57`
- A separate control in a freshly migrated schema correctly retrieved the founder from knowledge revision `50a1c1b8602f7b286cad32a2848a80ebf04a11be26252dbe6e8bc171a5383268`.
- A second execution reproduced the same JSON output byte for byte. Any changes after this first exposure must be reported as regression improvements. Reserve new unseen cases for future independent assessment.

## First-run evidence

The line references identify the expected evidence in the source overview. A missing response on an answerable question counts as a miss.

| Question or primer → follow-up | Expected phrases | Source line | Outcome |
|---|---|---:|---|
| Can Alumnx run a custom corporate AI workshop at our Hyderabad office? | onsite, Hyderabad, custom | 55 | Missing |
| Which consulting firm did Vijender work at before leading product teams? | Deloitte | 77 | Missing |
| What is the Saturday capstone project called in the AI FDE Accelerator? | AI Orchard Agent | 125 | Missing |
| Which week in the Accelerator deals with Graph RAG? | Week 5, Graph RAG | 137 | Missing |
| In the Alumnx success stories, which company hired Ramu Nukavarapu? | Ramu Nukavarapu, GlobalData | 434 | Missing |
| How many minutes a day does Alumnx recommend studying alongside a full-time job? | 60 to 90, minutes | 287 | Misrouted to job search |
| Who is Personalised AI Mentorship designed for? → How long do I get priority support with that? | 6 months, priority support | 186 | Missing |
| What time are the weekday Accelerator classes? → And what hours are set aside for debugging help? | 11 AM to 1 PM, 5 to 7 PM | 124 | Missing |
| What will we build in Week 2 of the AI FDE Accelerator? → And the project for the following week? | Week 3, Agentic App | 135 | Missing |
| What is the minimum attendance percentage for the Accelerator certificate? | Abstain | — | Correct abstention |
| Does Alumnx offer a discount for three colleagues enrolling together? | Abstain | — | Correct abstention |
| What was the valuation of Alumnx AI Labs after its seed round? | Abstain | — | Correct abstention |

## Subsequent regression run

The unchanged set returned 9/9 supported answers and 3/3 abstentions after routing, stemming and previous-week context changes. Use this set for regressions only.
