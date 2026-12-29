# 0001 · Keep source structure and verify quoted evidence

Accepted 30 December 2026

The guide names a single official Google document. Its tables mix plan names, dates, prices and multiple weeks. A quoted rupee amount detached from its plan can be accurate and still answer the wrong question.

We import a reviewed revision, keep headings with paragraphs, repeat headers with each table row and attach alumni names to their testimonials. Each citation identifies the revision and source line. A failed import leaves the previous revision active. The shared cache stores public sections only. User questions and preferences stay out of that cache.

## Routing and retrieval

The server handles clear requests and uses recent turns to interpret follow-ups. A question about studying alongside a job belongs to the program guide. An explicit request to find jobs goes to the portal. For ambiguous requests, intake receives the redacted question (up to 1,000 characters), up to three redacted recent messages (240 characters each) and whether a shortlist exists. The server accepts only a known intent. Invalid intake output prompts clarification.

Each program answer uses one reviewed revision. The [local lookup](../../src/server/knowledge/retrieve.ts) handles timetable questions and can resolve up to three independent questions together. It keeps joined skills and plan comparisons intact. The strict PostgreSQL query requires all retained terms in the heading and body combined, restricts the relevant section and week where applicable, then ranks by body text proximity and source ID. It examines up to 12 rows. A calendar day cannot establish a curriculum week. Unspecified fee plans and conflicting prices call for clarification.

On a miss, local rules can resolve context or search an appropriate topic using English stemming. A missing fact, a request for clarification and an unavailable source have distinct replies. A skill-gap lesson lookup checks the teaching columns in §3.1 separately. It can cite LangGraph in Week 2 while leaving pytest unverified.

## What the model may select

The live answering stage has two separate uses. A fully masked question stays on the local path. Both model paths limit the serialized selection context to 16 KiB and accept only supplied IDs. The server constructs the answer and citations.

- **Recover evidence after a miss.** For an eligible question of at most 1,000 characters, PostgreSQL [ranks up to 16 candidates](../../src/server/knowledge/candidates.ts). Rarer terms weigh more. Current terms outweigh previous ones, and body hits outweigh heading hits. An apparent follow-up can use the previous question. The server drops lower-ranked rows to fit the budget. It checks recognized qualifiers such as processing fees, years and credentials before selection and again on the selected rows. An unresolved project-specific lookup or a recognized lesson follow-up cannot broaden this way. Only one to four distinct IDs from the rows sent are accepted. An invalid selection or provider failure leaves the fact missing.
- **Shorten an existing answer.** [Span selection](../../src/server/knowledge/select-evidence.ts) keeps table rows with headers and preserves paragraphs containing recognized conditions or disclaimers. Every cited source must retain at least one span. Invalid, incomplete or unavailable selections leave the full local evidence intact. The server skips selection when nothing can be shortened or the context exceeds the budget. For supported weekday availability questions it compares the supplied IST cutoff with cited time ranges locally.

These checks protect source wording. They cannot guarantee that every paraphrase or unfamiliar qualifier was understood.

## Job evidence

With a profile and a clear target, keyword and redacted résumé searches run independently under a shared deadline of at most five seconds. Each contributes up to five listings. One failure yields partial coverage. Two failures mean search is unavailable. The server reconciles requisitions by portal ID or exact URL and preserves dated source fields and original portal links.

[Ranking](../../src/server/jobs/rank.ts) checks requested city, work mode and salary floor, then experience, qualifications, required skills and role relevance. A conflict excludes the listing. Unresolved hard constraints require confirmation. A tag alone does not establish a requirement. When a candidate requests a particular technology, the résumé still needs to support it. For example, a SQL tag cannot establish Python experience for a “Python Developer” search. Among supported fits, role alignment comes first, followed by the fraction of listed skills verified, explicit preferences, portal order and stable ID. At most three are recommended. A keyword-only search without a profile returns listings without claiming résumé fit.

## Alternatives and evidence

[The chunking experiment](../chunking.md) held the corpus and lexical ranking constant. Structure preserved all evidence in 13 of 16 top-three results, compared with 5 for fixed windows. The structured arm used more context. With both arms capped at 75 words it still covered 11 cases.

A semantic index could help with unfamiliar paraphrases. A separate vector store would add a second index lifecycle and another failure mode. We have no evidence that this would beat a PostgreSQL baseline on this small document. Reconsider semantic retrieval if fresh labeled examples show lexical misses outweigh the latency and cost of another stage.

[The first independent run](../holdout.md) shows the cost of strict matching. The initial agent abstained on answerable questions and confused studying alongside a job with looking for one. Cases exposed during tuning now serve as regression tests.
