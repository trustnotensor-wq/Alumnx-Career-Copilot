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
