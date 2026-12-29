# 08: Preview and undo preferences

**What to build:** Let the candidate ask what would change if they widened one constraint, then apply or undo the change in the same conversation.

**Blocked by:** 07

**Status:** ready-for-agent

- [x] Compare the same dated pool under the old and proposed filters. Name newly eligible, excluded and still blocked jobs with reasons. A hypothetical question never changes the saved filter.
- [x] In the two-city case, adding Hyderabad admits DataBeat while the seven-year role remains excluded. Confirm and undo with no additional search or foreground model call for explicit commands.
- [x] Keep selection by portal ID across sorting and reopening. Resolve ordinal references against the displayed turn. Clarify ambiguity. Invalidate previews after a new search or profile revision.
- [x] Show snapshot age. Request a new upload only when fresh résumé search requires discarded text.

## Comments

29 Dec 2026 · Verified the five-turn conversation with an established AI Engineer target. The archived two-city fixture showed Qualcomm alone for Bengaluru. Previewing Hyderabad added DataBeat and kept the 7+ year opening excluded. Confirmation retained both cities. Undo restored Qualcomm alone. The thread API test checked one snapshot ID and timestamp throughout, two initial mock MCP calls and zero additional searches or foreground model attempts.

Comet used a separate saved portal snapshot from the fictional three-year profile. It showed no supported Bengaluru jobs, added DataBeat in the preview and removed it on undo. The original retrieval time and snapshot age remained visible.

The local PostgreSQL test exercised 300 synthetic guest conversations in pairs with saved fictional profile evidence and simulated searches. A separate rapid upload-per-guest experiment failed during profile setup. This was not a sustained live capacity test.
