import dayjs from "dayjs"
import type { Thread } from "@/features/chat/use-chat"

type ListProps = {
  threads: Thread[]
  active?: Thread
  busy: boolean
  create: () => void
  select: (id: string) => void
}

export const ConversationList = ({
  threads,
  active,
  busy,
  create,
  select,
}: ListProps) => (
  <aside className="flex shrink-0 flex-col border-r border-stone-200 bg-white md:w-80">
    <div className="flex items-center justify-between gap-3 p-4 md:flex-col md:items-stretch md:gap-7 md:p-6">
      <h1 className="flex items-center gap-3 font-semibold tracking-tight text-teal-950">
        <span
          className="grid size-10 place-items-center rounded-xl bg-teal-900 text-xl text-lime-200"
          aria-hidden
        >
          A
        </span>
        <span>
          Alumnx
          <span className="block text-xs font-medium tracking-normal text-stone-600">
            Career Copilot
          </span>
        </span>
      </h1>
      <button
        disabled={busy}
        onClick={create}
        className="rounded-xl bg-teal-800 px-4 py-3 text-sm font-semibold text-white hover:bg-teal-900"
      >
        <span aria-hidden>＋ </span>New chat
      </button>
    </div>
    <h2 className="hidden px-6 pb-3 text-xs font-semibold uppercase tracking-wider text-stone-500 md:block">
      Conversations
    </h2>
    <nav
      aria-label="Conversations"
      className="flex gap-1 overflow-auto px-3 pb-2 md:flex-1 md:flex-col"
    >
      {threads.map((thread) => (
        <button
          key={thread.id}
          aria-current={thread.id === active?.id}
          onClick={() => select(thread.id)}
          disabled={busy}
          className="flex max-w-56 shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-stone-50 aria-current:bg-teal-50 aria-current:text-teal-900 md:max-w-none md:py-4"
        >
          <span className="flex-1 truncate font-medium">
            {thread.title || "New chat"}
          </span>
          <time className="hidden text-xs text-stone-500 md:block">
            {dayjs(thread.updatedAt).format("D MMM")}
          </time>
        </button>
      ))}
    </nav>
    <p className="px-4 pb-3 text-xs text-stone-600 md:border-t md:border-stone-100 md:p-6 md:leading-relaxed">
      Private to this browser. Clearing cookies removes access to your chats.
    </p>
  </aside>
)
