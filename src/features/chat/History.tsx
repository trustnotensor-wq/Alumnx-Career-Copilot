import { ProgramReply } from "@/features/chat/ProgramReply"
import { RatingButtons } from "@/features/chat/RatingButtons"
import type { Rating } from "@/features/chat/use-rating"
import { SkillEvidence } from "@/features/chat/SkillEvidence"
import { FilterComparison } from "@/features/chat/FilterComparison"
import { uploadFailure } from "@/features/chat/use-resume"
import { ProfileEvidenceCard } from "@/features/chat/ProfileEvidenceCard"
import { JobResults } from "@/features/job-card/JobResults"
import { Citation } from "@/features/chat/Citation"
import { Usage } from "@/features/usage/Usage"
import dayjs from "dayjs"
import { useSnapshotAge, type Turn } from "@/features/chat/use-chat"

const outcomes = {
  pending: "Waiting for a reply…",
  failed: "Reply failed. Send a new message to try again.",
  expired: "Request expired. Send a new message to try again.",
  completed: "",
}

// Keep this ref stable across history refreshes and background usage updates.
const revealReply = (element: HTMLDivElement | null) =>
  element?.scrollIntoView({ block: "start", inline: "nearest" })

const SnapshotTime = ({
  retrievedAt,
  revision,
}: {
  retrievedAt?: string
  revision?: number
}) =>
  retrievedAt ? (
    <SavedTime retrievedAt={retrievedAt} revision={revision} />
  ) : null

const SavedTime = ({
  retrievedAt,
  revision,
}: {
  retrievedAt: string
  revision?: number
}) => {
  const { date, age } = useSnapshotAge(retrievedAt)
  return (
    <p className="mt-2 text-xs text-stone-600">
      {revision && <>Profile revision {revision} · </>}
      Snapshot ·{" "}
      <time dateTime={retrievedAt}>
        {date} · {age}
      </time>
    </p>
  )
}

export const History = ({ turns, threadId }: { turns: (Turn & { rating?: Rating })[]; threadId?: string }) => (
  <div
    role="log"
    tabIndex={0}
    aria-label="Chat history"
    className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto"
  >
    <div className="mx-auto w-full max-w-4xl shrink-0 space-y-4 p-5 text-[15px] sm:p-8">
      {turns.map((turn, index) => (
        <article
          key={turn.id}
          className="flex flex-col gap-3 whitespace-pre-wrap [overflow-wrap:anywhere]"
        >
          <div className="outgoing max-w-[90%] self-end rounded-lg rounded-tr-none bg-[#d9fdd3] px-3 py-2 shadow-sm sm:max-w-[74%]">
            <h2 className="sr-only">Your message {index + 1}</h2>
            <p>{turn.text}</p>
            <time className="mt-1 block text-right text-xs text-teal-950/65">
              {dayjs(turn.createdAt).format("D MMM · h:mm A")}
            </time>
          </div>
          <div
            key={turn.status}
            ref={index === turns.length - 1 ? revealReply : undefined}
            className="incoming max-w-[90%] scroll-mt-2 self-start rounded-lg rounded-tl-none bg-white px-3 py-2 shadow-sm sm:max-w-[74%]"
          >
            <p className="mb-1 text-xs font-semibold text-teal-800">
              Career Copilot
            </p>
            {turn.intent==="program" && turn.reply ? <ProgramReply turn={turn}/> : <p>
              {turn.reply ||
                (turn.intent === "profile" && turn.status === "failed"
                  ? uploadFailure(turn)
                  : outcomes[turn.status])}
            </p>}
            {turn.profile && <ProfileEvidenceCard profile={turn.profile} />}
            <SnapshotTime
              retrievedAt={turn.retrievedAt ?? turn.snapshot?.retrievedAt}
              revision={turn.gapReport?.revision ?? turn.snapshot?.revision}
            />
            {turn.comparison && (
              <FilterComparison comparison={turn.comparison} />
            )}
            {turn.jobs && (
              <JobResults
                jobs={turn.jobs}
                snapshot={turn.snapshot}
                selectedId={turn.preferences?.selectedId}
              />
            )}
            {turn.gapReport && <SkillEvidence report={turn.gapReport} />}
            {turn.examined && (
              <p className="mt-2 text-xs text-stone-600">
                Checked {turn.examined.reviewed} revision ·{" "}
                {turn.examined.revision.slice(0, 12)}
              </p>
            )}
            {turn.citations?.map((source, index, sources) => (
              <Citation key={source.id} source={source} position={sources.length>1 ? index+1 : undefined} />
            ))}
            {turn.attempts && (
              <Usage
                direct={turn.status === "completed" && !!turn.intent}
                label={turn.intent ?? "Query"}
                attempts={turn.attempts}
              />
            )}
            {threadId && turn.status === "completed" && (
              <RatingButtons threadId={threadId} turnId={turn.id} rating={turn.rating} />
            )}
          </div>
        </article>
      ))}
      <div aria-label="Conversation estimates" role="group" className="mx-auto w-fit max-w-full rounded-lg [overflow-wrap:anywhere] bg-white/90 px-3 pb-2 shadow-sm">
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
