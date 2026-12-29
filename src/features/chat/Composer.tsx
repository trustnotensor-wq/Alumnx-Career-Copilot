import { useResume } from "@/features/chat/use-resume"
import { ResumeUpload } from "@/features/chat/ResumeUpload"
import { useComposer } from "@/features/chat/use-composer"
import type { Turn } from "@/features/chat/use-chat"

export const Composer = ({
  id,
  disabled,
  latest,
  resumeLimitMiB,
}: {
  id: string
  disabled: boolean
  latest?: Turn
  resumeLimitMiB?: 4 | 5
}) => {
  const resume = useResume(id, resumeLimitMiB)
  const { field, invalid, submit, sending, error, suggestions, draft } =
    useComposer(id, disabled || resume.uploading, latest)
  return (
    <form
      className="relative mx-auto w-full max-w-4xl px-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 sm:px-6"
      onSubmit={submit}
    >
      {!!suggestions.length && !resume.open && (
        <div
          role="group"
          aria-label="Suggested questions"
          className="mb-2 flex flex-wrap gap-2 px-1"
        >
          {suggestions.map((question) => (
            <button
              key={question}
              type="button"
              value={question}
              onClick={draft}
              className="min-h-11 rounded-full border border-teal-800/25 bg-white px-3 py-1.5 text-sm font-medium text-teal-900 shadow-sm hover:bg-teal-50"
            >
              {question}
            </button>
          ))}
        </div>
      )}
      {error && (
        <p
          id="message-error"
          role="alert"
          className="mb-2 text-sm text-red-800"
        >
          {error}
        </p>
      )}
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center rounded-full bg-white py-0.5 pl-1 shadow-sm">
          <ResumeUpload resume={resume} disabled={disabled || sending} />
          <input
            {...field}
            id="chat-message"
            aria-label="Message"
            aria-invalid={invalid}
            aria-describedby={error ? "message-error" : undefined}
            enterKeyHint="send"
            placeholder="Message"
            onFocus={resume.dismiss}
            autoComplete="off"
            readOnly={sending || resume.uploading}
            disabled={disabled}
            maxLength={4000}
            className="min-w-0 flex-1 rounded-full px-2 py-2.5 text-base placeholder:text-[#667781]"
          />
        </div>
        <button
          aria-label="Send"
          disabled={sending || disabled || resume.uploading}
          className="rounded-full bg-[#008069] p-3 text-white shadow-sm hover:bg-[#006b58]"
        >
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            width="24"
            height="24"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="0.8"
            strokeLinejoin="round"
          >
            <path d="M3 3l18 9-18 9 1-7 11-2-11-2z" />
          </svg>
        </button>
      </div>
      {sending && (
        <p role="status" className="mt-2 text-sm">
          Sending…
        </p>
      )}
    </form>
  )
}
