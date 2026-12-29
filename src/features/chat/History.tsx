import { unreadableResume } from "@/features/chat/use-resume"
import { ProfileEvidenceCard } from "@/features/chat/ProfileEvidenceCard"
import { JobResults } from "@/features/job-card/JobResults"
import { Citation } from "@/features/chat/Citation"
import { Usage } from "@/features/usage/Usage"
import dayjs from "dayjs"
import type { Turn } from "@/features/chat/use-chat"

const outcomes = {
  pending: "Waiting for a reply…",
  failed: "Reply failed. Send a new message to try again.",
  expired: "Request expired. Send a new message to try again.",
  completed: "",
}

export const History = ({ turns }: { turns: Turn[] }) => (
  <div
    role="log"
    aria-label="Chat history"
    className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto"
  >
    <div className="mx-auto w-full max-w-4xl space-y-6 p-4 sm:p-8">
      {turns.map((turn) => (
        <article
          key={turn.id}
          className="flex flex-col gap-3 whitespace-pre-wrap [overflow-wrap:anywhere]"
        >
          <div className="max-w-[86%] self-end rounded-2xl rounded-tr-sm bg-[#d7f8c8] px-4 py-3 shadow-sm sm:max-w-[74%]">
            <p>{turn.text}</p>
            <time className="mt-1 block text-right text-xs text-teal-950/65">
              {dayjs(turn.createdAt).format("D MMM · h:mm A")}
            </time>
          </div>
          <div className="max-w-[86%] self-start rounded-2xl rounded-tl-sm bg-white px-4 py-3 shadow-sm sm:max-w-[74%]">
            <p className="mb-1 text-xs font-semibold text-teal-800">
              Career Copilot
            </p>
            <p>
              {turn.reply ||
                (turn.intent === "profile" && turn.status === "failed"
                  ? unreadableResume
                  : outcomes[turn.status])}
            </p>
            {turn.profile && <ProfileEvidenceCard profile={turn.profile} />}
            {turn.jobs && <JobResults jobs={turn.jobs} snapshot={turn.snapshot} />}
            {turn.examined && (
              <p className="mt-2 text-xs text-stone-600">
                Checked {turn.examined.reviewed} revision ·{" "}
                {turn.examined.revision.slice(0, 12)}
              </p>
            )}
            {turn.citations?.map((source) => (
              <Citation key={source.id} source={source} />
            ))}
            {turn.attempts && (
              <Usage
                direct={turn.status === "completed" && !!turn.intent}
                label={turn.intent ?? "Query"}
                attempts={turn.attempts}
              />
            )}
          </div>
        </article>
      ))}
      <div aria-label="Conversation estimates" role="group">
        <Usage
          direct={turns.every(
            (turn) => turn.status === "completed" && !!turn.intent,
          )}
          attempts={turns.flatMap((turn) => turn.attempts ?? [])}
        />
      </div>
    </div>
  </div>
)
