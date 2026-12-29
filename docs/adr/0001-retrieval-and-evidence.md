# 0001 · Keep source structure and verify quoted evidence

Accepted 30 December 2026

The guide names a single official Google document. Its tables mix plan names, dates, prices and multiple weeks. A quoted rupee amount detached from its plan can be accurate and still answer the wrong question.

We import a reviewed revision, keep headings with paragraphs, repeat headers with each table row and attach alumni names to their testimonials. Each citation identifies the revision and source line. A failed import leaves the previous revision active. The shared cache stores public sections only. User questions and preferences stay out of that cache.

PostgreSQL does the lexical lookup. Program, plan and week constraints narrow the search. A second search uses English stemming and topic-specific terms when strict lookup fails. Questions about fees, refunds and other sensitive qualifiers have stricter rules. Explicit dates must never be inferred from matching day numbers in curriculum text. Conflicting evidence requires clarification.

A live model can select source spans via IDs. It cannot supply its own answer text or URLs. We keep full table rows, require coverage of every retrieved source and fall back to the original local evidence if model output fails validation. This preserves factual wording. It does not guarantee the selected row answers the user's intent.

## Alternatives and evidence

[The chunking experiment](../chunking.md) held the corpus and lexical ranking constant. Structure preserved all evidence in 13 of 16 top-three results, compared with 5 for fixed windows. The structured arm used more context. With both arms capped at 75 words it still covered 11 cases.

A semantic index could help with unfamiliar paraphrases. A separate vector store would add a second index lifecycle and another failure mode. We have no evidence that this would beat a PostgreSQL baseline on this small document. Reconsider semantic retrieval if fresh labeled examples show lexical misses outweigh the latency and cost of another stage.

[The first independent run](../holdout.md) shows the cost of strict matching. The initial agent abstained on answerable questions and confused studying alongside a job with looking for one. Cases exposed during tuning now serve as regression tests.
