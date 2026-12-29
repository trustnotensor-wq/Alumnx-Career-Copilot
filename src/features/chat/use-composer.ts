import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import axios from "axios"
import { z } from "zod"
import type { Turn } from "@/features/chat/use-chat"
import type { MouseEvent } from "react"

const schema = z.object({
  text: z.string().trim().min(1, "Type a message first.").max(4000),
})
type Message = z.infer<typeof schema> & { requestId: string }

const promptsFor = (latest?: Turn) => {
  if (!latest)
    return [
      "What is an FDE?",
      "What programs do you offer?",
      "Find Python jobs",
    ]
  if (latest.status !== "completed") return []
  const {
    intent,
    profile,
    jobs,
    snapshot,
    comparison,
    preferences,
    gapReport,
  } = latest
  if (intent === "profile" && profile?.skills.length)
    return [`Find ${profile.skills[0].value} jobs`]
  const refinement = intent === "refine" && comparison && preferences
  if (refinement) {
    if ("proposed" in preferences && preferences.proposed)
      return ["Apply that change"]
    if ("undo" in preferences && preferences.undo) return ["Undo that change"]
  }
  if (jobs && ((intent === "search" && snapshot) || refinement))
    return [jobs.length ? "What skills am I missing?" : "Refresh jobs"]
  if (
    intent === "learning" &&
    gapReport?.gaps.length &&
    !("knowledgeStatus" in latest)
  )
    return ["Does Alumnx teach them?"]
  if (intent !== "program" || !latest.citations?.length) return []
  const evidence = latest.citations
    .map((citation) => citation.excerpt)
    .join("\n")
  if (/\bLangGraph\b/i.test(evidence) && !/\bMCP\b/i.test(evidence))
    return ["And MCP?"]
  if (/\bAI FDE Accelerator\b/i.test(evidence)) {
    if (/\bplacement support\b/i.test(evidence)) return []
    if (/\bStandard\b/i.test(evidence)) return ["And with placement support?"]
    return ["What does the Standard plan cost?"]
  }
  if (/\bFDE\b/.test(evidence)) return ["Which programs does Alumnx offer?"]
  return []
}

export const useComposer = (id: string, disabled = false, latest?: Turn) => {
  const form = useForm({
    defaultValues: { text: "" },
    resolver: zodResolver(schema),
  })
  const client = useQueryClient()
  const key = ["threads", id, "retry"]
  const send = useMutation({
    mutationFn: async (message: Message) =>
      (await axios.post<Turn>("/api/threads/" + id + "/turns", message)).data,
    onSuccess: () => {
      client.removeQueries({ queryKey: key })
      form.reset()
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["threads"] }),
  })
  const submit = form.handleSubmit(({ text }) => {
    if (disabled || send.isPending) return
    const previous = client.getQueryData<Message>(key)
    const message =
      previous?.text === text
        ? previous
        : { text, requestId: crypto.randomUUID() }
    client.setQueryData(key, message)
    send.mutate(message)
  })
  const detail =
    axios.isAxiosError(send.error) && send.error.response?.data?.error
  const draft = (event: MouseEvent<HTMLButtonElement>) => {
    if (disabled || send.isPending || form.getValues("text")) return
    form.setValue("text", event.currentTarget.value, {
      shouldDirty: true,
      shouldValidate: true,
    })
    form.setFocus("text")
  }
  return {
    draft,
    suggestions:
      disabled || send.isPending || form.watch("text")
        ? []
        : promptsFor(latest),
    field: form.register("text"),
    invalid: !!form.formState.errors.text,
    submit,
    sending: send.isPending,
    error:
      form.formState.errors.text?.message ||
      (send.isError &&
        (typeof detail === "string"
          ? detail
          : "Delivery uncertain. Send again to check.")),
  }
}
