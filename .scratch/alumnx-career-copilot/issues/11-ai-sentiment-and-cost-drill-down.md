# 11: AI sentiment and cost drill-down

**What to build:** Evaluate unvoted replies in the background and reconcile feedback sources and cost per conversation.

**Blocked by:** 03, 10

**Status:** ready-for-agent

- [x] Save a pending assessment with the reply. Wait 30 seconds for a vote. Wake on startup and every 15 seconds, draining oldest eligible items serially while capacity remains. Use one shared Gemini slot at most.
- [x] Use bounded redacted context. Test restart, expired leases, deletion and a late vote during inference. Retain measured cost and give human feedback precedence. Keep pending and unknown separate, expiring unresolved work after 24 hours.
- [x] Show Human Provided and AI Evaluated separately. Test the distribution moving from 4 human, 5 inferred, 1 unknown to 5, 4, 1 after a late vote.
- [x] Verify category, stage, turn and conversation totals against the shared attempt ledger. No inference delays the interactive reply.

## Comments

30 Dec 2026 · The worker uses the shared gateway and skips turns from other model modes. Local tests covered expired leases, late votes, restart, deletion, voting windows and the 4/5/1 to 5/4/1 transition. The shared ledger retained simulated charges. Actual inference quality remains unmeasured.
