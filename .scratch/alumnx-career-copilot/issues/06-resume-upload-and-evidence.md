# 06: Résumé upload and evidence

**What to build:** Allow a candidate to attach a résumé in chat, understand the disclosure and inspect the evidence behind the resulting profile revision.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] Obtain consent before accepting the file. Parse locally with type, expansion, page and time limits. Allow at most two parsers and 5 MiB per file. Reject excess early.
- [ ] Use equivalent fictional PDF, DOC and DOCX examples. Confirm supported skills, qualifications and non-overlapping experience. Highlight redacted source spans by touch or focus.
- [ ] Test with a development extraction double until live integration. Preserve the previous revision on corrupt or unreadable input. Never retain raw files, full text or contact details in storage or logs.
- [ ] Confirm file instructions cannot trigger tool calls. Treat missing evidence as unknown and leave keyword search available without consent.
