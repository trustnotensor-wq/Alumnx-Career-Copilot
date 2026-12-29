# 02: Hosted chat smoke test

**What to build:** Demonstrate durable private chat on the intended always-running Next.js host with restricted PostgreSQL access.

**Blocked by:** 01

**Status:** ready-for-agent

- [x] Verify the authorized HTTPS deployment, database persistence, environment-only configuration and outbound service connectivity. Keep any development response clearly marked and restricted to testing.
- [x] Send a message, restart the process and reopen it. Verify ownership and one stored reply. Exercise missing configuration without leaking secrets.
- [ ] Confirm the host supports bounded PDF, DOC and DOCX processing and a persistent background loop. Record deployment and rollback instructions and observed constraints.

## Comments

30 Dec 2026 · Vercel served the public application over HTTPS from sin1, backed by restricted PostgreSQL. Both Alumnx Jobs methods and measured Gemini calls succeeded. A 13-turn guest chat outlived the replacement of the deployed functions. A matching retry restored the existing receipt. Another owner could not read or rate it. Isolated production-mode dispatch without valid live configuration returned a generic 503.

PDF, DOC and DOCX each returned the expected three-year profile with fictional files. The final box stays open for the original continuous-loop requirement. The selected host uses durable work records, a post-response callback and recovery on later traffic. A 13-turn session settled to one explicit vote and 12 inferred assessments. An idle site has no guaranteed poll after an interruption. See [deployment and recovery](../../../docs/deployment.md) and [release measurements](../../../docs/evaluation.md).
