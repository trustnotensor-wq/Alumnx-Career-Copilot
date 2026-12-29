# Connecting an Alumnx messaging service

[OpenAPI 3.0 contract](openapi.yaml) · [Security review](security.md)

The existing Alumnx bridge owns the WhatsApp webhook, verifies the sender and delivers outbound messages. Career Copilot accepts server-to-server HTTP calls under `/api/v1`. No Meta token or phone number is required by this API. Browser chats and partner conversations are separate.

## Trust and identity

Use HTTPS and one trusted connector. Store an independent random 32-byte base64url secret as `COPILOT_API_KEY` in both server secret stores. Send it as a Bearer token. Missing, invalid or mismatched secrets deny access. Never ship this credential to a client. It authorizes the bridge across all its customers. Rotate independently of reviewer and provider keys. The customer mapping survives service-key rotation.

Verify provider signatures, sender identity, media type and event freshness at the bridge. Keep a random UUIDv4 per verified customer and use it for every X-Customer-Id. The app stores a namespaced digest. Keep a UUID per incoming event for X-Request-Id. Queue work in sender order and acknowledge the provider promptly. Enforce per-sender limits and a bounded retry policy. Do not log credentials, files, message bodies or personal identifiers.

## Text example

With a local instance already running and the server secret in its environment, this Node example sends one question. Persist both mappings outside the handler in production.

```ts
const customer = crypto.randomUUID()
const request = crypto.randomUUID()
const response = await fetch("http://localhost:3000/api/v1/messages", {
  method: "POST",
  headers: {
    Authorization: "Bearer " + process.env.COPILOT_API_KEY,
    "X-Customer-Id": customer,
    "X-Request-Id": request,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ text: "Where do you teach LangGraph?" }),
})
const result = await response.json()
```

For HTTP 200 send the reply and include the returned job titles, original links and citation sources as appropriate. Preserve turnId for feedback and conversationId for deletion. Deduplicate outbound sends by turnId. The API cannot guarantee delivery to WhatsApp. A follow-up uses the same customer and a fresh request ID. Text is limited to 4,000 characters and a 32 KiB JSON body.

## Other operations

| Operation | Bridge behavior |
| --- | --- |
| POST /attachments | Collect explicit consent for extraction, retention of facts and excerpts, Gemini processing and future redacted portal searches. Send raw bytes up to 5 MiB with the two identity headers, X-Resume-Consent set to true, X-Resume-Type set to pdf, doc or docx and Content-Type application/octet-stream. If resumeAccepted is false, show the reply and stop this flow. |
| PUT /feedback | Send X-Customer-Id and JSON such as `{"turnId":"<returned UUID>","rating":"happy"}`. Ratings are happy, neutral or unhappy. Latest write wins. Deduplicate and order rating events at the bridge. Maximum body 2 KiB. |
| DELETE /conversation | After confirming the customer's request, send X-Customer-Id and X-Conversation-Id. HTTP 204 also covers absent or mismatched records. Stop queued work for that conversation. A stale delete cannot remove a newer conversation. |

External conversations persist until explicitly erased. Agree a retention policy before production and use deletion to enforce it. Deletion removes the mapping, turns, stored facts, ratings and associated receipts from the application database. Suppress old events upstream after deletion because replay history is scoped to the deleted conversation. Backups and third-party retention require separate controls.

## Retries and limits

- Replaying identical text or attachment bytes and type under the same event ID returns the same turn. HTTP 202 means work is pending. Retry the identical request after Retry-After. On HTTP 429 or 503 and ambiguous transport errors use bounded backoff with the same ID.
- HTTP 409 signals conflicting input or expired work. HTTP 502 indicates failed work. Inspect the outcome before issuing a new event. Never automatically create another ID to repeat a possibly paid operation.
- HTTP 400, 401, 403, 404, 408, 413 and 415 cover validation, authentication, consent, unavailable targets, read timeout, size and format. Correct the cause. A rejected upload can close the connection with unread bytes. The Node client recovered after a consent rejection. Bun 1.3.14 pooled fetch reset the connection on the next upload in that sequence.
- The agent shares the site's model gateway and PostgreSQL admission limits. Allow for 12-second text and 25-second upload budgets plus network time.

## Verification

Run `rtk bun test tests/integration-api.test.ts` with a dedicated test database. The local Node HTTP check exercised live Week 2 and Week 6 answers, replay, conflicting input, owner-bound feedback, consent rejection, fictional PDF processing, an AI Engineer search with a portal link and cleanup. No WhatsApp messages were sent.
