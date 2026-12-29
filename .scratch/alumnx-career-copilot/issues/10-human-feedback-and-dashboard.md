# 10: Human feedback and dashboard

**What to build:** Collect one editable rating per assistant response and show an authorized reviewer the satisfaction breakdown without exposing conversation text.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] Offer Happy, Neutral and Not happy. Verify edits replace the vote and a second owner cannot submit one.
- [ ] Display Human Provided counts, vote coverage, Happy divided by human votes and primary question categories. Show unavailable for an empty denominator. Use labeled fixtures for missing categories until routing connects.
- [ ] Drill into pseudonymous conversation outcomes. Enforce reviewer access on both page and API. Exclude transcripts, attachments, prompts, identities and secrets.
- [ ] A negative rating changes no filter. If a correction is offered, require an explicit instruction before changing search preferences.
