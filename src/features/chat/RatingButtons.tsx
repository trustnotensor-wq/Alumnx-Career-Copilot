import { labels, useRating, type Rating } from "@/features/chat/use-rating"

export const RatingButtons = ({
  threadId,
  turnId,
  rating,
}: {
  threadId: string
  turnId: string
  rating?: Rating
}) => {
  const { mutate, isPending, isError } = useRating(threadId, turnId)
  return (
    <div className="mt-2 border-t border-stone-100 pt-2 text-xs">
      <div
        role="group"
        aria-label="Rate this reply"
        aria-busy={isPending}
        className="flex flex-wrap gap-1"
      >
        {(Object.keys(labels) as Rating[]).map((value) => (
          <button
            type="button"
            key={value}
            aria-disabled={isPending}
            aria-pressed={rating === value}
            onClick={isPending ? undefined : () => mutate(value)}
            className="min-h-11 rounded-full border border-stone-400 px-2 py-2 aria-pressed:underline aria-pressed:underline-offset-2 text-teal-900 hover:bg-teal-50 aria-pressed:border-teal-800 aria-pressed:bg-teal-800 aria-pressed:text-white"
          >
            {labels[value]}
          </button>
        ))}
      </div>
      {isError && <p role="alert">Couldn’t save your rating. Try again.</p>}
    </div>
  )
}
