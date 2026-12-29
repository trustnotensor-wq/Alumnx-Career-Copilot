import type { GapReport } from "@/server/jobs/gaps"
import dayjs from "dayjs"
import relativeTime from "dayjs/plugin/relativeTime"
import type { Comparison } from "@/server/jobs/compare"
import type { Snapshot } from "@db/jobs/snapshot"
import type { ProfileEvidence } from "@/server/profile/extract"
import type { Listing } from "@/server/jobs/search"
import type { Citation, KnowledgeAnswer } from "@/server/knowledge"
import type { Attempt } from "@/server/model"
import {
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import axios from "axios"
import { useEffect, useState } from "react"

export type Thread = { id: string; title: string; updatedAt: string }
export type Turn = {
  id: string
  requestId: string
  text: string
  status: "pending" | "completed" | "failed" | "expired"
  reply: string | null
  intent?: string
  rating?: import("@/features/chat/use-rating").Rating
  uploadIssue?: "capacity"
  profile?: ProfileEvidence & { revision: number }
  citations?: Citation[]
  jobs?: Listing[]
  snapshot?: Snapshot
  comparison?: Comparison
  gapReport?: GapReport
  preferences?: { selectedId?: string | null }
  retrievedAt?: string
  examined?: KnowledgeAnswer["examined"]
  attempts?: Attempt[]
  createdAt: string
}

dayjs.extend(relativeTime)

export const useSnapshotAge = (retrievedAt: string) => {
  const [now, setNow] = useState(() => dayjs())
  useEffect(() => {
    const timer = setInterval(() => setNow(dayjs()), 60_000)
    return () => clearInterval(timer)
  }, [])
  const saved = dayjs(retrievedAt)
  return {
    date: saved.format("D MMM YYYY, h:mm A"),
    age: now.diff(saved, "minute") < 1 ? "just now" : saved.from(now),
  }
}

export const createClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

export const useChatClient = () => useState(createClient)[0]

// Refresh for background charges after the 30 s grace + 15 s poll.
// Stop polling settled and old messages. A later reopen refreshes all receipts.
export const refreshInterval = (turns: Turn[] = [], now = Date.now()) => {
  let delay = Infinity
  for (const turn of turns) {
    if (turn.status === "pending") return 1200
    if (turn.status !== "completed" || turn.rating ||
        turn.attempts?.some(a => a.stage === "sentiment" && a.result !== "pending")) continue
    const age = now - dayjs(turn.createdAt).valueOf()
    if (age >= 0 && age < 120000) delay = Math.min(delay, Math.max(15000,46000-age))
  }
  return Number.isFinite(delay) ? delay : false
}

const endpoint = "/api/threads"
// The list query can also POST /current. Only retry a failed read, once,
// within the API's one-second Retry-After window.
const readRetry = {
  retry: (failures: number, error: unknown) =>
    failures === 0 &&
    axios.isAxiosError(error) &&
    error.config?.method === "get" &&
    error.response?.status === 503 &&
    Number(error.response.headers["retry-after"] ?? 1) <= 1,
  retryDelay: 1000,
}

export const useChat = () => {
  const client = useQueryClient()
  const [mode, setMode] = useState<"simulated" | "measured">()
  const [resumeLimitMiB, setResumeLimitMiB] = useState<4 | 5>(5)
  const [selected, setSelected] = useState<string>()
  const [deleting, setDeleting] = useState<string>()
  const select = (id?: string) => {
    setDeleting(undefined)
    setSelected(id)
  }
  const list = useQuery({
    ...readRetry,
    queryKey: ["threads"],
    queryFn: async () => {
      // GET also establishes the guest cookie before the first write.
      const { data, headers } = await axios.get<{ threads: Thread[] }>(endpoint)
      setMode(headers["x-career-mode"] === "measured" ? "measured" : "simulated")
      setResumeLimitMiB(Number(headers["x-resume-max-bytes"]) === 4 * 1024 * 1024 ? 4 : 5)
      if (data.threads.length) return data.threads
      return [(await axios.post<Thread>(endpoint + "/current", {})).data]
    },
  })
  const threads = list.data ?? []
  const active = threads.find((thread) => thread.id === selected) ?? threads[0]
  const history = useQuery({
    ...readRetry,
    queryKey: ["threads", active?.id],
    enabled: !!active,
    queryFn: async () =>
      (await axios.get<{ turns: Turn[] }>(endpoint + "/" + active.id)).data
        .turns,
    refetchInterval: (query) => refreshInterval(query.state.data),
  })
  const refresh = () =>
    client.invalidateQueries({ queryKey: ["threads"], exact: true })
  const creation = useMutation({
    mutationFn: async () =>
      (await axios.post<{ id: string }>(endpoint, {})).data,
    onSuccess: async ({ id }) => {
      select(id)
      await refresh()
    },
  })
  const deletion = useMutation({
    mutationFn: (id: string) => axios.delete(endpoint + "/" + id),
    onSuccess: async (_, id) => {
      client.setQueryData<Thread[]>(["threads"], (old) =>
        old?.filter((thread) => thread.id !== id),
      )
      client.removeQueries({ queryKey: ["threads", id] })
      select(undefined)
      await refresh()
    },
  })
  return {
    threads,
    mode,
    resumeLimitMiB,
    active,
    turns: history.data ?? [],
    select,
    confirming: !!active && deleting === active.id,
    confirm: () => setDeleting(active.id),
    cancel: () => setDeleting(undefined),
    cannotSend:
      history.isError ||
      list.isError ||
      history.data?.some((turn) => turn.status === "pending"),
    create: () => creation.mutate(),
    remove: () => deletion.mutate(active.id),
    busy: list.isPending || creation.isPending || deletion.isPending,
    loading: history.isLoading,
    error:
      list.isError || history.isError || creation.isError || deletion.isError,
  }
}
