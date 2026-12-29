import type { useResume } from "@/features/chat/use-resume"

export const ResumeUpload = ({
  resume,
  disabled,
}: {
  resume: ReturnType<typeof useResume>
  disabled: boolean
}) => (
  <fieldset
    disabled={disabled || resume.uploading}
    className="mb-2 min-w-0 text-sm"
  >
    <button
      type="button"
      aria-expanded={resume.open}
      onClick={resume.toggle}
      className="flex items-center gap-1.5 py-1 font-semibold text-teal-800 hover:underline"
    >
      <svg
        aria-hidden
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <path d="m20 11-9 9a6 6 0 0 1-8-9l9-9a4 4 0 0 1 6 6l-9 9a2 2 0 0 1-3-3l8-8" />
      </svg>
      Attach résumé
    </button>
    {resume.open && (
      <div className="mt-1 max-h-[40dvh] space-y-2 overflow-y-auto rounded-xl bg-teal-50 p-3 text-teal-950">
        <p>
          Use a fictional PDF, DOC or DOCX up to 5 MiB. Choosing a file uploads
          it immediately. We keep only profile facts and short supporting
          excerpts in this chat. We discard the file, full text and contact
          details.
        </p>
        <p>
          Live matching may share redacted details with Google Gemini and Alumnx
          Jobs. This demo simulates extraction locally. Redaction can hide
          relevant facts. You can search by keyword without uploading.
        </p>
        <label className="flex items-center gap-2 py-1 font-medium">
          <input
            type="checkbox"
            checked={resume.consented}
            onChange={resume.agree}
            className="size-4 shrink-0 accent-teal-800"
          />
          I agree to this processing for one résumé.
        </label>
        {resume.consented && (
          <input
            type="file"
            onChange={resume.choose}
            aria-label="Choose résumé"
            accept=".pdf,.doc,.docx"
            className="block w-full file:mr-3 file:cursor-pointer file:rounded-full file:bg-teal-800 file:px-4 file:py-2 file:text-white"
          />
        )}
      </div>
    )}
    {resume.uploading && (
      <p role="status">Reading résumé and checking evidence…</p>
    )}
    {resume.error && (
      <p role="alert" className="text-red-800">
        {resume.error}
      </p>
    )}
  </fieldset>
)
