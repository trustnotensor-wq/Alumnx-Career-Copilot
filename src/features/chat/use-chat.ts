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
import { useState } from "react"

export type Thread = { id: string; title: string; updatedAt: string }
export type Turn = {
  id: string
  requestId: string
  text: string
  status: "pending" | "completed" | "failed" | "expired"
  reply: string | null
  intent?: string
  profile?: ProfileEvidence & { revision: number }
  citations?: Citation[]
  jobs?: Listing[]
  snapshot?: Snapshot
  examined?: KnowledgeAnswer["examined"]
  attempts?: Attempt[]
  createdAt: string
}

export const createClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

export const useChatClient = () => useState(createClient)[0]

const endpoint = "/api/threads"
export const useChat = () => {
  const client = useQueryClient()
  const [selected, setSelected] = useState<string>()
  const [deleting, setDeleting] = useState<string>()
  const select = (id?: string) => {
    setDeleting(undefined)
    setSelected(id)
  }
  const list = useQuery({
    queryKey: ["threads"],
    queryFn: async () =>
      (await axios.get<{ threads: Thread[] }>(endpoint)).data.threads,
  })
  const threads = list.data ?? []
  const active = threads.find((thread) => thread.id === selected) ?? threads[0]
  const history = useQuery({
    queryKey: ["threads", active?.id],
    enabled: !!active,
    queryFn: async () =>
      (await axios.get<{ turns: Turn[] }>(endpoint + "/" + active.id)).data
        .turns,
    refetchInterval: (query) =>
      query.state.data?.some((turn) => turn.status === "pending")
        ? 1200
        : false,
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
