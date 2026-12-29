import type { useResume } from "@/features/chat/use-resume"

export const ResumeUpload = ({
  resume,
  disabled,
}: {
  resume: ReturnType<typeof useResume>
  disabled: boolean
}) => (
  <fieldset
    onKeyDown={resume.onKeyDown}
    onBlur={resume.onBlur}
    aria-label="Résumé attachment"
    disabled={disabled || resume.uploading}
    className="min-w-0 shrink-0 text-sm"
  >
    <button
      type="button"
      aria-expanded={resume.open}
      onClick={resume.toggle}
      aria-label="Attach résumé"
      title="Attach a file"
      className="grid size-11 place-items-center rounded-full text-[#54656f] hover:bg-black/5 aria-expanded:bg-[#d9fdd3] disabled:opacity-50"
    >
      <svg
        aria-hidden
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      >
        <path d="m20 11-9 9a6 6 0 0 1-8-9l9-9a4 4 0 0 1 6 6l-9 9a2 2 0 0 1-3-3l8-8" />
      </svg>
    </button>
    {resume.open && (
      <div className="absolute inset-x-3 bottom-full z-20 mb-2 max-h-[55dvh] max-w-sm space-y-3 overflow-y-auto rounded-2xl rounded-bl-sm bg-white p-4 text-[#3b4a54] shadow-lg">
        <p className="font-semibold text-[#111b21]">Attach a file</p>
        <p>
          Choose a fictional résumé in PDF, DOC or DOCX format up to {resume.limitMiB} MiB.
          Selecting a supported file uploads it immediately. Other files stop here.
          We keep only profile facts and short supporting
          excerpts in this chat. We discard the file, full text and contact
          details.
        </p>
        <p>
          Google Gemini may verify redacted facts in live mode. Alumnx Jobs can
          receive your search terms and redacted profile on future job searches,
          even in demo mode. Delete the chat to clear the profile. You can
          search by keyword without uploading.
        </p>
        <label className="flex items-center gap-2 py-1 font-medium">
          <input
            type="checkbox"
            checked={resume.consented}
            onChange={resume.agree}
            className="size-5 shrink-0 accent-teal-800"
          />
          I agree to this processing for one résumé and future matches.
        </label>
        {resume.consented && (
          <input
            type="file"
            onChange={resume.choose}
            aria-label="Choose résumé"
            className="block min-h-11 w-full file:min-h-11 file:mr-3 file:cursor-pointer file:rounded-full file:bg-[#008069] file:px-4 file:py-2 file:text-white"
          />
        )}
      </div>
    )}
    {resume.uploading && (
      <p role="status" className="absolute bottom-full left-3 z-20 mb-2 rounded-xl rounded-bl-sm bg-white px-3 py-2 text-[#111b21] shadow">
        Reading attachment…
      </p>
    )}
    {resume.error && (
      <div className="absolute inset-x-3 bottom-full z-20 mb-2 flex max-w-sm items-start gap-2 rounded-xl rounded-bl-sm bg-white py-2 pr-1 pl-3 text-[#111b21] shadow">
        <p role="alert" className="flex-1">{resume.error}</p>
        <button
          type="button"
          aria-label="Dismiss attachment message"
          onClick={resume.dismiss}
          className="grid size-11 place-items-center rounded-full text-xl text-[#54656f] hover:bg-black/5"
        >
          ×
        </button>
      </div>
    )}
  </fieldset>
)
