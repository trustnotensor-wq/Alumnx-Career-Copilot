import { afterAll, afterEach, expect, test } from "bun:test"
import { Window } from "happy-dom"
import axios from "axios"
import { QueryClientProvider } from "@tanstack/react-query"
import type { PropsWithChildren } from "react"

const dom = new Window({ url: "http://localhost:3000" })
const previous = Object.getOwnPropertyDescriptors(globalThis)
const globals = {
  window: dom,
  document: dom.document,
  HTMLElement: dom.HTMLElement,
  Node: dom.Node,
  MutationObserver: dom.MutationObserver,
}
Object.assign(globalThis, globals)
const { renderHook, waitFor, act, cleanup } =
  await import("@testing-library/react")
const { useChat, useChatClient } = await import("@/features/chat/use-chat")
const wrapper = ({ children }: PropsWithChildren) => (
  <QueryClientProvider client={useChatClient()}>{children}</QueryClientProvider>
)
const adapter = axios.defaults.adapter
afterEach(() => {
  cleanup()
  axios.defaults.adapter = adapter
})
afterAll(() => {
  for (const key of Object.keys(globals)) {
    if (previous[key]) Object.defineProperty(globalThis, key, previous[key])
    else Reflect.deleteProperty(globalThis, key)
  }
  return dom.close()
})

const thread = {
  id: "abc",
  title: "Python jobs",
  updatedAt: "2026-12-29T12:34:00Z",
}
const turn = {
  id: "a",
  text: "Python jobs",
  status: "completed",
  reply: "Development reply",
  createdAt: thread.updatedAt,
}
const mockApi = (
  respond: (method: string, url: string, body: any) => unknown,
) => {
  axios.defaults.adapter = async (config) => ({
    config,
    status: 200,
    statusText: "OK",
    headers: {},
    data: respond(
      config.method!,
      config.url!,
      config.data && JSON.parse(config.data),
    ),
  })
}

test("returns to latest saved conversation", async () => {
  mockApi((_, url) =>
    url === "/api/threads"
      ? { threads: [thread] }
      : { ...thread, turns: [turn] },
  )
  const { result } = renderHook(useChat, { wrapper })
  await waitFor(() =>
    expect(result.current.turns[0]?.reply).toBe("Development reply"),
  )
  expect(result.current.active?.id).toBe("abc")
  expect(result.current.resumeLimitMiB).toBe(5)
})

test("list and history each recover from one 503 after Retry-After: 1", async () => {
  const calls: Record<string, number[]> = {}
  axios.defaults.adapter = async (config) => {
    const url = config.url!
    const times = (calls[url] ??= [])
    times.push(Date.now())
    if (times.length === 1)
      throw new axios.AxiosError("Unavailable", "503", config, null, {
        config, status: 503, statusText: "Unavailable", data: {}, headers: { "retry-after": "1" },
      })
    return {
      config, status: 200, statusText: "OK", headers: {},
      data: url === "/api/threads" ? { threads: [thread] } : { turns: [turn] },
    }
  }
  const { result } = renderHook(useChat, { wrapper })
  await waitFor(() => expect(result.current.turns[0]?.reply).toBe(turn.reply), { timeout: 3500 })
  expect(Object.keys(calls)).toEqual(["/api/threads", "/api/threads/abc"])
  for (const times of Object.values(calls)) {
    expect(times).toHaveLength(2)
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(990)
  }
})

test.each([
  ["get", 503, "1", 2],
  ["get", 503, "60", 1],
  ["get", 429, "1", 1],
  ["get", 0, "1", 1],
  ["post", 503, "1", 1],
] as const)("chat limits attempts for %s status %i with Retry-After %s", async (method, status, delay, expected) => {
  const calls: string[] = []
  axios.defaults.adapter = async (config) => {
    if (config.method !== method)
      return { config, status: 200, statusText: "OK", headers: {}, data: { threads: [] } }
    calls.push(config.url!)
    throw new axios.AxiosError("Unavailable", "ERR_NETWORK", config, null, status ? {
      config, status, statusText: "Unavailable", data: {}, headers: { "retry-after": delay },
    } : undefined)
  }
  const { result } = renderHook(useChat, { wrapper })
  await waitFor(() => expect(result.current.error).toBe(true), { timeout: 2500 })
  expect(calls).toEqual(Array(expected).fill(method === "post" ? "/api/threads/current" : "/api/threads"))
})

test("create, switch and delete use the selected conversation", async () => {
  let threads = [thread]
  mockApi((method, url) => {
    if (method === "post") {
      threads = [{ ...thread, id: "second" }, ...threads]
      return { id: "second" }
    }
    if (method === "delete") {
      threads = threads.filter((item) => !url.endsWith("/" + item.id))
      return null
    }
    return url === "/api/threads"
      ? { threads }
      : { turns: url.endsWith("/abc") ? [turn] : [] }
  })
  const { result } = renderHook(useChat, { wrapper })
  await waitFor(() => expect(result.current.active?.id).toBe("abc"))
  await act(() => result.current.create())
  await waitFor(() => expect(result.current.active?.id).toBe("second"))
  act(() => result.current.select("abc"))
  await waitFor(() => expect(result.current.turns).toHaveLength(1))
  await act(() => result.current.remove())
  await waitFor(() => expect(result.current.active?.id).toBe("second"))
  expect(result.current.threads).toHaveLength(1)
})

test("a 503 on submission leaves the draft and waits for an explicit retry", async () => {
  const { Composer } = await import("@/features/chat/Composer")
  const { render, fireEvent } = await import("@testing-library/react")
  const calls: string[] = []
  axios.defaults.adapter = async (config) => {
    calls.push(config.url!)
    throw new axios.AxiosError("Unavailable", "503", config, null, {
      config, status: 503, statusText: "Unavailable", data: {}, headers: { "retry-after": "1" },
    })
  }
  const view = render(<Composer id="abc" disabled={false} />, { wrapper })
  const input = view.getByRole("textbox") as HTMLInputElement
  fireEvent.change(input, { target: { value: "Python jobs" } })
  fireEvent.click(view.getByRole("button", { name: "Send" }))
  await view.findByRole("alert")
  expect(calls).toEqual(["/api/threads/abc/turns"])
  expect(input.value).toBe("Python jobs")
})

test("send retries an ambiguous request with its original ID, then clears the composer", async () => {
  const calls: { requestId: string; text: string }[] = []
  mockApi((method, url, body) => {
    if (method === "post" && url === "/api/threads/abc/turns") {
      calls.push(body)
      if (calls.length === 1) throw new Error("Response lost")
      return { ...turn, requestId: body.requestId }
    }
    return { turns: calls.length > 1 ? [turn] : [] }
  })
  const { Composer } = await import("@/features/chat/Composer")
  const { render, fireEvent } = await import("@testing-library/react")
  const view = render(<Composer id="abc" disabled={false} />, { wrapper })
  const input = view.getByRole("textbox") as HTMLInputElement
  fireEvent.change(input, { target: { value: "Python jobs" } })
  fireEvent.click(view.getByRole("button", { name: "Send" }))
  await view.findByRole("alert")
  fireEvent.click(view.getByRole("button", { name: "Send" }))
  await waitFor(() => expect(calls).toHaveLength(2))
  expect(calls[0].text).toBe("Python jobs")
  expect(calls[0].requestId).toBeTruthy()
  expect(calls[1]).toEqual(calls[0])
  await waitFor(() => expect(input.value).toBe(""))
})

test("blank input never sends", async () => {
  const { useComposer } = await import("@/features/chat/use-composer")
  const { result } = renderHook(() => useComposer("abc"), { wrapper })
  expect(result.current.error).toBeFalsy()
  await act(() => result.current.submit())
  expect(result.current.error).toBe("Type a message first.")
})

test("list makes switching private conversations accessible and warns about cookie loss", async () => {
  const { ConversationList } = await import("@/features/chat/ConversationList")
  const { render, fireEvent } = await import("@testing-library/react")
  let selected = ""
  const view = render(
    <ConversationList
      threads={[thread]}
      busy={false}
      create={() => {}}
      select={(id) => {
        selected = id
      }}
    />,
  )
  fireEvent.click(view.getByRole("button", { name: /Python jobs/ }))
  expect(selected).toBe("abc")
  expect(view.getByText(/clearing cookies/i)).toBeTruthy()
})

test("transcript preserves order and identifies expired attempts", async () => {
  const { History } = await import("@/features/chat/History")
  const { render } = await import("@testing-library/react")
  const view = render(
    <History
      turns={[
        { ...turn, requestId: "1", status: "completed" },
        {
          ...turn,
          id: "b",
          requestId: "2",
          status: "expired",
          text: "Other cities?",
          reply: null,
        },
      ]}
    />,
  )
  expect(view.getByRole("log").textContent).toMatch(
    /Python jobs.*Development reply.*Other cities.*expired/i,
  )
})

test("renders a private conversation, confirms deletion, and returns to the welcome screen", async () => {
  const { default: Page } = await import("@/app/(chat)/page")
  const { render, fireEvent } = await import("@testing-library/react")
  let removed = false
  mockApi((method, url) => {
    if (method === "delete") removed = true
    if (url === "/api/threads/current") return {...thread, id: "fresh"}
    if (url.endsWith("/fresh")) return {turns: []}
    return url === "/api/threads"
      ? { threads: removed ? [] : [thread] }
      : { turns: [turn] }
  })
  const view = render(<Page />)
  await view.findByText("Development reply")
  expect(!!view.queryByText(/new chat/i)).toBe(false)
  expect(view.queryByRole("navigation")).toBeNull()
  expect(view.getByRole("heading", {name: "Alumnx Career Copilot"})).toBeTruthy()
  fireEvent.click(view.getByLabelText("Chat options"))
  fireEvent.click(view.getByRole("button", { name: "Delete chat" }))
  expect(removed).toBe(false)
  fireEvent.click(view.getByRole("button", { name: "Delete permanently" }))
  await view.findByText(/Hi! I’m your Alumnx Career Copilot/)
  expect(removed).toBe(true)
})

test("cannot send from a conversation that failed to load", async () => {
  const { default: Page } = await import("@/app/(chat)/page")
  const { render } = await import("@testing-library/react")
  mockApi((_, url) => {
    if (url === "/api/threads") return { threads: [thread] }
    throw new Error("Session expired")
  })
  const view = render(<Page />)
  await view.findByRole("alert")
  expect(
    (view.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled,
  ).toBe(true)
})

test("refreshing history keeps one transcript after a follow-up", async () => {
  const { default: Page } = await import("@/app/(chat)/page")
  const { render, fireEvent } = await import("@testing-library/react")
  const next = { ...turn, id: "followup", text: "What about Hyderabad?" }
  let sent = false
  mockApi((method, url) => {
    if (method === "post") {
      sent = true
      return next
    }
    return url === "/api/threads"
      ? { threads: [thread] }
      : { turns: sent ? [turn, next] : [turn] }
  })
  const view = render(<Page />)
  await view.findByText("Development reply")
  fireEvent.change(view.getByRole("textbox"), { target: { value: next.text } })
  fireEvent.click(view.getByRole("button", { name: "Send" }))
  await view.findByText(next.text)
  expect(view.getAllByRole("log")).toHaveLength(1)
  expect(
    view
      .getAllByRole("article")
      .filter((item) => item.textContent?.includes(turn.text)),
  ).toHaveLength(1)
})

const intake = {
  id: "first",
  turnId: turn.id,
  stage: "intake",
  attempt: 1,
  model: "Gemini fixture",
  source: "simulated",
  currency: "USD",
  priceVersion: "fictional-v1",
  inputTokens: 1400,
  outputTokens: 210,
  cost: 0.00224,
  latencyMs: 28,
  result: "success",
} as const

const routed = {
  ...turn,
  requestId: "1",
  status: "completed" as const,
  intent: "search",
  attempts: [intake],
}

test("turn shows routing and an itemized model estimate", async () => {
  const { History } = await import("@/features/chat/History")
  const { render } = await import("@testing-library/react")
  const view = render(<History turns={[routed]} />)
  const receipt = view.getByRole("article")
  expect(receipt.querySelector("summary")?.textContent).toMatch(
    /search.*Simulated.*USD \$0.00224/,
  )
  expect(receipt.textContent).toMatch(
    /intake.*Attempt 1.*Gemini fixture.*success/,
  )
  expect(receipt.textContent).toMatch(/1,400 input.*210 output.*fictional-v1/)
})

test("billed retries count once per ID and missing usage keeps totals partial", async () => {
  const { summarizeUsage } = await import("@/features/usage/summary")
  const retry = { ...intake, id: "second", attempt: 2 }
  const groups = summarizeUsage([
    { ...intake, result: "failed" },
    retry,
    retry,
    {
      ...intake,
      id: "third",
      stage: "answering",
      attempt: 3,
      inputTokens: null,
      outputTokens: null,
      cost: null,
      result: "timeout",
    },
  ])
  expect(groups).toMatchObject([
    {
      label: "Simulated",
      total: "USD $0.00448 known, 1 attempt unknown",
      tokens: "2,800 input · 420 output tokens known",
      stages: [
        { stage: "intake", total: "USD $0.00448" },
        { stage: "answering", total: "1 attempt unknown" },
      ],
    },
  ])
})

test("conversation estimates separate simulated, measured and currency totals by stage", async () => {
  const { History } = await import("@/features/chat/History")
  const { render } = await import("@testing-library/react")
  const view = render(
    <History
      turns={[
        routed,
        {
          ...routed,
          id: "b",
          requestId: "2",
          attempts: [
            { ...intake, turnId: "b", id: "retry" },
            {
              ...intake,
              turnId: "b",
              id: "measured",
              source: "measured",
              stage: "answering",
            },
            {
              ...intake,
              turnId: "b",
              id: "eur",
              currency: "EUR",
              stage: "extraction",
            },
          ],
        },
      ]}
    />,
  )
  const costs = view.getByLabelText("Conversation estimates").textContent
  expect(costs).toContain("Simulated estimate · USD $0.00448")
  expect(costs).toContain(
    "intake · 2,800 input · 420 output tokens · USD $0.00448",
  )
  expect(costs).toContain("Measured estimate · USD $0.00224")
  expect(costs).toContain("Simulated estimate · EUR 0.00224")
})

test("direct actions show their route and no model charge without implying pending work is free", async () => {
  const { History } = await import("@/features/chat/History")
  const { render } = await import("@testing-library/react")
  const direct = { ...routed, attempts: [] }
  const view = render(<History turns={[direct]} />)
  expect(view.getByRole("article").textContent).toContain(
    "search · No model calls",
  )
  expect(view.getByLabelText("Conversation estimates").textContent).toContain(
    "Conversation · No model calls",
  )
  view.rerender(
    <History turns={[{ ...direct, status: "pending", reply: null }]} />,
  )
  expect(view.queryByText(/No model calls/)).toBeNull()
})

test("unpriced categories preserve known token counts", async () => {
  const { summarizeUsage } = await import("@/features/usage/summary")
  const [summary] = summarizeUsage([
    { ...intake, cost: null, categories: { thinking: 80 } },
  ])
  expect(summary.tokens).toBe("1,400 input · 210 output tokens")
  expect(summary.total).toBe("1 attempt unknown")
})

test("an answer opens its dated, pinned excerpt and links to the official document", async () => {
  const { History } = await import("@/features/chat/History")
  const { render, fireEvent } = await import("@testing-library/react")
  const source =
    "https://docs.google.com/document/d/12lz4L7rbOod86ouZ_ir5pd_uwySbnuw6uUKwNaZcd84/edit?usp=sharing"
  const citation = {
    id: "L134",
    heading: "3. Our programs › 3.1 AI FDE Accelerator › Curriculum",
    program: "AI FDE Accelerator",
    week: 2,
    source,
    reviewed: "2026-12-29",
    revision: "50a1c1b8602f7b28",
    excerpt: "Week 2 | LangGraph",
  }
  const view = render(
    <History
      turns={[{ ...routed, reply: citation.excerpt, citations: [citation] }]}
    />,
  )
  const label = view.getByText(/§3\.1.*Week 2/)
  fireEvent.click(label)
  const panel = label.closest("details")!
  expect(panel.open).toBe(true)
  expect(panel.textContent).toContain(citation.heading)
  expect(panel.textContent).toContain(citation.excerpt)
  expect(panel.textContent).toContain("2026-12-29")
  expect(panel.textContent).toContain("50a1c1b8")
  expect(
    view.getByRole("link", { name: /official/i }).getAttribute("href"),
  ).toBe(source)
})

test("nested placement list numbers do not replace the KB section", async () => {
  const { Citation } = await import("@/features/chat/Citation")
  const { render } = await import("@testing-library/react")
  const view = render(
    <Citation
      source={{
        heading:
          "3. Our programs › 3.3 How we are different › 2. Placement support",
        week: null,
        program: null,
        reviewed: "2026-12-29",
        revision: "50a1c1b8",
        id: "L216",
        excerpt: "Personal referrals",
        source: "https://docs.google.com/",
      }}
    />,
  )
  expect(view.container.querySelector("summary")?.textContent).toContain("§3.3")
})

test("a missing lesson shows the date checked without a supporting source", async () => {
  const { History } = await import("@/features/chat/History")
  const { render } = await import("@testing-library/react")
  const view = render(
    <History
      turns={[
        {
          ...routed,
          reply: "I couldn’t find that in the Alumnx Knowledge Base.",
          examined: {
            revision: "50a1c1b8602f",
            source: "https://docs.google.com/",
            reviewed: "2026-12-29",
          },
        },
      ]}
    />,
  )
  expect(view.getByRole("article").textContent).toContain("Checked 2026-12-29")
  expect(view.queryByRole("link")).toBeNull()
})

const listing = {
  id: "4840f21c",
  title: "Associate Engineer",
  company: "Qualcomm",
  experience: "0-2 yrs",
  location: "Bengaluru, India | India",
  mode: "hybrid",
  skills: ["Python", "pytest", "LangGraph", "LangChain", "MCP"],
  method: "search_jobs_by_keyword" as const,
  url: "https://alumnx.com/jobs/4840f21c?source=chat&role=ai%20engineer#apply",
  retrievedAt: "2026-12-29T09:15:00.000Z",
}

test("reopened job results preserve portal order, facts, retrieval date and original links", async () => {
  const { History } = await import("@/features/chat/History")
  const { render } = await import("@testing-library/react")
  const other = {
    ...listing,
    id: "c84766ba",
    title: "AI Engineer",
    url: "https://alumnx.com/jobs/c84766ba",
  }
  const view = render(
    <History turns={[{ ...routed, jobs: [listing, other] }]} />,
  )
  const items = view.getAllByRole("listitem")
  expect(items).toHaveLength(2)
  expect(items[0].textContent).toContain("Associate Engineer")
  expect(items[1].textContent).toContain("AI Engineer")
  for (const fact of [
    "Qualcomm",
    "Bengaluru, India | India",
    "hybrid",
    "0-2 yrs",
    "Python, pytest, LangGraph, LangChain, MCP",
    "Alumnx Jobs",
    "29 Dec 2026",
  ]) {
    expect(items[0].textContent).toContain(fact)
  }
  expect(items[0].querySelector("time")?.dateTime).toBe(listing.retrievedAt)
  const link = view.getByRole("link", { name: /Associate Engineer/ })
  expect(link.getAttribute("href")).toBe(listing.url)
  expect(link.getAttribute("rel")).toContain("noreferrer")
})

test("untrusted links and empty results render no cards in restored history", async () => {
  const { History } = await import("@/features/chat/History")
  const { render } = await import("@testing-library/react")
  const jobs = [
    "javascript:alert(1)",
    "https://alumnx.com.evil.example/jobs/abc",
    "http://alumnx.com/jobs/abc",
  ].map((url, i) => ({ ...listing, url, id: String(i) }))
  const view = render(<History turns={[{ ...routed, jobs }]} />)
  expect(view.queryAllByRole("list").length).toBe(0)
  expect(view.queryAllByRole("link").length).toBe(0)
  view.rerender(<History turns={[{ ...routed, jobs: [jobs[0], listing] }]} />)
  expect(view.getByRole("listitem").textContent).toContain(
    "1. Associate Engineer",
  )
  view.rerender(<History turns={[{ ...routed, jobs: [] }]} />)
  expect(view.queryAllByRole("list").length).toBe(0)
})

test("job snapshots separate missing fields and unconfirmed preferences from portal facts", async () => {
  const { History } = await import("@/features/chat/History")
  const { render } = await import("@testing-library/react")
  const partial = {
    ...listing,
    company: null,
    mode: null,
    location: "India",
    experience: null,
    skills: null,
    unconfirmed: ["Bengaluru", "remote"],
  }
  const view = render(<History turns={[{ ...routed, jobs: [partial] }]} />)
  const text = view.getByRole("listitem").textContent
  expect(text).toContain("India")
  expect(text).toContain("Needs confirmation · Bengaluru, remote")
  expect(text).toContain("Not listed · company, work mode, experience, skills")
  expect(text).not.toContain("null")
})

test("résumé disclosure gates file selection without blocking keyword chat", async () => {
  const { Composer } = await import("@/features/chat/Composer")
  const { render, fireEvent } = await import("@testing-library/react")
  const view = render(<Composer id="abc" disabled={false} />, { wrapper })
  const toggle = view.getByRole("button", { name: "Attach résumé" })
  fireEvent.click(toggle)
  expect(view.getByText(/Gemini.*Alumnx Jobs/)).toBeTruthy()
  expect(view.queryByLabelText("Choose résumé")).toBeNull()
  expect((view.getByRole("textbox") as HTMLInputElement).disabled).toBe(false)
  fireEvent.click(view.getByRole("checkbox"))
  expect(view.getByLabelText("Choose résumé").hasAttribute("accept")).toBe(false)
  fireEvent.click(toggle)
  fireEvent.click(toggle)
  expect(view.queryByLabelText("Choose résumé")).toBeNull()
})

test("closing the attachment panel withdraws consent", async () => {
  const { useResume } = await import("@/features/chat/use-resume")
  const { result } = renderHook(() => useResume("abc"), { wrapper })
  act(() => result.current.toggle())
  act(() => result.current.agree())
  expect(result.current.consented).toBe(true)
  act(() => result.current.toggle())
  expect(result.current.consented).toBe(false)
})

test("one consent uploads one binary turn without filename or draft and clears file input", async () => {
  const { Composer } = await import("@/features/chat/Composer")
  const { render, fireEvent } = await import("@testing-library/react")
  const file = new File(["fictional"], "private.DOCX")
  const requests: import("axios").InternalAxiosRequestConfig[] = []
  axios.defaults.adapter = async (config) => {
    requests.push(config)
    return { config, status: 200, statusText: "OK", headers: {}, data: turn }
  }
  const view = render(<Composer id="abc" disabled={false} />, { wrapper })
  const draft = view.getByRole("textbox") as HTMLInputElement
  fireEvent.change(draft, { target: { value: "Python jobs" } })
  fireEvent.click(view.getByRole("button", { name: "Attach résumé" }))
  fireEvent.click(view.getByRole("checkbox"))
  fireEvent.change(view.getByLabelText("Choose résumé"), {
    target: { files: [file] },
  })
  await waitFor(() => expect(requests).toHaveLength(1))
  const [request] = requests
  expect(request.url).toBe("/api/threads/abc/turns")
  expect(request.data).toBe(file)
  expect(request.headers.get("X-Resume-Consent")).toBe("true")
  expect(request.headers.get("X-Resume-Type")).toBe("docx")
  expect(request.headers.get("X-Request-Id")).toBeTruthy()
  expect(request.headers.get("Content-Type")).toBe("application/octet-stream")
  expect(JSON.stringify(request.headers)).not.toContain("private")
  await waitFor(() => expect(view.queryByLabelText("Choose résumé")).toBeNull())
  expect(draft.value).toBe("Python jobs")
})

for (const limit of [4, 5] as const) {
  test(`chat enforces the advertised ${limit} MiB limit and explains an upstream 413`, async () => {
    const { default: Page } = await import("@/app/(chat)/page")
    const { render, fireEvent } = await import("@testing-library/react")
    const bytes = limit * 1024 * 1024
    let uploads = 0
    axios.defaults.adapter = async (config) => {
      if (config.method === "post") {
        uploads++
        throw new axios.AxiosError("Too large", "413", config, null, {
          config, status: 413, statusText: "Too large", data: "FUNCTION_PAYLOAD_TOO_LARGE", headers: {},
        })
      }
      const list = config.url === "/api/threads"
      return {
        config, status: 200, statusText: "OK",
        headers: list ? { "x-resume-max-bytes": String(bytes) } : {},
        data: list ? { threads: [thread] } : { turns: [] },
      }
    }
    const view = render(<Page />)
    const button = await view.findByRole("button", { name: "Attach résumé" })
    await waitFor(() => expect(button.matches(":disabled")).toBe(false))
    const pick = (size: number) => {
      fireEvent.click(button)
      expect(view.getByText(/Choose a fictional résumé/).textContent).toContain(`${limit} MiB`)
      fireEvent.click(view.getByRole("checkbox"))
      fireEvent.change(view.getByLabelText("Choose résumé"), {
        target: { files: [new File([new Uint8Array(size)], "sample.pdf")] },
      })
    }
    pick(bytes + 1)
    expect((await view.findByRole("alert")).textContent).toContain(`${limit} MiB`)
    expect(uploads).toBe(0)
    pick(bytes)
    expect((await view.findByRole("alert")).textContent).toMatch(/too large.*smaller/i)
    expect(uploads).toBe(1)
    expect(view.queryByRole("checkbox")).toBeNull()
  })
}

test("rejects oversized and unsupported files locally, resets consent after failed extraction", async () => {
  const { Composer } = await import("@/features/chat/Composer")
  const { render, fireEvent } = await import("@testing-library/react")
  let requests = 0
  axios.defaults.adapter = async (config) => {
    requests++
    return {
      config,
      status: 200,
      statusText: "OK",
      headers: {},
      data: { ...turn, status: "failed" },
    }
  }
  const view = render(<Composer id="abc" disabled={false} />, { wrapper })
  const pick = (file: File) => {
    fireEvent.click(view.getByRole("button", { name: "Attach résumé" }))
    fireEvent.click(view.getByRole("checkbox"))
    fireEvent.change(view.getByLabelText("Choose résumé"), {
      target: { files: [file] },
    })
  }
  pick(new File([new Uint8Array(5242881)], "large.pdf"))
  expect((await view.findByRole("alert")).textContent).toMatch(/5 MiB/)
  pick(new File(["fake"], "fake.docm"))
  expect((await view.findByRole("alert")).textContent).toMatch(/résumé.*PDF/)
  expect(view.queryByRole("checkbox")).toBeNull()
  expect((view.getByRole("textbox") as HTMLInputElement).disabled).toBe(false)
  expect(requests).toBe(0)
  pick(new File(["corrupt"], "corrupt.pdf"))
  expect((await view.findByRole("alert")).textContent).toMatch(/unlocked/)
  expect(requests).toBe(1)
  expect(view.queryByLabelText("Choose résumé")).toBeNull()
})

test("a rejected attachment ends only the upload and leaves the message draft untouched", async () => {
  const { Composer } = await import("@/features/chat/Composer")
  const { render, fireEvent } = await import("@testing-library/react")
  const requests: unknown[] = []
  axios.defaults.adapter = async (config) => {
    requests.push(config.data)
    throw new axios.AxiosError("Unsupported", "415", config, null, {
      config, status: 415, statusText: "Unsupported", data: {}, headers: {},
    })
  }
  const view = render(<Composer id="abc" disabled={false} />, { wrapper })
  const draft = view.getByRole("textbox") as HTMLInputElement
  fireEvent.change(draft, { target: { value: "Jobs in Hyderabad" } })
  const file = new File(["not a PDF"], "image.pdf")
  fireEvent.click(view.getByRole("button", { name: "Attach résumé" }))
  fireEvent.click(view.getByRole("checkbox"))
  fireEvent.change(view.getByLabelText("Choose résumé"), {
    target: { files: [file] },
  })
  expect((await view.findByRole("alert")).textContent).toMatch(/résumé.*PDF/)
  expect(view.queryByRole("checkbox")).toBeNull()
  expect(requests).toEqual([file])
  expect(draft.value).toBe("Jobs in Hyderabad")
  fireEvent.click(view.getByRole("button", { name: "Dismiss attachment message" }))
  expect(view.queryByRole("alert")).toBeNull()
  expect((view.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(false)
})

test("restored profile highlights only the focused or tapped source and shows unknown facts", async () => {
  const { History } = await import("@/features/chat/History")
  const { render, fireEvent } = await import("@testing-library/react")
  const profile = {
    revision: 2,
    skills: [
      { value: "Python", excerpt: "Built with Python", start: 11, end: 17 },
    ],
    qualifications: [],
    experienceMonths: 18,
    experience: [
      {
        value: "2023-01 – 2024-06",
        excerpt: "Jan 2023 to Jun 2024",
        start: 0,
        end: 20,
        startMonth: "2023-01",
        endMonth: "2024-06",
      },
    ],
  }
  const view = render(
    <History turns={[{ ...routed, intent: "profile", profile }]} />,
  )
  expect(view.getByText(/revision 2/i)).toBeTruthy()
  expect(view.getByText(/18 months/)).toBeTruthy()
  expect(view.getByText(/Unknown/)).toBeTruthy()
  fireEvent.focus(view.getByRole("button", { name: "Python" }))
  expect(view.container.querySelector("mark")?.textContent).toBe("Python")
  expect(view.getByRole("log").textContent).toContain("Built with Python")
  fireEvent.click(view.getByRole("button", { name: "2023-01 – 2024-06" }))
  expect(view.container.querySelectorAll("mark")).toHaveLength(1)
  expect(view.container.querySelector("mark")?.textContent).toBe(
    "Jan 2023 to Jun 2024",
  )
})

test("absent experience stays unknown even with supported skills", async () => {
  const { useEvidence } = await import("@/features/chat/use-evidence")
  const { result } = renderHook(() =>
    useEvidence({
      skills: [{ value: "SQL", excerpt: "SQL", start: 0, end: 3 }],
      qualifications: [],
      experience: [],
      experienceMonths: null,
    }),
  )
  expect(result.current.groups[2]).toEqual({ title: "Experience", facts: [] })
})

test("failed upload receipts offer a file-specific recovery after reopening", async () => {
  const { History } = await import("@/features/chat/History")
  const { render } = await import("@testing-library/react")
  const view = render(
    <History
      turns={[
        {
          ...routed,
          text: "Résumé upload",
          intent: "profile",
          status: "failed",
          reply: null,
        },
      ]}
    />,
  )
  expect(view.getByRole("log").textContent).toContain("Choose an unlocked")
})

test("in-flight upload shows progress and blocks message dispatch until the reader responds", async () => {
  const { Composer } = await import("@/features/chat/Composer")
  const { render, fireEvent } = await import("@testing-library/react")
  const release = Promise.withResolvers<void>()
  let requests = 0
  axios.defaults.adapter = async (config) => {
    requests++
    await release.promise
    throw new axios.AxiosError("Busy", "429", config, null, {
      config,
      status: 429,
      statusText: "Busy",
      data: {},
      headers: {},
    })
  }
  const view = render(<Composer id="abc" disabled={false} />, { wrapper })
  fireEvent.change(view.getByRole("textbox"), {
    target: { value: "Find Python jobs" },
  })
  fireEvent.click(view.getByRole("button", { name: "Attach résumé" }))
  fireEvent.click(view.getByRole("checkbox"))
  fireEvent.change(view.getByLabelText("Choose résumé"), {
    target: { files: [new File(["demo"], "test.doc")] },
  })
  expect(view.getByRole("status").textContent).toMatch(/Reading/)
  fireEvent.submit(view.container.querySelector("form")!)
  await act(async () => release.resolve())
  expect((await view.findByRole("alert")).textContent).toMatch(/busy/)
  expect(requests).toBe(1)
  expect(
    (view.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled,
  ).toBe(false)
})

test("shortlist opens exact résumé evidence and keeps near misses out of job links", async () => {
  const { History } = await import("@/features/chat/History")
  const { render, fireEvent } = await import("@testing-library/react")
  const job = {
    ...listing,
    checks: ["Pass · Bengaluru"],
    concerns: ["Unverified · pytest"],
    reasons: [
      {
        field: "skills" as const,
        value: "Python",
        fact: { value: "Python", excerpt: "Built Python", start: 6, end: 12 },
      },
    ],
  }
  const snapshot = {
    revision: 2,
    retrievedAt: listing.retrievedAt,
    coverage: "Both",
    remaining: [],
    uncertain: [
      { ...job, id: "other", title: "AI Engineer", concerns: ["Confirm city"] },
    ],
    excluded: [],
  }
  const view = render(
    <History turns={[{ ...routed, jobs: [job], snapshot }]} />,
  )
  expect(view.getByText("Why it fits")).toBeTruthy()
  expect(view.getByText("The catch")).toBeTruthy()
  expect(view.getAllByRole("link")).toHaveLength(1)
  const button = view.getByRole("button", { name: /Python/ })
  fireEvent.focus(button)
  expect(view.getByRole("status").textContent).toContain("Built Python")
  expect(view.getByRole("status").querySelector("mark")?.textContent).toBe(
    "Python",
  )
  expect(
    view.getByText("Why were others left out?").closest("details")?.open,
  ).toBe(false)
  expect(view.getByText(/Confirm city/)).toBeTruthy()
})

test("a preview keeps changes visible and separates unconfirmed jobs from exclusions", async () => {
  const { History } = await import("@/features/chat/History")
  const { render } = await import("@testing-library/react")
  const comparison = {
    before: "Bengaluru",
    after: "Bengaluru or Hyderabad",
    added: ["DataBeat · Hyderabad is included"],
    removed: ["Remote engineer · office only"],
    blocked: ["Senior engineer · needs seven years"],
    unresolved: ["AI Developer · city unspecified"],
  }
  const view = render(
    <History turns={[{ ...routed, comparison, jobs: [listing] }]} />,
  )
  expect(view.getByText("Before").nextElementSibling?.textContent).toBe(
    comparison.before,
  )
  expect(view.getByText("After").nextElementSibling?.textContent).toBe(
    comparison.after,
  )
  expect(view.getByText(comparison.added[0]).closest("details")).toBeNull()
  expect(view.getByText(comparison.removed[0]).closest("details")).toBeNull()
  const hidden = view.getByText(comparison.blocked[0]).closest("details")
  expect(hidden?.open).toBe(false)
  expect(hidden?.textContent).toContain("Still blocked")
  expect(
    view.getByText(comparison.unresolved[0]).closest("details")?.textContent,
  ).toContain("Needs confirmation")
  expect(view.getByRole("link").getAttribute("href")).toBe(listing.url)
})

test("original and local turns show the age and exact retrieval time of saved jobs", async () => {
  const { History } = await import("@/features/chat/History")
  const { render } = await import("@testing-library/react")
  const retrievedAt = new Date(Date.now() - 3 * 3600000).toISOString()
  const snapshot = {
    revision: 3,
    retrievedAt,
    coverage: "Both",
    remaining: [],
    uncertain: [],
    excluded: [],
  }
  const view = render(
    <History
      turns={[
        { ...routed, jobs: [], snapshot },
        { ...routed, id: "local", intent: "explain", retrievedAt },
      ]}
    />,
  )
  expect(view.getAllByText(/3 hours ago/)).toHaveLength(2)
  expect(
    view.container.querySelectorAll('time[datetime="' + retrievedAt + '"]'),
  ).toHaveLength(2)
  expect(view.getByText(/Profile revision 3/)).toBeTruthy()
})

test("selection follows the portal ID when a preview reorders or removes the job", async () => {
  const { History } = await import("@/features/chat/History")
  const { render } = await import("@testing-library/react")
  const other = {
    ...listing,
    id: "other",
    company: "DataBeat",
    url: "https://alumnx.com/jobs/other",
  }
  const selected = { ...routed, preferences: { selectedId: listing.id } }
  const view = render(
    <History turns={[{ ...selected, jobs: [listing, other] }]} />,
  )
  expect(view.getByText("Selected").closest("li")?.textContent).toContain(
    "Qualcomm",
  )
  view.rerender(<History turns={[{ ...selected, jobs: [other, listing] }]} />)
  expect(view.getAllByRole("listitem")[1].getAttribute("aria-current")).toBe(
    "true",
  )
  view.rerender(<History turns={[{ ...selected, jobs: [other] }]} />)
  expect(view.queryByText("Selected")).toBeNull()
})

test("an empty guest opens their ongoing chat automatically without a new chat action", async () => {
  const opens: string[] = []
  mockApi((method, url) => {
    if (method === "post") {
      opens.push(url)
      return thread
    }
    return url === "/api/threads" ? { threads: [] } : { turns: [turn] }
  })
  const { result } = renderHook(useChat, { wrapper })
  await waitFor(() => expect(result.current.busy).toBe(false))
  expect(opens).toEqual(["/api/threads/current"])
  expect(result.current.active).toEqual(thread)
  await waitFor(() => expect(result.current.turns[0]?.reply).toBe(turn.reply))
})

const gapJob = { ...listing, reasons: [], checks: [], concerns: [] }
const secondJob = {
  ...gapJob,
  company: "DataBeat",
  title: "AI Automation Engineer",
  id: "7896e8d9",
  url: "https://alumnx.com/jobs/7896e8d9",
  skills: ["Python", "SQL"],
  requiredSkills: ["LangGraph"],
}

test("a shared gap opens both original fields, separates requirements from mentions and keeps the lesson accessible", async () => {
  const { History } = await import("@/features/chat/History")
  const { render, fireEvent } = await import("@testing-library/react")
  const gapReport = {
    revision: 2,
    jobs: [gapJob, secondJob],
    gaps: [
      { skill: "LangGraph", required: [secondJob.id], mentioned: [gapJob.id] },
    ],
    matched: [],
    unknown: [],
  }
  const lesson = {
    id: "L134",
    heading: "3. Our programs › 3.1 AI FDE Accelerator › Curriculum",
    program: "AI FDE Accelerator",
    week: 2,
    source:
      "https://docs.google.com/document/d/12lz4L7rbOod86ouZ_ir5pd_uwySbnuw6uUKwNaZcd84/edit?usp=sharing",
    reviewed: "2026-12-29",
    revision: "50a1c1b8602f7b28",
    excerpt: "Week 2 | LangGraph",
  }
  const view = render(
    <History
      turns={[
        {
          ...routed,
          gapReport,
          retrievedAt: gapJob.retrievedAt,
          citations: [lesson],
        },
      ]}
    />,
  )
  expect(view.getByText(/Profile revision 2/)).toBeTruthy()
  expect(view.getByText(/Unverified in your résumé/)).toBeTruthy()
  const gap = view.getByText("LangGraph").closest("summary")!
  expect(gap.textContent).toContain("2 of 2")
  expect(gap.textContent).toContain("1 required")
  expect(gap.textContent).toContain("1 mentioned")
  fireEvent.click(gap)
  expect(gap.closest("details")?.open).toBe(true)
  expect(
    view.getByText(/Mentioned · Python, pytest, LangGraph, LangChain, MCP/),
  ).toBeTruthy()
  expect(view.getByText("Required · LangGraph")).toBeTruthy()
  for (const job of gapReport.jobs)
    expect(
      view
        .getByRole("link", { name: new RegExp(job.company) })
        .getAttribute("href"),
    ).toBe(job.url)
  fireEvent.click(view.getByText(/§3\.1.*Week 2/))
  expect(view.getByText(lesson.excerpt).closest("details")?.open).toBe(true)
})

test("matched résumé spans and unknown job fields stay scoped to the displayed chat", async () => {
  const { History } = await import("@/features/chat/History")
  const { render, fireEvent } = await import("@testing-library/react")
  const sparse = {
    ...secondJob,
    requiredSkills: null,
    skills: null,
    url: "javascript:alert(1)",
  }
  const gapReport = {
    revision: 2,
    jobs: [gapJob, sparse],
    gaps: [],
    matched: [
      { value: "Python", excerpt: "Built Python tools", start: 6, end: 12 },
    ],
    unknown: [sparse.id],
  }
  const answered = { ...routed, gapReport, retrievedAt: gapJob.retrievedAt }
  const view = render(<History turns={[answered]} />)
  expect(view.queryByText(/Unverified in your résumé/)).toBeNull()
  expect(
    view.getByText(/Skill list unknown/).parentElement?.textContent,
  ).toContain("DataBeat")
  expect(view.queryByRole("link", { name: /DataBeat/ })).toBeNull()
  fireEvent.click(view.getByText(/Résumé evidence/))
  const excerpt = view.getByText("Python")
  expect(excerpt.closest("details")?.open).toBe(true)
  expect(excerpt.tagName).toBe("MARK")
  expect(excerpt.parentElement?.textContent).toBe("Built Python tools")
  view.rerender(
    <History
      turns={[{ ...routed, id: "another", reply: "Other conversation" }]}
    />,
  )
  expect(view.queryByText(/DataBeat|Résumé evidence|Python tools/)).toBeNull()
  view.rerender(<History turns={[answered]} />)
  expect(view.getByText(/Résumé evidence/).closest("details")?.open).toBe(false)
})

test("a fully documented selection still opens the original listing and exact field", async () => {
  const { History } = await import("@/features/chat/History")
  const { render, fireEvent } = await import("@testing-library/react")
  const gapReport = {
    revision: 2,
    jobs: [{ ...gapJob, skills: ["Python"] }],
    gaps: [],
    matched: [
      { value: "Python", excerpt: "Built Python tools", start: 6, end: 12 },
    ],
    unknown: [],
  }
  const view = render(
    <History
      turns={[{ ...routed, gapReport, retrievedAt: gapJob.retrievedAt }]}
    />,
  )
  fireEvent.click(view.getByText(/Résumé evidence/))
  expect(view.getByText("Mentioned · Python")).toBeTruthy()
  expect(
    view.getByRole("link", { name: /Qualcomm/ }).getAttribute("href"),
  ).toBe(gapJob.url)
})

test("editable response ratings target the displayed turn and restore from history", async () => {
  const { default: Page } = await import("@/app/(chat)/page")
  const { render, fireEvent } = await import("@testing-library/react")
  let rating: string | undefined
  const writes: unknown[] = []
  mockApi((method,url,body)=>{
    if(method==="post"){
      writes.push([url,body])
      rating=body.rating
      return {rating}
    }
    return url==="/api/threads"?{threads:[thread]}:{turns:[{...turn,rating}]}
  })
  const view=render(<Page/>)
  await view.findByText("Development reply")
  for (const label of ["Happy","Not happy"]) {
    const button=view.getByRole("button",{name:label})
    fireEvent.click(button)
    await waitFor(()=>expect(button.getAttribute("aria-pressed")).toBe("true"))
  }
  expect(writes).toEqual(["happy","unhappy"].map(rating=>["/api/threads/abc/feedback",{turnId:turn.id,rating}]))
  expect(view.getByRole("button",{name:"Happy"}).getAttribute("aria-pressed")).toBe("false")
})

test("model capacity guidance is consistent after upload and when reopening history", async () => {
  const { Composer } = await import("@/features/chat/Composer")
  const { History } = await import("@/features/chat/History")
  const { render, fireEvent } = await import("@testing-library/react")
  const failed = {
    ...routed,
    text: "Résumé upload",
    status: "failed" as const,
    intent: "profile",
    reply: null,
    uploadIssue: "capacity" as const,
  }
  axios.defaults.adapter = async (config) => ({
    config, status: 200, statusText: "OK", headers: {}, data: failed,
  })
  const view = render(<Composer id="abc" disabled={false} />, { wrapper })
  fireEvent.click(view.getByRole("button", { name: "Attach résumé" }))
  fireEvent.click(view.getByRole("checkbox"))
  fireEvent.change(view.getByLabelText("Choose résumé"), {
    target: { files: [new File(["fixture"], "resume.pdf")] },
  })
  const message = (await view.findByRole("alert")).textContent!
  expect(message).toMatch(/capacity.*try again later/i)
  expect(message).not.toMatch(/unlocked|unreadable/)
  view.unmount()
  const history = render(<History turns={[failed]} />)
  expect(history.getByRole("log").textContent).toContain(message)
})

test("program fees and weekly lesson rows read as chat answers and preserve exact source text", async () => {
  const { History } = await import("@/features/chat/History")
  const { render } = await import("@testing-library/react")
  const price="Program | Who it is for | Fee (per participant)\nStandard | Engineers | ₹20,060 incl. GST"
  const week="Week | Theme and dates | Daily topics (Mon to Fri) | Weekly project and Saturday\nWeek 2 | Agents | • Intro • Frameworks | LangGraph | Pet Store"
  const citations=[price,week].map((excerpt,i)=>({
    id:"L"+i,reviewed:"2026-12-29",revision:"pinned",heading:"3.1 Programs",week:i?2:null,
    program:"AI FDE Accelerator",source:"https://docs.google.com/",excerpt,
  }))
  const view=render(<History turns={[{...routed,intent:"program",reply:price+"\n\n"+week,citations}]}/>)
  expect(view.getByText("₹20,060 incl. GST").tagName).toBe("STRONG")
  expect(view.getByText("Frameworks · LangGraph").tagName).toBe("LI")
  expect(Array.from(view.container.querySelectorAll("blockquote"),b=>b.textContent)).toEqual([price,week])
})

test("the cost display refreshes after the vote window then stops for settled replies",async()=>{
  const {refreshInterval}=await import("@/features/chat/use-chat")
  const now=Date.now()
  const recent={...turn,status:"completed" as const,requestId:"test",createdAt:new Date(now).toISOString()}
  expect(refreshInterval([recent],now)).toBe(46000)
  expect(refreshInterval([recent],now+50000)).toBe(15000)
  expect(refreshInterval([{...recent,status:"pending"}],now)).toBe(1200)
  expect(refreshInterval([{...recent,rating:"neutral"}],now)).toBeFalse()
  expect(refreshInterval([{...recent,attempts:[{...intake,stage:"sentiment"}]}],now)).toBeFalse()
  expect(refreshInterval([recent],now+180000)).toBeFalse()
})

test("Escape closes attachment consent, returns focus, and tabbing out withdraws consent", async () => {
  const { Composer } = await import("@/features/chat/Composer")
  const { render, fireEvent } = await import("@testing-library/react")
  const view = render(<Composer id="abc" disabled={false} />, { wrapper })
  const trigger = view.getByRole("button", { name: "Attach résumé" })
  fireEvent.click(trigger)
  const check = view.getByRole("checkbox")
  check.focus()
  fireEvent.click(check)
  fireEvent.keyDown(check, { key: "Escape" })
  expect(trigger.getAttribute("aria-expanded")).toBe("false")
  expect(document.activeElement === trigger).toBe(true)
  fireEvent.click(trigger)
  expect(!!view.queryByLabelText("Choose résumé")).toBe(false)
  const reopened = view.getByRole("checkbox")
  reopened.focus()
  fireEvent.click(reopened)
  act(() => view.getByRole("textbox").focus())
  expect(trigger.getAttribute("aria-expanded")).toBe("false")
  expect(!!view.queryByLabelText("Choose résumé")).toBe(false)
})

test("Escape cancels a pending delete and restores focus to Chat options", async () => {
  const { default: Page } = await import("@/app/(chat)/page")
  const { render, fireEvent } = await import("@testing-library/react")
  mockApi((_, url) => url === "/api/threads" ? { threads: [thread] } : { turns: [turn] })
  const view = render(<Page />)
  await view.findByText("Development reply")
  const trigger = view.getByLabelText("Chat options")
  fireEvent.click(trigger)
  fireEvent.click(view.getByRole("button", { name: "Delete chat" }))
  const cancel = view.getByRole("button", { name: "Cancel" })
  expect(document.activeElement === cancel).toBe(true)
  fireEvent.keyDown(cancel, { key: "Escape" })
  expect(trigger.closest("details")?.open).toBe(false)
  expect(document.activeElement === trigger).toBe(true)
  fireEvent.click(trigger)
  expect(!!view.queryByText("Delete permanently")).toBe(false)
  expect(!!view.getByRole("button", { name: "Delete chat" })).toBe(true)
})

test("keyboard skip link reaches the composer, history scrolls and input errors are associated", async () => {
  const { default: Page } = await import("@/app/(chat)/page")
  const { render, fireEvent } = await import("@testing-library/react")
  mockApi((_, url) => url === "/api/threads" ? { threads: [thread] } : { turns: [turn] })
  const view = render(<Page />)
  await view.findByText("Development reply")
  const message = view.getByRole("textbox")
  expect(view.getByRole("log").tabIndex).toBe(0)
  expect(view.getByRole("link", { name: "Skip to message" }).getAttribute("href")).toBe("#" + message.id)
  expect(message.id).toBeTruthy()
  fireEvent.submit(message.closest("form")!)
  const alert = await view.findByRole("alert")
  expect(message.getAttribute("aria-invalid")).toBe("true")
  expect(message.getAttribute("aria-describedby")).toBe(alert.id)
  expect(alert.id).toBeTruthy()
})

const programTurn = (...excerpts: string[]) => ({
  ...routed,
  intent: "program",
  reply: excerpts.join("\n\n"),
  citations: excerpts.map((excerpt, i) => ({
    id: "L" + i,
    reviewed: "2026-12-29",
    revision: "pinned",
    heading: "3. Our programs › 3.1 AI FDE Accelerator › The two plans",
    program: "AI FDE Accelerator",
    week: null,
    source: "https://docs.google.com/",
    excerpt,
  })),
})

test("compare both plans by name without losing which offer each value belongs to", async () => {
  const { ProgramReply } = await import("@/features/chat/ProgramReply")
  const { render } = await import("@testing-library/react")
  const body =
    "| Standard (₹20,060 incl. GST) | With Placement Support (₹25,000 incl. GST)\nPlacement training and mock interviews | No | Yes"
  const view = render(<ProgramReply turn={programTurn(body)} />)
  expect(view.getByText("Placement training and mock interviews")).toBeTruthy()
  expect(view.getByText(/Standard/).nextElementSibling?.textContent).toBe("No")
  expect(
    view.getByText(/With Placement Support/).nextElementSibling?.textContent,
  ).toBe("Yes")
  expect(view.container.textContent).not.toContain("|")
  view.rerender(
    <ProgramReply
      turn={{ ...programTurn(body), reply: "A shorter approved answer." }}
    />,
  )
  expect(view.container.textContent).toBe("A shorter approved answer.")
})

test("individual KB rows stay readable alongside a shortened answer and the untouched sources", async () => {
  const { History } = await import("@/features/chat/History")
  const { render } = await import("@testing-library/react")
  const rows = [
    "When | What happens\nSaturday, 11 AM to 4 PM IST | Project session.",
    "Stage | Focus\nStudents and freshers | Strong programming and fundamentals.",
    "Role | Main focus | Typical tools\nML engineer | Trains models. | PyTorch / TensorFlow",
    "# | Project | Domain\n4 | Capacitor label checking | Computer vision",
    "Website | alumnx.com\nEmail | support@alumnx.com",
    "Key ingredients |\nTechnology | Document ingestion and chunking.",
    "Step | What happens\n2. Join the community | Get updates.",
    "Rank | What you get\nTop 10 | Interview calls.",
    "18 Jan to 26 Feb 2027 | 9 to 10 PM IST | Saturdays",
    "A learner\n“An exact testimonial.”",
    "* Curriculum highlights. Full sentence.",
    "Career guidance. Another sentence.",
  ]
  const original = programTurn(...rows)
  const view = render(
    <History
      turns={[
        {
          ...original,
          reply: original.reply.replace(" Another sentence.", ""),
        },
      ]}
    />,
  )
  const visible = view.container
    .querySelector(".incoming")!
    .cloneNode(true) as HTMLElement
  visible.querySelectorAll("details").forEach((element) => element.remove())
  expect(visible.textContent).not.toMatch(/\||\* |Another sentence/)
  for (const fact of [
    "Saturday, 11 AM to 4 PM IST",
    "Students and freshers",
    "ML engineer",
    "PyTorch / TensorFlow",
    "Capacitor label checking",
    "support@alumnx.com",
    "Technology",
    "2. Join the community",
    "Interview calls.",
    "9 to 10 PM IST",
    "An exact testimonial.",
    "Curriculum highlights.",
  ])
    expect(visible.textContent).toContain(fact)
  expect(visible.querySelectorAll("a")).toHaveLength(0)
  expect(
    Array.from(
      view.container.querySelectorAll("details blockquote"),
      (b) => b.textContent,
    ),
  ).toEqual(rows)
})

test("multiple citations in the same KB section have distinct keyboard disclosure labels", async () => {
  const { History } = await import("@/features/chat/History")
  const { render } = await import("@testing-library/react")
  const view = render(
    <History turns={[programTurn("First excerpt.", "Second excerpt.")]} />,
  )
  const titles = Array.from(
    view.container.querySelectorAll("summary"),
    (summary) => summary.textContent,
  ).filter((text) => text?.includes("§3.1"))
  expect(titles).toEqual(["Source 1 · §3.1", "Source 2 · §3.1"])
})

test("draft suggestions never overwrite a message and follow the latest cited program evidence", async () => {
  const { useComposer } = await import("@/features/chat/use-composer")
  const { result, rerender } = renderHook(
    ({ latest }: { latest?: import("@/features/chat/use-chat").Turn }) =>
      useComposer("abc", false, latest),
    {
      wrapper,
      initialProps: { latest: undefined } as {
        latest?: import("@/features/chat/use-chat").Turn
      },
    },
  )
  expect(result.current.suggestions).toEqual([
    "What is an FDE?",
    "What programs do you offer?",
    "Find Python jobs",
  ])
  rerender({ latest: programTurn("Our AI FDE Accelerator has two plans.") })
  expect(result.current.suggestions).toEqual([
    "What does the Standard plan cost?",
  ])
  rerender({
    latest: programTurn("AI FDE Accelerator (Standard) | ₹20,060 incl. GST"),
  })
  expect(result.current.suggestions).toEqual(["And with placement support?"])
  rerender({ latest: programTurn("Week 2 | LangGraph") })
  expect(result.current.suggestions).toEqual(["And MCP?"])
  rerender({
    latest: { ...programTurn("Week 2 | LangGraph"), intent: "search" },
  })
  expect(result.current.suggestions).toEqual([])
  rerender({ latest: { ...programTurn("Week 2 | LangGraph"), citations: [] } })
  expect(result.current.suggestions).toEqual([])
})

test("completed receipts suggest only supported next steps in the current chat", async () => {
  const { useComposer } = await import("@/features/chat/use-composer")
  const { result, rerender } = renderHook(
    (latest: import("@/features/chat/use-chat").Turn) => useComposer("abc", false, latest),
    { wrapper, initialProps: routed as import("@/features/chat/use-chat").Turn },
  )
  const profile = {
    revision: 1, experienceMonths: null, experience: [], qualifications: [],
    skills: [{ value: "Java", excerpt: "Built Java", start: 6, end: 10 }],
  }
  const upload = { ...routed, intent: "profile", profile }
  rerender(upload)
  expect(result.current.suggestions).toEqual(["Find Java jobs"])
  rerender({ ...upload, status: "failed" })
  expect(result.current.suggestions).toEqual([])
  const snapshot = {
    revision: 1, retrievedAt: listing.retrievedAt, coverage: "Both",
    excluded: [], remaining: [], uncertain: [],
  }
  rerender({ ...routed, jobs: [listing] })
  expect(result.current.suggestions).toEqual([])
  rerender({ ...routed, snapshot, jobs: [gapJob] })
  expect(result.current.suggestions).toEqual(["What skills am I missing?"])
  rerender({ ...routed, snapshot, jobs: [] })
  expect(result.current.suggestions).toEqual(["Refresh jobs"])
  const gapReport = {
    revision: 1, jobs: [gapJob], matched: [], unknown: [],
    gaps: [{ skill: "pytest", required: [], mentioned: [gapJob.id] }],
  }
  const learning = { ...routed, intent: "learning", gapReport }
  rerender(learning)
  expect(result.current.suggestions).toEqual(["Does Alumnx teach them?"])
  const missing = { ...learning, knowledgeStatus: "missing" }
  rerender(missing)
  expect(result.current.suggestions).toEqual([])
  rerender({ ...learning, gapReport: { ...gapReport, gaps: [] } })
  expect(result.current.suggestions).toEqual([])
})

test("preview and undo suggestions are editable drafts, never automatic preference changes", async () => {
  const { Composer } = await import("@/features/chat/Composer")
  const { render, fireEvent } = await import("@testing-library/react")
  const sent: string[] = []
  mockApi((_, url, body) => {
    sent.push(body.text)
    return turn
  })
  const comparison = {
    before: "Python · Bengaluru", after: "Python · Bengaluru or Hyderabad",
    added: [], removed: [], blocked: [], unresolved: [],
  }
  const confirmed = { keyword: "Python", city: "Bengaluru", mode: null }
  const proposed = { ...confirmed, city: "Bengaluru or Hyderabad" }
  const preferences = { selectedId: listing.id, snapshotId: "saved", revision: 1, confirmed }
  const receipt = { ...routed, intent: "refine", comparison, jobs: [gapJob] }
  const preview = { ...receipt, preferences: { ...preferences, proposed } }
  const applied = { ...receipt, preferences: { ...preferences, confirmed: proposed, undo: confirmed } }
  const view = render(<Composer id="abc" disabled={false} latest={preview} />, { wrapper })
  const field = view.getByRole("textbox") as HTMLInputElement
  await act(async () => {
    fireEvent.click(view.getByRole("button", { name: "Apply that change" }))
  })
  expect(field.value).toBe("Apply that change")
  fireEvent.change(field, { target: { value: "Show me what changed" } })
  view.rerender(<Composer id="abc" disabled={false} latest={applied} />)
  expect(field.value).toBe("Show me what changed")
  expect(view.queryByRole("group", { name: "Suggested questions" })).toBeNull()
  fireEvent.change(field, { target: { value: "" } })
  await act(async () => {
    fireEvent.click(view.getByRole("button", { name: "Undo that change" }))
  })
  expect(field.value).toBe("Undo that change")
  expect(sent).toEqual([])
})

test("the first suggested question is a focused editable draft with no network side effect", async () => {
  const { Composer } = await import("@/features/chat/Composer")
  const { render, fireEvent } = await import("@testing-library/react")
  const sent: string[] = []
  mockApi((_, url, body) => {
    sent.push(body.text)
    return turn
  })
  const view = render(<Composer id="abc" disabled={false} />, { wrapper })
  const field = view.getByRole("textbox") as HTMLInputElement
  const options = () =>
    view.queryByRole("group", { name: "Suggested questions" })
  expect(options()).toBeTruthy()
  fireEvent.click(view.getByRole("button", { name: "What is an FDE?" }))
  expect(field.value).toBe("What is an FDE?")
  await waitFor(() => expect(document.activeElement === field).toBeTrue())
  expect(options()).toBeNull()
  expect(sent).toEqual([])
  fireEvent.change(field, { target: { value: "What does an FDE do?" } })
  fireEvent.click(view.getByRole("button", { name: "Send" }))
  await waitFor(() => expect(sent).toEqual(["What does an FDE do?"]))
})

test("returning to an existing conversation offers only its relevant follow-up", async () => {
  const { default: Page } = await import("@/app/(chat)/page")
  const { render } = await import("@testing-library/react")
  mockApi((_, url) =>
    url === "/api/threads"
      ? { threads: [thread] }
      : { turns: [programTurn("Week 2 | LangGraph")] },
  )
  const view = render(<Page />)
  expect(await view.findByRole("button", { name: "And MCP?" })).toBeTruthy()
  expect(view.queryByRole("button", { name: "What is an FDE?" })).toBeNull()
})

test("long replies open at their start and background receipts preserve the reading position", async () => {
  const { History } = await import("@/features/chat/History")
  const { render } = await import("@testing-library/react")
  const proto = HTMLElement.prototype
  const original = proto.scrollIntoView
  const seen: string[] = []
  proto.scrollIntoView = function (options) {
    if (typeof options === "object" && options.block === "start")
      seen.push(this.textContent ?? "")
  }
  try {
    const first = { ...turn, requestId: "1", status: "completed" as const }
    const next = { ...first, id: "b", requestId: "2", reply: "Why it fits " + "evidence ".repeat(150) }
    const view = render(<History turns={[first, next]} />)
    expect(seen).toHaveLength(1)
    expect(seen[0]).toContain("Why it fits")
    view.rerender(<History turns={[first, { ...next, attempts: [], rating: "happy" }]} />)
    expect(seen).toHaveLength(1)
    view.rerender(<History turns={[next, { ...first, id: "c", requestId: "3" }]} />)
    expect(seen).toHaveLength(2)
    expect(seen[1]).toContain("Development reply")
  } finally {
    proto.scrollIntoView = original
  }
})

test("chat header identifies the measured assistant with readable spacing", async () => {
  const { default: Page } = await import("@/app/(chat)/page")
  const { render } = await import("@testing-library/react")
  axios.defaults.adapter = async (config) => ({
    status: 200, statusText: "OK", config,
    headers: { "x-career-mode": "measured" },
    data: config.url === "/api/threads" ? { threads: [thread] } : { turns: [] },
  })
  const view = render(<Page />)
  await waitFor(() => expect((view.getByRole("textbox") as HTMLInputElement).disabled).toBe(false))
  expect(view.getByRole("banner").textContent).toContain("AI assistant with Gemini")
})
