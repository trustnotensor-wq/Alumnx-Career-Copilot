import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import axios from "axios"
import { z } from "zod"
import type { Turn } from "@/features/chat/use-chat"

const schema = z.object({
  text: z.string().trim().min(1, "Type a message first.").max(4000),
})
type Message = z.infer<typeof schema> & { requestId: string }

export const useComposer = (id: string, disabled = false) => {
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
  return {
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
