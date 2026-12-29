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
    return url === "/api/threads"
      ? { threads: removed ? [] : [thread] }
      : { turns: [turn] }
  })
  const view = render(<Page />)
  await view.findByText("Development reply")
  fireEvent.click(view.getByRole("button", { name: "Delete chat" }))
  expect(removed).toBe(false)
  fireEvent.click(view.getByRole("button", { name: "Delete permanently" }))
  await view.findByText("Start a conversation")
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
