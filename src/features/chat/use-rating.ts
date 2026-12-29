import axios from "axios"
import { useMutation, useQueryClient } from "@tanstack/react-query"

export const labels = {
  happy: "Happy",
  neutral: "Neutral",
  unhappy: "Not happy",
}
export type Rating = keyof typeof labels

export const useRating = (threadId: string, turnId: string) => {
  const cache = useQueryClient()
  return useMutation({
    mutationFn: async (rating: Rating) =>
      (
        await axios.post<{ rating: Rating }>(
          `/api/threads/${threadId}/feedback`,
          { turnId, rating },
        )
      ).data,
    onSuccess: () =>
      cache.invalidateQueries({ queryKey: ["threads", threadId], exact: true }),
  })
}
