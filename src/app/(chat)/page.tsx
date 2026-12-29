"use client"

import { QueryClientProvider } from "@tanstack/react-query"
import { useChatClient, useChat } from "@/features/chat/use-chat"
import { ConversationList } from "@/features/chat/ConversationList"
import { History } from "@/features/chat/History"
import { Composer } from "@/features/chat/Composer"

const Chat = () => {
  const chat = useChat()
  return (
    <main className="mx-auto flex h-dvh max-w-7xl flex-col overflow-hidden bg-[#f3f1ea] text-stone-900 shadow-xl md:flex-row">
      <ConversationList {...chat} />
      <section
        aria-label="Conversation"
        className="flex min-h-0 min-w-0 flex-1 flex-col"
      >
        {chat.error && (
          <p role="alert" className="bg-red-50 p-3 text-red-900">
            Couldn’t update chats. Reload to retry.
          </p>
        )}
        {chat.active && (
          <header className="flex items-center justify-between gap-3 bg-teal-900 px-5 py-4 text-white">
            <h2 className="truncate font-semibold">
              {chat.active.title || "New chat"}
            </h2>
            {chat.confirming ? (
              <div className="flex shrink-0 gap-3 text-sm">
                <button onClick={chat.cancel}>Cancel</button>
                <button
                  onClick={chat.remove}
                  disabled={chat.busy}
                  className="rounded bg-red-700 px-2 py-1"
                >
                  Delete permanently
                </button>
              </div>
            ) : (
              <button
                onClick={chat.confirm}
                className="shrink-0 text-sm hover:underline"
              >
                Delete chat
              </button>
            )}
          </header>
        )}
        {chat.loading || (!chat.active && chat.busy) ? (
          <p className="m-auto">Loading chats…</p>
        ) : chat.turns.length ? (
          <History key={`history-${chat.active?.id}`} turns={chat.turns} />
        ) : (
          <div className="m-auto max-w-md overflow-y-auto p-6 text-center">
            <div
              aria-hidden
              className="mx-auto mb-5 grid size-16 place-items-center rounded-3xl rounded-bl-md bg-teal-900 text-2xl font-bold text-lime-200"
            >
              •••
            </div>
            <h2 className="text-2xl font-semibold tracking-tight text-teal-950">
              {chat.active ? "What’s on your mind?" : "Start a conversation"}
            </h2>
            <p className="mt-2 text-stone-600">
              This development chat uses simulated replies. Use fictional career
              details.
            </p>
            {!chat.active && (
              <button
                className="mt-5 rounded-full bg-teal-800 px-6 py-3 font-semibold text-white hover:bg-teal-900"
                disabled={chat.busy || chat.error}
                onClick={chat.create}
              >
                Start chat
              </button>
            )}
          </div>
        )}
        {chat.active && (
          <Composer
            key={chat.active.id}
            id={chat.active.id}
            disabled={chat.busy || chat.loading || !!chat.cannotSend}
          />
        )}
      </section>
    </main>
  )
}

const Page = () => {
  const client = useChatClient()
  return (
    <QueryClientProvider client={client}>
      <Chat />
    </QueryClientProvider>
  )
}

export default Page
