# Does keeping a row intact improve retrieval?

In this 16-query diagnostic, the top three structure-aware sections contained all labeled evidence for **13 queries**. The same text split into fixed windows covered **five**. Structured results also returned more words. Applying a common 75-word ceiling reduced the structured count to **11**.

## Reproduce

Run `rtk bun tests/eval/chunks.ts` with a dedicated `TEST_DATABASE_URL` whose database name ends in `_test`. The [evaluation](../tests/eval/chunks.ts) creates a temporary PostgreSQL schema, loads the reviewed snapshot through the production importer, reports each ranked result and removes the schema. No external model or live network service is used.

The [Alumnx knowledge snapshot](../content/knowledge/alumnx.md) has revision `50a1c1b8602f7b286cad32a2848a80ebf04a11be26252dbe6e8bc171a5383268`. The importer preserves paragraphs, places table headers alongside their rows and joins alumni names with their testimonials. All three arms receive exactly the same 4,820 whitespace-delimited words from these normalized bodies, in document order. This also gives the fixed baseline the repeated headers. The experiment isolates boundaries and excludes heading, program and week metadata boosts.

- **Fixed** uses non-overlapping 25-word windows. Width is the rounded mean length of the 191 imported sections.
- **Shifted** uses the same width after a 13-word first window to test sensitivity to where cuts fall.
- **Structured** retains the 191 original section boundaries.

All arms use the same PostgreSQL `simple` dictionary, OR-connected query terms, descending `ts_rank_cd` and source order for ties. No query rewriting, model calls or hand-authored routing are involved in ranking. Exact evidence spans are anchored to their original section and token positions. For example, a price alone cannot satisfy the Standard plan probe. Every requested span must appear in the union of retrieved words, even if split across chunks. Identical words elsewhere cannot substitute.

## Observations

| Arm | Chunks | All evidence in top 1 | All evidence in top 3 | Mean words retrieved in top 3 | Top 3 capped at 75 words |
|---|---:|---:|---:|---:|---:|
| fixed | 193 | 3/16 | 5/16 | 73.4 | 5/16 |
| shifted | 194 | 1/16 | 4/16 | 71.9 | 4/16 |
| structured | 191 | 8/16 | 13/16 | 125.6 | 11/16 |

The last column is a secondary check added after seeing the context-length difference. It truncates the top three in rank order to three fixed windows’ worth of words. Rankings and labels were unchanged, and every original result reproduced. Word counts are an approximation of context size, not provider token counts or billing.

In the table below, **1** indicates that the first result sufficed. **3** means the top three together sufficed. **Miss** means at least one labeled span was absent.

| Query terms | Fixed | Shifted | Structured | Structured within 75 words |
|---|---:|---:|---:|---:|
| Alumnx founder | 3 | Miss | 3 | Hit |
| custom corporate training | Miss | Miss | 3 | Miss |
| WhatsApp phone | 1 | 1 | 1 | Hit |
| Vijender enterprise consulting | Miss | Miss | 1 | Hit |
| standard accelerator fee | 1 | Miss | 1 | Hit |
| Saturday demo day | Miss | Miss | 1 | Hit |
| LangGraph week | Miss | Miss | 1 | Hit |
| RAG chunking week | Miss | Miss | 1 | Hit |
| MCP toolbox week | Miss | Miss | 1 | Hit |
| priority support channels | Miss | Miss | Miss | Miss |
| portfolio projects | 1 | Miss | 1 | Hit |
| Ramu success story | Miss | Miss | 3 | Hit |
| standard placement support prices | Miss | Miss | Miss | Miss |
| assessment debugging hours | Miss | 3 | 3 | Hit |
| referral guarantee | 3 | 3 | 3 | Miss |
| researchers PDFs retrieval quality | Miss | 3 | Miss | Miss |

## Limits and decision

Structure-aware ranking missed the mentorship support channels, the two-plan price comparison and the research PDF project’s evaluation method. The plan comparison needs two distinct price rows. A result containing only one plan is insufficient. Keeping rows intact cannot resolve every ambiguity or guarantee that a second relevant row ranks highly.

Retain the imported boundaries for this small document and test compound requests separately. The 16 probes are hand-labeled, include 12 single-section and four multi-section cases and do not represent a distribution of real user questions. This diagnostic compares a specific fixed width and offset against structural units. It does not measure answer correctness, generalization to unseen phrasing, the full production retriever or the effect of overlap.
