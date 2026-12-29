# 07: Evidence-backed shortlist

**What to build:** Combine keyword and résumé results in chat. Adapt Opportunity Finder’s ordered checks and “Why it fits / The catch” pattern without importing private data or preset scores.

**Blocked by:** 05, 06

**Status:** ready-for-agent

- [x] Run both searches independently for an approved redacted résumé and clear target. Bound each to five seconds and four concurrent calls globally. One failure produces labeled partial coverage. Two failures return unavailable.
- [x] Merge by portal ID or exact URL. Preserve distinct requisitions at one employer. Save dated job snapshots, original links, profile revision, field provenance and displayed order.
- [x] Separate explicit conflicts, needs confirmation and supported fits. Rank supported fits by role, documented skill coverage, preferences and stable ties. Display up to three without padding. Ask before relaxing a hard constraint.
- [x] Pair each reason with a résumé span and portal field. Reject unrelated evidence IDs. Verify the two-city case shows Qualcomm for Bengaluru, holds India-only locations for confirmation and excludes the senior role.
- [x] Exercise both searches through the application with a fictional profile and check original links. Never treat archived results as current listings.

## Comments

29 Dec 2026 · Verified with the fictional candidate PDF through the local Next.js application and Comet. Both live methods returned listings. All ten saved links matched the original portal records. The live AI Engineer search showed one fit, seven needing confirmation and two exclusions.

The archived two-city test produced only Qualcomm in Bengaluru. Four India-only locations and one fresher label remained unresolved. Four listings were excluded. No archived data is loaded by the application.

`rtk bun test` passed 231 tests. `rtk node --test tests/profile/upload-runtime.ts` exercised the existing server on port 3000 and verified a 413 followed immediately by a successful PDF upload. Bun 1.3.14 pooled fetch still reproduced ECONNRESET as a client. The four-call limit was tested with simulated bursts of 30 and 50 searches in one process. Live daily quota and sustained capacity remain unverified.
