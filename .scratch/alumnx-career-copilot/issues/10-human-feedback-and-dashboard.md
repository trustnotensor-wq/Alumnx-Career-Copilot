# 10: Human feedback and dashboard

**What to build:** Collect one editable rating per assistant response and show an authorized reviewer the satisfaction breakdown without exposing conversation text.

**Blocked by:** 01

**Status:** ready-for-agent

- [x] Offer Happy, Neutral and Not happy. Verify edits replace the vote and a second owner cannot submit one.
- [x] Display Human Provided counts, vote coverage, Happy divided by human votes and primary question categories. Show unavailable for an empty denominator. Use labeled fixtures for missing categories until routing connects.
- [x] Drill into pseudonymous conversation outcomes. Enforce reviewer access on both page and API. Exclude transcripts, attachments, prompts, identities and secrets.
- [x] A negative rating changes no filter. If a correction is offered, require an explicit instruction before changing search preferences.

## Comments

30 Dec 2026 · Local guest feedback and authenticated dashboard exercised. Replacing a rating preserved the transcript and filters. Unauthorized review returned 401. The reviewer response excludes transcript and attachment contents. See tests/reviewer.test.ts, tests/threads.test.ts and tests/sentiment.test.ts.
