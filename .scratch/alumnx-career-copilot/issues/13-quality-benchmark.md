# 13: Quality benchmark

**What to build:** Produce a reproducible comparison of answer quality and job selection with recorded inputs. Keep live-provider validation separate for release.

**Blocked by:** 04, 07

**Status:** ready-for-agent

- [ ] Label 24 KB questions before tuning, covering 12 direct, six contextual and six unsupported requests. Reserve half unseen. Target 17 of 18 correct supported answers, all six appropriate abstentions and zero invented claims.
- [ ] Use six new fictional profiles and two preference sets each. Reserve three profiles for held-out evaluation. Exclude the two-city development case. Freeze both portal responses and label the combined pool before seeing rankings.
- [ ] Compare A raw résumé order, B reranked identical pool, C deduplicated expanded pool. Report relevant top-three hits, conflicts, unknowns, count shown, missed jobs, empty lists and exact link preservation per case.
- [ ] Target zero hard conflicts, all original links and at least one result when a supported fit exists. Record configuration, actual deltas, failures and regressions. Label simulated runs explicitly.
