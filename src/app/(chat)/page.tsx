"use client"

import { QueryClientProvider } from "@tanstack/react-query"
import { useChatClient, useChat } from "@/features/chat/use-chat"
import { History } from "@/features/chat/History"
import { chatOptions } from "@/features/chat/chat-options"
import { Composer } from "@/features/chat/Composer"

const Chat = () => {
  const chat = useChat()
  const options = chatOptions(chat.cancel)
  return (
    <main className="chat-wall mx-auto flex h-dvh max-w-5xl flex-col overflow-hidden bg-[#efeae2] text-[#111b21] shadow-xl">
      {chat.active && !!chat.turns.length && !chat.busy && !chat.cannotSend && (
        <a href="#chat-message" className="sr-only focus:fixed focus:left-3 focus:top-3 focus:z-30 focus:h-auto focus:w-auto focus:overflow-visible focus:rounded-lg focus:bg-white focus:p-3 focus:[clip:auto]">Skip to message</a>
      )}
      <header className="relative z-20 flex items-center gap-3 bg-[#075e54] px-4 py-3 text-white shadow-sm sm:px-6">
        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-[#d9fdd3] text-[#075e54]">
          <svg viewBox="0 0 32 32" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
            <path d="M2 12 16 5l14 7-14 7z" fill="currentColor"/>
            <path d="M8 18v5q8 6 16 0v-5M29 12v10"/>
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold">Alumnx Career Copilot</h1>
          <p className="text-xs text-white/85">
            {chat.mode === "measured" ? "AI assistant with Gemini" : chat.mode ? "AI assistant demo" : "AI assistant"}
          </p>
        </div>
        {chat.active && (
          <details {...options.events} key={chat.active.id} className="relative">
            <summary aria-label="Chat options" className="grid size-11 cursor-pointer list-none place-items-center rounded-full hover:bg-white/10 [&::-webkit-details-marker]:hidden">
              <svg aria-hidden width="24" height="24" fill="currentColor">
                <circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/>
              </svg>
            </summary>
            <div className="absolute right-0 top-full max-h-[calc(100dvh-5rem)] w-64 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg bg-white p-4 text-sm text-[#111b21] shadow-lg">
              <p className="mb-3 text-[#54656f]">This chat is private to this browser. Clearing cookies removes access.</p>
              {chat.confirming ? (
                <>
                  <p className="mb-3">Permanently delete this chat and its saved profile?</p>
                  <button type="button" autoFocus onClick={options.onCancel} className="mr-4 min-h-11 py-2">Cancel</button>
                  <button type="button" onClick={chat.remove} disabled={chat.busy} className="min-h-11 py-2 font-medium text-red-700">Delete permanently</button>
                </>
              ) : (
                <button type="button" onClick={chat.confirm} className="min-h-11 w-full py-2 text-left font-medium text-red-700">Delete chat</button>
              )}
            </div>
          </details>
        )}
      </header>
      <section aria-label="Conversation" className="flex min-h-0 flex-1 flex-col">
        {chat.error && <p role="alert" className="bg-red-50 p-3 text-red-900">Couldn’t update this chat. Reload to retry.</p>}
        {chat.loading || !chat.active ? (
          !chat.error && <p role="status" className="m-auto rounded-lg bg-white p-3">Opening chat…</p>
        ) : chat.turns.length ? (
          <History threadId={chat.active.id} key={`history-${chat.active.id}`} turns={chat.turns} />
        ) : (
          <div className="mx-auto w-full max-w-4xl flex-1 overflow-y-auto px-5 py-6">
            <p className="mx-auto mb-5 w-fit rounded-lg bg-white px-3 py-1 text-xs text-[#54656f] shadow-sm">Today</p>
            <p className="mx-auto mb-6 max-w-sm rounded-lg bg-[#fff1c2] px-3 py-2 text-center text-xs text-[#514c42] shadow-sm">
              {chat.mode === "measured" ? "Selected requests use Google Gemini." : "This demo uses simulated model replies."} Use fictional career details and résumés.
            </p>
            <div className="incoming max-w-sm rounded-lg rounded-tl-none bg-white px-3 py-2 text-[15px] leading-relaxed shadow-sm">
              <p className="mb-1 text-sm font-semibold text-[#007b66]">Career Copilot</p>
              <p>Hi! I’m your Alumnx Career Copilot.</p>
              <p className="mt-2">What role are you looking for? You can also ask about Alumnx programs or attach your résumé for a closer match.</p>
            </div>
          </div>
        )}
        {chat.active && (
          <Composer
            key={chat.active.id}
            id={chat.active.id}
            latest={chat.turns.at(-1)}
            resumeLimitMiB={chat.resumeLimitMiB}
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
