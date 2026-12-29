# Final independent knowledge check

**First run after the retrieval changes scored 3/12.** None of the six direct questions or three contextual follow-ups returned the expected evidence. All three unsupported requests received an appropriate abstention.

Five answerable requests received a missing-evidence reply. Four prompted clarification, including all three follow-ups. A question about what a README should explain produced a question about which job to explain. No unsupported facts were asserted in the 12 scored replies. The poor coverage remains a release risk.

## Method

Run `rtk bun tests/eval/final-check.ts` with a dedicated `TEST_DATABASE_URL` ending in `_test`. The [fixture and runner](../tests/eval/final-check.ts) create a fresh schema, migrate the application, exercise the local thread handler with the development adapter and remove the schema. This opt-in diagnostic reports its score separately from the regular test suite. It makes no external model or live job searches.

The questions were selected from the [organization overview](../Copy%20of%20Alumnx-AI-Labs-Overview.md) without inspecting retrieval logic. The labels and questions were frozen before execution, with SHA-256 digest `030f8f2a8f9f11a314cb96996d1b65674fbc50f768ee700a6ccec41768d1c1c5`. No tuning followed this run for this report. The sample intentionally covers less familiar topics and cannot establish an overall production accuracy rate. The earlier holdout used different questions. Comparing their percentages does not measure improvement.

Each question starts with a new guest identity. Contextual questions follow a completed primer in the same thread. Only the final reply counts. Supported answers require the expected phrases in both reply and revision-tagged official citations, ignoring case and repeated whitespace. Unsupported cases require an explicit missing-evidence answer and no citations. Strict phrase matching could reject a valid paraphrase, but none of the misses returned an answer.

## Recorded first responses

| Prompt or primer → follow-up | Expected evidence | Overview line | Observed response |
|---|---|---:|---|
| Where can I read Alumnx's practical guides on AI careers? | alumnx.com/blog | 58 | Miss · I couldn’t find that in the Alumnx Knowledge Base. |
| Who gets a personal referral from Vijender after the Accelerator? | top 10 graduates, referral | 216 | Miss · I couldn’t find that in the Alumnx Knowledge Base. |
| What should a portfolio README explain according to Alumnx? | problem, design, trade-offs | 269 | Miss · Which role would you like me to explain? |
| What do the cameras check on the capacitor conveyor belt in the Alumnx project? | label, count | 384 | Miss · I couldn’t find that in the Alumnx Knowledge Base. |
| Can my GitHub repository for the FDE Talent Hunt stay private? | collaborator, private | 478 | Miss · I couldn’t find that in the Alumnx Knowledge Base. |
| Does the Alumnx pet clinic WhatsApp agent accept photos and book appointments? | photos, book an appointment | 351 | Miss · I couldn’t find that in the Alumnx Knowledge Base. |
| Tell me about Alumnx's algorithmic trading project. → What programming language is it written in? | Python | 377 | Miss · Are you asking about an Alumnx program or looking for jobs? |
| What does Alumnx recommend for students and freshers getting into AI? → What about early-career engineers with two years of experience? | deployed projects, associate FDE | 328 | Miss · Are you asking about an Alumnx program or looking for jobs? |
| How is my FDE Talent Hunt submission reviewed? → How will I receive that feedback? | feedback, email | 470 | Miss · Are you asking about an Alumnx program or looking for jobs? |
| How much is the monthly stipend for an Alumnx FDE intern? | Abstain | — | Pass · I couldn’t find that in the Alumnx Knowledge Base. |
| What battery capacity in mAh does the Alumnx farm drone use? | Abstain | — | Pass · I couldn’t find that in the Alumnx Knowledge Base. |
| Which laptop model is mandatory for the AI FDE Accelerator? | Abstain | — | Pass · I couldn’t find that in the Alumnx Knowledge Base. |

## Subsequent regression run

The unchanged set returned 6/6 direct, 3/3 contextual and 3/3 unsupported after further work. Explicit Alumnx questions take priority over ambiguous explanations. Descriptive queries can use a stemmed search over headings and rows. A follow-up can reuse the prior project or review topic. Numeric experience ranges must match the evidence. These changes used the failures above. The original 3/12 is the only blind score on this sample. Use this set for regressions only.
