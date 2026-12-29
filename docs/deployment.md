# Deploying and checking Career Copilot

[Candidate chat](https://alumnx-career-copilot.vercel.app/) · [Private reviewer sign-in](https://alumnx-career-copilot.vercel.app/dashboard) · [Release checks](evaluation.md)

The public demo runs the Next.js App Router on Vercel Node functions in Singapore (`sin1`). A dedicated Neon Free PostgreSQL database in the same region stores guest sessions, conversations, evidence, feedback and shared Gemini limits. The chat needs a server to authorize each request, read documents and protect credentials. Static hosting alone cannot provide those functions.

## What belongs in production

- Keep `DATABASE_URL` server-only. Use the pooled TLS connection for a restricted application role. The deployment uses certificate verification. The role can read `kb_revisions` and `kb_sections`, use the application sequences and read and write chat, feedback, sentiment, attempt and budget tables. Keep schema ownership and knowledge writes with the migration role.
- Apply [the migration](../db/threads/migrate.ts) with a separate direct connection and the schema owner's credentials in an isolated environment. Run `rtk bun run db:migrate` from the checked-out release with that connection supplied as `DATABASE_URL`. Check the active revision and section count before switching traffic. The reviewed import contained 191 sections. A migration is unnecessary for a code-only change with an unchanged schema and corpus.
- Use the [Gemini settings](gemini.md#server-configuration) for every instance, including the live mode, model, rate version, three prices, three quotas, rolling dollar limit and private provider key. The demo uses Gemini 3.5 Flash-Lite with a $2 rolling 24-hour application limit. Other consumers of the same provider project fall outside this ledger.
- Configure the authorized private `ALUMNX_MCP_URL` and a random `REVIEWER_KEY` of at least 32 characters. The demo leaves `COPILOT_API_KEY` unset. The [partner bridge](whatsapp-api.md) remains closed. Never publish a reviewer key or save a provider credential in a `NEXT_PUBLIC_` variable.
- Keep production variables scoped to production. The running application needs neither a Neon management API key nor an agent plugin. Use a separate disposable database ending in `_test` for local verification.

## Release path

The production alias is promoted separately from Git pushes. Deploy a committed revision using the [pinned Vercel configuration](../vercel.json). The operator supplies a private empty `RELEASE_DIR` outside the checkout and the intended project's local `.vercel/project.json` link there. Verify the project and team before deploying. This example archives only runtime inputs. Do not put pulled environment files, personal résumés or test fixtures in the release directory.

```sh
rtk bun run typecheck
rtk env GEMINI_MODE=simulated rtk proxy bun test
SHA=$(rtk proxy git rev-parse HEAD)
rtk proxy git archive "$SHA" -- package.json bun.lock vercel.json next.config.ts tsconfig.json postcss.config.mjs src db content/knowledge ':(exclude)src/**/*.test.tsx' | rtk tar -xf - -C "$RELEASE_DIR"
rtk bunx vercel@69.10.0 deploy --cwd "$RELEASE_DIR" --prod --skip-domain --meta "releaseSha=$SHA"
```

Inspect the returned deployment URL in the linked project. Verify the build reached Ready and the functions use Singapore. Exercise an authorized smoke test against the staged deployment before [promoting](https://vercel.com/docs/cli/promote) it. The [staged deployment flag](https://vercel.com/docs/cli/deploy) leaves the public alias on the previous release until promotion. Omitting it assigns the production alias on a successful build. The reviewed release used the latter path.

```sh
rtk bunx vercel@69.10.0 inspect "$DEPLOYMENT_URL" --cwd "$RELEASE_DIR"
rtk bunx vercel@69.10.0 promote "$DEPLOYMENT_URL" --cwd "$RELEASE_DIR"
rtk bunx vercel@69.10.0 inspect https://alumnx-career-copilot.vercel.app --cwd "$RELEASE_DIR"
```

After promotion, verify chat and dashboard on the public alias. The [hosted journey](../tests/eval/journey.ts) targets that alias explicitly. It makes billable requests, submits only the digest-checked fictional PDF, uses a new guest and deletes its temporary conversation. It reports aggregate outcomes and foreground cost. Zero supported fits can be correct. The script reports a skipped gap check when there are none after widening the location.

```sh
rtk bun tests/eval/journey.ts --live --hosted
```

A private reviewer should separately confirm anonymous API access returns 401, sign-in opens the dashboard, usage sums match the chat receipts, and sign-out clears the session. The report covers retained turns only. Use a separate, retained fictional conversation for this comparison.

## Recovery

Inspect the last serving revision first. Use [Vercel rollback](https://vercel.com/docs/cli/rollback) only if that deployment's credentials, schema and data assumptions still hold. Hobby supports rolling back to the previous production deployment. From the linked directory, `rtk bunx vercel@69.10.0 rollback "$PREVIOUS_DEPLOYMENT_URL"` requests the switch. Check status and repeat the public smoke test. A code rollback leaves database state and external charges intact. For an incompatible migration, retain the data, restore compatibility with a forward migration and verify before routing traffic. No production rollback or backup restoration was exercised for this release.

## Observed limits

- Vercel has a [default 4.5 MB body limit](https://vercel.com/docs/functions/limitations). The chat advertises 4 MiB there and 5 MiB on the local Node host. The route includes the Node document worker and its reader dependencies in the [file trace](../next.config.ts). PDF, DOC and DOCX each produced a 36-month fictional profile over HTTPS.
- Database wake-up can exceed the 500 ms checkout window. The chat retries an eligible read once on 503. It never automatically repeats a write. An identical request ID and payload replay an existing receipt.
- A serverless instance can stop between calls. On Vercel, [post-response work](../src/server/sentiment/schedule.ts) waits for the voting window and drains at most eight tasks per callback. Opening history or sending another turn can recover interrupted work. A quiet deployment has no continuous polling guarantee. A long-lived Node host uses the interval worker.
- Production tests used ordinary single-user traffic. The [capacity exercise](evaluation.md#one-hour-local-capacity-runs) used local PostgreSQL, real readers and simulated providers. Cold-start latency, live jobs quotas and sustained hosted concurrency remain separate operational questions.
