# 13: Quality benchmark

**What to build:** Produce a reproducible comparison of answer quality and job selection with recorded inputs. Keep live-provider validation separate for release.

**Blocked by:** 04, 07

**Status:** ready-for-agent

- [x] Label 24 KB questions before tuning, covering 12 direct, six contextual and six unsupported requests. Reserve half unseen. Target 17 of 18 correct supported answers, all six appropriate abstentions and zero invented claims.
- [x] Use six new fictional profiles and two preference sets each. Reserve three profiles for held-out evaluation. Exclude the two-city development case. Freeze both portal responses and label the combined pool before seeing rankings.
- [x] Compare A raw résumé order, B reranked identical pool, C deduplicated expanded pool. Report relevant top-three hits, conflicts, unknowns, count shown, missed jobs, empty lists and exact link preservation per case.
- [x] Target zero hard conflicts, all original links and at least one result when a supported fit exists. Record configuration, actual deltas, failures and regressions. Label simulated runs explicitly.

## Comments

30 Dec 2026 · See docs/evaluation.md for frozen inputs, original misses, post-tuning scores and commands. All 24 original knowledge cases passed on replay. The expanded pool surfaced 16 of 17 relevant appearances across 12 simulations. All 16 links were exact. These are regression data.
