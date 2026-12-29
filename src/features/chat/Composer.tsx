import { useResume } from "@/features/chat/use-resume"
import { ResumeUpload } from "@/features/chat/ResumeUpload"
import { useComposer } from "@/features/chat/use-composer"

export const Composer = ({
  id,
  disabled,
}: {
  id: string
  disabled: boolean
}) => {
  const resume = useResume(id)
  const { field, submit, sending, error } = useComposer(
    id,
    disabled || resume.uploading,
  )
  return (
    <form
      className="border-t border-stone-200 bg-white p-4 sm:px-6"
      onSubmit={submit}
    >
      <ResumeUpload resume={resume} disabled={disabled || sending} />
      {error && (
        <p role="alert" className="mb-2 text-sm text-red-800">
          {error}
        </p>
      )}
      <div className="flex items-center gap-3">
        <input
          {...field}
          aria-label="Message"
          placeholder="Type a message…"
          autoComplete="off"
          readOnly={sending || resume.uploading}
          disabled={disabled}
          maxLength={4000}
          className="min-w-0 flex-1 rounded-full border border-stone-200 bg-stone-50 px-5 py-3"
        />
        <button
          aria-label="Send"
          disabled={sending || disabled || resume.uploading}
          className="rounded-full bg-teal-800 p-3 text-white hover:bg-teal-900"
        >
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            width="24"
            height="24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          >
            <path d="M3 3l18 9-18 9 3-9zM6 12h9" />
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
