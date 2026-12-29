# 01: Private chat and replay

**What to build:** Give a candidate a WhatsApp-style private conversation that resumes across visits. Start with a clearly identified development reply and a replaceable model boundary.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Create, list, reopen and delete conversations using a persistent server-resolved owner. Restore ordered turns across browser restarts with the same valid session.
- [x] Reserve a turn before dispatch. Identical retries return its receipt without new work. Reject changed payloads under an existing ID, concurrent turns on the same thread and expired writers.
- [x] Commit the reply and state atomically. Deletion invalidates in-flight work. Check a second identity cannot access the first conversation.
- [x] Exercise the actual UI and isolated request tests against PostgreSQL. Keep secrets, user files and dev artifacts out of version control.

## Comments

30 Dec 2026 · The existing Comet tab restored the chat on reopening. A separate HTTPS client with the same valid cookie recovered all 13 ordered turns and a Happy vote after the production deployment was replaced. A fresh identity received 404 on read and feedback. Replaying an identical search preserved its ID. Different text with the same ID returned 409. Deleting each temporary chat returned 204 and subsequent reads returned 404. The PostgreSQL tests covered concurrent writers, failed receipts, expiry and deletion.

The first box remains open only for closing and restarting Comet itself. The operator's existing authenticated browser session was kept intact.
