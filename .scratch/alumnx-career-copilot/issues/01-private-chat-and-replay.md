# 01: Private chat and replay

**What to build:** Give a candidate a WhatsApp-style private conversation that resumes across visits. Start with a clearly identified development reply and a replaceable model boundary.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Create, list, reopen and delete conversations using a persistent server-resolved owner. Restore ordered turns across browser restarts with the same valid session.
- [ ] Reserve a turn before dispatch. Identical retries return its receipt without new work. Reject changed payloads under an existing ID, concurrent turns on the same thread and expired writers.
- [ ] Commit the reply and state atomically. Deletion invalidates in-flight work. Check a second identity cannot access the first conversation.
- [ ] Exercise the actual UI and isolated request tests against PostgreSQL. Keep secrets, user files and dev artifacts out of version control.
