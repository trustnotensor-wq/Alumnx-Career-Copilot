# 02: Hosted chat smoke test

**What to build:** Demonstrate durable private chat on the intended always-running Next.js host with restricted PostgreSQL access.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] Verify the authorized HTTPS deployment, database persistence, environment-only configuration and outbound service connectivity. Keep any development response clearly marked and restricted to testing.
- [ ] Send a message, restart the process and reopen it. Verify ownership and one stored reply. Exercise missing configuration without leaking secrets.
- [ ] Confirm the host supports bounded PDF, DOC and DOCX processing and a persistent background loop. Record deployment and rollback instructions and observed constraints.
