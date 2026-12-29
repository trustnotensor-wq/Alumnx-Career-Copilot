import { useState, type ChangeEvent } from "react"
import { useQueryClient } from "@tanstack/react-query"
import axios from "axios"
import type { Turn } from "@/features/chat/use-chat"

export const unreadableResume =
  "Couldn’t read this résumé. Choose an unlocked, text-based file. Your profile hasn’t changed."

export const uploadFailure = (turn: Turn) =>
  turn.uploadIssue === "capacity"
    ? "Résumé analysis is at capacity. Please try again later or search by keyword. Your profile hasn’t changed."
    : unreadableResume

const unsupportedAttachment =
  "I can’t read this attachment as a résumé. Please attach a PDF, DOC or DOCX résumé."

export const useResume = (id: string) => {
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const [consented, setConsented] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState("")
  const toggle = () => {
    setOpen(!open)
    setConsented(false)
    setError("")
  }

  // Keep the file and Axios request (including any error config) out of Query caches.
  const choose = async ({ currentTarget }: ChangeEvent<HTMLInputElement>) => {
    const file = currentTarget.files?.[0]
    currentTarget.value = ""
    if (
      !file ||
      !open ||
      !consented ||
      uploading ||
      currentTarget.matches(":disabled")
    )
      return
    setConsented(false)
    setOpen(false)
    setError("")
    if (!file.size || file.size > 5 * 1024 * 1024)
      return setError("Choose a nonempty file up to 5 MiB.")
    if (!/\.(pdf|docx?)$/i.test(file.name))
      return setError(unsupportedAttachment)
    setUploading(true)
    try {
      const { data } = await axios.post<Turn>(
        `/api/threads/${id}/turns`,
        file,
        {
          headers: {
            "Content-Type": "application/octet-stream",
            "X-Resume-Consent": "true",
            "X-Resume-Type": file.name.split(".").pop()?.toLowerCase(),
            "X-Request-Id": crypto.randomUUID(),
          },
        },
      )
      if (data.status !== "completed") setError(uploadFailure(data))
    } catch (failure) {
      if (axios.isAxiosError(failure) && failure.response?.status === 415)
        return setError(unsupportedAttachment)
      if (axios.isAxiosError(failure) && failure.response?.status === 429)
        return setError("Résumé readers busy. Try again shortly.")
      setError("Upload interrupted. Check chat history before trying again.")
    } finally {
      await client.invalidateQueries({ queryKey: ["threads"] })
      setUploading(false)
    }
  }
  return {
    open,
    toggle,
    consented,
    agree: () => setConsented(!consented),
    choose,
    uploading,
    error,
    dismiss: () => setError(""),
  }
}
