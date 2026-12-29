# Job selection evaluation

**Simulated, offline, first run.** The test uses six fictional candidates and two preference sets per candidate. It replays synthetic portal responses through the application’s normalization, profile extraction and ranking code. No Gemini calls, real listings or network requests. Synthetic URLs are test strings. They do not establish live job availability.

Run from the repository root with Bun. The optional environment variable prints one JSON object per case, including missed IDs.

```sh
rtk proxy env JOBS_EVAL_REPORT=1 bun test tests/jobs-benchmark.test.ts
```

## Method

[The fixture](../tests/fixtures/jobs-eval.json) freezes both responses, exact URLs and independent case labels before evaluating the ranking. The [test](../tests/jobs-benchmark.test.ts) pins the file digest. The last three profiles were reserved from tuning. Both splits are now regression cases. Use new profiles and independently reviewed labels for another blind assessment.

Each case uses up to five rows per tool and the same two saved responses across both preference sets. City and mode constraints stay local. A job is relevant when the title fits, résumé evidence supports the listed skills and experience, and the hard filters match. A contradiction takes precedence over uncertainty. Missing evidence on an otherwise viable job is unknown. Repeated IDs across tools count once.

- **A** takes the first three résumé results in original order.
- **B** takes up to three supported fits after reranking the same résumé results.
- **C** calls the actual shortlist with both simulated tools, deduplicates and ranks up to three supported fits.

All misses are relative to the labeled union, even when one source lacks a job. Counts aggregate appearances across cases. Each profile contributes two cases. These are controlled test scenarios, not estimates of the portal’s production quality.

## Results

| Split | Run | Relevant | Conflict | Unknown | Shown | Missed | Exact URLs | Empty lists |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| development | A | 2 | 7 | 7 | 16 | 8 | 16/16 | 0 |
| development | B | 6 | 0 | 0 | 6 | 4 | 6/6 | 2 |
| development | C | 9 | 0 | 0 | 9 | 1 | 9/9 | 2 |
| heldOut | A | 2 | 11 | 5 | 18 | 5 | 18/18 | 0 |
| heldOut | B | 2 | 0 | 0 | 2 | 5 | 2/2 | 4 |
| heldOut | C | 7 | 0 | 0 | 7 | 0 | 7/7 | 2 |
| combined | A | 4 | 18 | 12 | 34 | 13 | 34/34 | 0 |
| combined | B | 8 | 0 | 0 | 8 | 9 | 8/8 | 6 |
| combined | C | 16 | 0 | 0 | 16 | 1 | 16/16 | 4 |

**B versus A** gained four hits and removed 18 conflicts and 12 unresolved appearances. Held-out hits stayed at two. B showed no jobs in two held-out cases with relevant options available only from keyword search.

**C versus B** gained eight hits and recovered those two cases. C returned at least one supported job in all eight cases with a relevant option. In the other four cases, missing experience or hard conflicts prevented a recommendation. C recovered experienced-0 but displaced experienced-5 in Kochi. Both were relevant, and only three of four eligible jobs could be shown. No case lost hits. One case changed which relevant job was missed.

## Individual cases

Each cell lists **hits / conflicts / unknowns / shown / missed / exact URLs**. A zero shown count denotes an empty list. Deltas compare hit counts.

| Profile | Query | A | B | C | B − A | C − B |
|---|---|---|---|---|---:|---:|
| junior | Find Java Developer jobs in Pune | 1 / 1 / 1 / 3 / 1 / 3 | 1 / 0 / 0 / 1 / 1 / 1 | 2 / 0 / 0 / 2 / 0 / 2 | +0 | +1 |
| junior | Find remote Java Developer jobs | 0 / 2 / 1 / 3 / 2 / 3 | 1 / 0 / 0 / 1 / 1 / 1 | 2 / 0 / 0 / 2 / 0 / 2 | +1 | +1 |
| experienced | Find Data Analyst jobs in Kochi | 1 / 1 / 1 / 3 / 3 / 3 | 3 / 0 / 0 / 3 / 1 / 3 | 3 / 0 / 0 / 3 / 1 / 3 | +2 | +0 |
| experienced | Find hybrid Data Analyst jobs in Kochi | 0 / 2 / 1 / 3 / 2 / 3 | 1 / 0 / 0 / 1 / 1 / 1 | 2 / 0 / 0 / 2 / 0 / 2 | +1 | +1 |
| sparse | Find Test Engineer jobs in Surat | 0 / 1 / 1 / 2 / 0 / 2 | 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 | +0 | +0 |
| sparse | Find remote Test Engineer jobs | 0 / 0 / 2 / 2 / 0 / 2 | 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 | +0 | +0 |
| remote | Find remote Cloud Engineer jobs | 1 / 1 / 1 / 3 / 1 / 3 | 1 / 0 / 0 / 1 / 1 / 1 | 2 / 0 / 0 / 2 / 0 / 2 | +0 | +1 |
| remote | Find remote Cloud Engineer jobs in Chennai | 0 / 2 / 1 / 3 / 1 / 3 | 0 / 0 / 0 / 0 / 1 / 0 | 1 / 0 / 0 / 1 / 0 / 1 | +0 | +1 |
| city | Find Frontend Developer jobs in Jaipur | 0 / 2 / 1 / 3 / 1 / 3 | 0 / 0 / 0 / 0 / 1 / 0 | 1 / 0 / 0 / 1 / 0 / 1 | +0 | +1 |
| city | Find Frontend Developer jobs in Jaipur or Noida | 1 / 1 / 1 / 3 / 2 / 3 | 1 / 0 / 0 / 1 / 2 / 1 | 3 / 0 / 0 / 3 / 0 / 3 | +0 | +2 |
| noFit | Find Business Analyst jobs in Kolkata | 0 / 3 / 0 / 3 / 0 / 3 | 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 | +0 | +0 |
| noFit | Find remote Business Analyst jobs | 0 / 2 / 1 / 3 / 0 / 3 | 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 | +0 | +0 |

## Second evaluation — frozen eight-profile sample

The results above preserve the original six-profile study. This separate [fixture](../tests/eval/jobs-blind.json) and [scorer](../tests/eval/jobs-blind.ts) add ordered relevance labels, conflicting degree requirements, salary floors and roles outside software engineering. Run locally from the repository root. No database, credentials, model or portal access is needed.

```sh
rtk proxy bun tests/eval/jobs-blind.ts --details
```

Omit `--details` for the summary. The scorer checks the fixture SHA-256 before evaluation (`e117052feeafc3373eb6162c0ba80750f459fa0405b820ecd7e2c445007e28e0`). It checks that each case labels all seven requisitions, that each arm returns at most three unique IDs and that C requests both searches when it proceeds without clarification. Inspect the printed metrics as well as the exit status. The scorer has no quality threshold.

### Design and scoring

Each fictional résumé has two queries against a fixed pair of responses. Each source has four records, with one shared requisition per pair. The 16 queries therefore test 112 job appearances across 56 unique requisitions. Development and held-out splits each have four profiles. A, B and C follow the methods above. Every arm is judged against the same deduplicated union, so a single-source arm can miss a suitable role or lack evidence of a dispute.

- **Precision** counts relevant cards divided by all cards shown. **Recall** counts relevant cards divided by every labeled fit, including a fourth fit beyond the display limit. Both pool counts across queries.
- **Coverage** counts positive queries with at least one hit. **Abstention** counts no-fit queries that returned no cards. A dash means there were no such queries.
- **nDCG@3** rewards order. The first, second and subsequent fits in the hand-labeled order earn 3, 2 and 1 points respectively. Other jobs earn zero. Divide each gain by log₂(position + 1), sum the first three and divide by the ideal sum. Average over the 15 positive queries. An empty list on a positive query earns zero.
- **Errors** count hard conflicts, unresolved evidence and unrelated roles, in that order. A known conflict takes precedence over uncertainty. Pay uses annual INR. A range crossing the floor needs confirmation.

### Current results

| Split | Arm | Precision | Recall | nDCG@3 | Errors | Coverage | Abstention |
|---|---|---:|---:|---:|---:|---:|---:|
| development | A | 4/24 | 4/19 | 0.108 | 10/8/2 | 4/8 | — |
| development | B | 7/9 | 7/19 | 0.318 | 0/2/0 | 5/8 | — |
| development | C | 18/18 | 18/19 | 1.000 | 0/0/0 | 8/8 | — |
| heldOut | A | 2/24 | 2/13 | 0.049 | 14/5/3 | 2/7 | 0/1 |
| heldOut | B | 6/6 | 6/13 | 0.381 | 0/0/0 | 5/7 | 1/1 |
| heldOut | C | 13/13 | 13/13 | 1.000 | 0/0/0 | 7/7 | 1/1 |
| all | A | 6/48 | 6/32 | 0.080 | 24/13/5 | 6/15 | 0/1 |
| all | B | 13/15 | 13/32 | 0.347 | 0/2/0 | 10/15 | 1/1 |
| all | C | 31/31 | 31/32 | 1.000 | 0/0/0 | 15/15 | 1/1 |

All displayed URLs matched an original response exactly (A 48/48, B 15/15, C 31/31). C requested no clarifications. Its 100% precision and 96.875% recall reached the three-card ceiling on this sample. The first backend query had four relevant roles. C returned the ideal first three and missed `backend-6`, so nDCG@3 remained 1.000.

Compared with B, C found 18 more relevant appearances and covered five more positive queries. B showed `quality-2` twice because the résumé response specified a B.Tech. The keyword response specified an M.Tech for the same ID. C treated the requirement as unresolved in both cases.

**Historical first run, before salary support.** C returned 24/24 relevant cards, recalled 24/32 (75%), averaged 0.800 nDCG@3 and recalled 11/13 held-out fits. It asked for clarification on the three pay queries. The current run recovered all seven fits from those queries, including the exact 12 LPA threshold. It withheld the 8–11 LPA range against a 9 LPA floor and the cloud role with missing pay. The command above measures the current implementation. The first-run figures record the earlier observation.

### Per-query results

Each arm lists **hits/shown · nDCG@3 · displayed IDs in order**. IDs are suffixes within the profile. The ideal column includes every relevant ID, so comparing it with each list gives the misses. A dash denotes an empty list or undefined nDCG. The first eight rows are development and the last eight are held out.

| Profile | Query | Ideal | A | B | C |
|---|---|---|---|---|---|
| backend | Find Backend Developer jobs in Pune or Mumbai, preferably remote | 5,2,4,6 | 1/3 · 0.210 · 1,3,2 | 2/2 · 0.553 · 2,4 | 3/3 · 1.000 · 5,2,4 |
| backend | Find Backend Developer jobs in Pune or Mumbai paying at least 12 LPA | 5,2,4 | 1/3 · 0.210 · 1,3,2 | 2/2 · 0.553 · 2,4 | 3/3 · 1.000 · 5,2,4 |
| design | Find hybrid UX Designer roles in Bengaluru | 2,5 | 0/3 · 0.000 · 1,7,3 | 1/1 · 0.704 · 2 | 2/2 · 1.000 · 2,5 |
| design | Find remote UX Designer jobs in Chennai | 4 | 0/3 · 0.000 · 1,7,3 | 0/0 · 0.000 · — | 1/1 · 1.000 · 4 |
| analytics | Find Data Analyst jobs in Chennai, preferably remote | 2,6 | 1/3 · 0.235 · 1,4,6 | 1/1 · 0.469 · 6 | 2/2 · 1.000 · 2,6 |
| analytics | Find remote Data Analyst roles with a minimum salary of 9 LPA | 2,3 | 0/3 · 0.000 · 1,4,6 | 0/0 · 0.000 · — | 2/2 · 1.000 · 2,3 |
| quality | Find remote QA Engineer jobs in Pune | 3,5 | 0/3 · 0.000 · 2,4,1 | 0/1 · 0.000 · 2 | 2/2 · 1.000 · 3,5 |
| quality | Find QA Engineer jobs in Pune | 3,1,5 | 1/3 · 0.210 · 2,4,1 | 1/2 · 0.265 · 2,1 | 3/3 · 1.000 · 3,1,5 |
| cloud | Show me hybrid Cloud Engineer jobs in Bengaluru | 1,6 | 0/3 · 0.000 · 3,4,2 | 1/1 · 0.704 · 1 | 2/2 · 1.000 · 1,6 |
| cloud | Find remote Cloud Engineer jobs paying at least ₹20 lakh per year | 5,2 | 1/3 · 0.235 · 3,4,2 | 1/1 · 0.469 · 2 | 2/2 · 1.000 · 5,2 |
| marketing | Find Digital Marketing Specialist roles in Ahmedabad | 1,2 | 0/3 · 0.000 · 3,6,5 | 1/1 · 0.469 · 2 | 2/2 · 1.000 · 1,2 |
| marketing | Find onsite Digital Marketing Specialist jobs in Ahmedabad | — | 0/3 · — · 3,6,5 | 0/0 · — · — | 0/0 · — · — |
| finance | Find Financial Analyst jobs in Mumbai, preferably hybrid | 5,2,4 | 1/3 · 0.105 · 1,7,4 | 2/2 · 0.553 · 2,4 | 3/3 · 1.000 · 5,2,4 |
| finance | Find office Financial Analyst jobs in Delhi | 3 | 0/3 · 0.000 · 1,7,4 | 0/0 · 0.000 · — | 1/1 · 1.000 · 3 |
| frontend | Find remote front-end developer jobs | 3,5 | 0/3 · 0.000 · 1,4,7 | 1/1 · 0.469 · 5 | 2/2 · 1.000 · 3,5 |
| frontend | Find onsite Frontend Developer roles in Mumbai | 2 | 0/3 · 0.000 · 1,4,7 | 0/0 · 0.000 · — | 1/1 · 1.000 · 2 |

### Interpretation limits

The labels were frozen before the first run. Both splits were subsequently inspected, and the salary improvement followed that inspection. Treat the current results as regression evidence. A fresh blind estimate requires new independently reviewed profiles and labels. The two queries per profile share listings and evidence. Only one query has no suitable role. Fixed responses isolate selection and ordering but cannot measure live retrieval quality, changes in availability, latency or hiring outcomes.
