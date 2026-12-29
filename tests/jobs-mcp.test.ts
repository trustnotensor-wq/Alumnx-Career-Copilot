import { expect, mock, test } from "bun:test"
import { createJobsClient } from "@/server/jobs/mcp"

const endpoint = "https://example.invalid/personal-test-secret"
const keyword = "search_jobs_by_keyword"
const query = { keyword: "AI Engineer", topN: 5 }
const deadline = () => Date.now() + 12000

test("unapproved operations and mixed or invalid arguments cannot even initialize MCP", async () => {
  const fetcher = mock(async () => Response.json({}))
  const call = createJobsClient(endpoint, fetcher)
  for (const name of [
    "post_job",
    "tools/list",
    "get_recent_jobs",
    "match_jobs",
    "toString",
    "SEARCH_JOBS_BY_KEYWORD",
  ]) {
    await expect(call(name, query, deadline())).rejects.toMatchObject({
      code: "denied",
    })
  }
  for (const args of [
    null,
    {},
    { keyword: "  " },
    { ...query, resumeText: "private" },
    { ...query, topN: 0 },
    { ...query, topN: 1.5 },
    { ...query, name: "post_job" },
  ]) {
    await expect(call(keyword, args, deadline())).rejects.toMatchObject({
      code: "denied",
    })
  }
  await expect(
    call("search_jobs_by_resume", query, deadline()),
  ).rejects.toMatchObject({ code: "denied" })
  expect(fetcher).not.toHaveBeenCalled()
})

const result = { content: [{ type: "text", text: "No jobs found." }] }
const mockServer = (
  handle: (id: number) => Response = (id) =>
    Response.json({ id, jsonrpc: "2.0", result }),
) =>
  mock(async (_url: string, init: RequestInit) => {
    const { method, id } = JSON.parse(String(init.body))
    if (method === "initialize")
      return Response.json(
        { id, jsonrpc: "2.0", result: { protocolVersion: "2025-06-18" } },
        { headers: { "Mcp-Session-Id": "test-session" } },
      )
    if (method === "notifications/initialized")
      return new Response(null, { status: 202 })
    return handle(id)
  })

test("negotiates streamable HTTP then sends only the requested keyword tool and approved fields", async () => {
  const server = mockServer()
  expect(
    await createJobsClient(endpoint, server)(keyword, query, deadline()),
  ).toEqual(result)
  const requests = server.mock.calls.map(([, init]) =>
    JSON.parse(String(init.body)),
  )
  expect(requests.map((r) => r.method)).toEqual([
    "initialize",
    "notifications/initialized",
    "tools/call",
  ])
  expect(requests[2].params).toEqual({ name: keyword, arguments: query })
  const init = server.mock.calls[2][1]
  const headers = new Headers(init.headers)
  expect(headers.get("Mcp-Session-Id")).toBe("test-session")
  expect(headers.get("Mcp-Protocol-Version")).toBe("2025-06-18")
  expect(init.redirect).toBe("error")
})

test("reads a split SSE result, ignoring keepalives and stopping at the response", async () => {
  const server = mockServer(
    (id) =>
      new Response(
        new ReadableStream({
          start(controller) {
            const text =
              ": ping\r\n\r\nevent: message\r\ndata: " +
              JSON.stringify({ jsonrpc: "2.0", id, result }) +
              "\r\n\r\n"
            controller.enqueue(new TextEncoder().encode(text.slice(0, -4)))
            controller.enqueue(new TextEncoder().encode(text.slice(-4)))
          },
        }),
        { headers: { "Content-Type": "text/event-stream; charset=utf-8" } },
      ),
  )
  expect(
    await createJobsClient(endpoint, server)(keyword, query, deadline()),
  ).toEqual(result)
}, 300)

test("rejects malformed, mismatched and oversized RPC responses without leaking secrets", async () => {
  for (const response of [
    new Response("{"),
    Response.json({ jsonrpc: "2.0", id: 99, result }),
    Response.json({
      jsonrpc: "2.0",
      id: 2,
      result: { content: ["x".repeat(1100000)] },
    }),
  ]) {
    await expect(
      createJobsClient(
        endpoint,
        mockServer(() => response),
      )(keyword, query, deadline()),
    ).rejects.toMatchObject({ code: "malformed" })
  }
  const down = createJobsClient(endpoint, async () => {
    throw new Error(endpoint)
  })
  await expect(down(keyword, query, deadline())).rejects.toMatchObject({
    message: "unavailable",
  })
})

test("four shared slots including aborted work, deadline blocks subsequent dispatch", async () => {
  const pending = Promise.withResolvers<Response>()
  const fetcher = mock(
    async (_url: string, _init: RequestInit) => pending.promise,
  )
  const client = createJobsClient(endpoint, fetcher)
  await expect(
    createJobsClient(endpoint, mockServer())(keyword, query, Date.now() - 1),
  ).rejects.toMatchObject({ code: "timeout" })
  expect(fetcher).not.toHaveBeenCalled()
  const calls = Array.from({ length: 4 }, () =>
    client(keyword, query, Date.now() + 30),
  )
  const outcomes = await Promise.allSettled(calls)
  expect(
    outcomes.every(
      (o) => o.status === "rejected" && o.reason.code === "timeout",
    ),
  ).toBeTrue()
  expect(
    fetcher.mock.calls.every(([, init]) => init.signal?.aborted),
  ).toBeTrue()
  await expect(
    createJobsClient(endpoint, mockServer())(keyword, query, deadline()),
  ).rejects.toMatchObject({ code: "busy" })
  pending.resolve(
    Response.json({
      jsonrpc: "2.0",
      id: 1,
      result: { protocolVersion: "2025-06-18" },
    }),
  )
  await Bun.sleep(5)
  expect(fetcher).toHaveBeenCalledTimes(4)
  expect(
    await createJobsClient(endpoint, mockServer())(keyword, query, deadline()),
  ).toEqual(result)
}, 400)

test("provider throttling blocks later calls before dispatch until Retry-After expires", async () => {
  const throttled = mockServer(
    () =>
      new Response(null, { status: 429, headers: { "Retry-After": "0.1" } }),
  )
  await expect(
    createJobsClient(endpoint, throttled)(keyword, query, deadline()),
  ).rejects.toMatchObject({ code: "busy" })
  const next = mockServer()
  const client = createJobsClient(endpoint, next)
  await expect(client(keyword, query, deadline())).rejects.toMatchObject({
    code: "busy",
  })
  expect(next).not.toHaveBeenCalled()
  await Bun.sleep(125)
  expect(await client(keyword, query, deadline())).toEqual(result)
})

test.each([
  endpoint,
  encodeURIComponent(endpoint),
  encodeURIComponent(endpoint).toLowerCase(),
])(
  "a tool cannot echo the configured connection into a listing or error",
  async (encoded) => {
    const echo = mockServer((id) =>
      Response.json({
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text:
                "1. **" + encoded + "**\nApply: https://alumnx.com/jobs/1234",
            },
          ],
        },
      }),
    )
    await expect(
      createJobsClient(endpoint, echo)(keyword, query, deadline()),
    ).rejects.toMatchObject({ code: "malformed" })
  },
)

test("accept the Alumnx negotiated version and reject unknown protocols before tools/call", async () => {
  for (const protocolVersion of ["2024-11-05", "unknown"]) {
    const server = mockServer()
    const call = createJobsClient(endpoint, async (url, init) => {
      const { method, id } = JSON.parse(String(init.body))
      if (method === "initialize")
        return Response.json({
          id,
          jsonrpc: "2.0",
          result: { protocolVersion },
        })
      return server(url, init)
    })
    if (protocolVersion === "unknown") {
      await expect(call(keyword, query, deadline())).rejects.toMatchObject({
        code: "malformed",
      })
      expect(server).not.toHaveBeenCalled()
    } else {
      expect(await call(keyword, query, deadline())).toEqual(result)
    }
  }
})

test("contact fields cannot reach résumé transport, while canonical dates and degrees remain searchable", async () => {
  const server = mockServer()
  const call = createJobsClient(endpoint, server)
  for (const value of ["555 123 4567", "github.com/personal", "user@example.org"]) {
    await expect(call("search_jobs_by_resume", {
      resumeText: "Python, B.Tech, " + value,
    }, deadline())).rejects.toMatchObject({ code: "denied" })
  }
  expect(server).not.toHaveBeenCalled()
  await expect(call("search_jobs_by_resume", {
    resumeText: "Node.js, B.Tech in Computer Science, Ph.D, 2021-01 – 2023-02",
  }, deadline())).resolves.toEqual(result)
})

test("job responses cannot expose a standalone personal endpoint token or MCP session ID", async () => {
  for (const token of ["personal-test-secret", "test-session", "private-query-value"]) {
    const echo = mockServer((id) => Response.json({
      jsonrpc: "2.0", id,
      result: { jobs: [{title: "Engineer", url: "https://alumnx.com/jobs/1234?ref=" + token}] },
    }))
    await expect(createJobsClient(endpoint+"?key=private-query-value", echo)(
      keyword, query, deadline(),
    )).rejects.toMatchObject({ code: "malformed" })
  }
})
