import { useReason } from "@/features/job-card/use-reason"
import type { RankedJob } from "@/server/jobs/rank"

export const MatchEvidence = ({ job }: { job: RankedJob }) => {
  const { choices, fact } = useReason(job.reasons)
  return (
    <section className="mt-3 space-y-2 border-t border-teal-900/10 pt-3">
      <h4 className="font-semibold text-teal-950">Why it fits</h4>
      <p className="text-xs text-stone-600">
        Tap or focus a portal field to see your résumé evidence. Listed skills
        may be optional.
      </p>
      <div className="flex flex-wrap gap-1.5">
        {choices.map(({ label, actions }, i) => (
          <button
            key={i}
            type="button"
            {...actions}
            className="rounded-lg bg-teal-100 px-2.5 py-2 text-left text-xs font-semibold text-teal-900 aria-pressed:bg-teal-800 aria-pressed:text-white"
          >
            {label}
          </button>
        ))}
      </div>
      {fact && (
        <blockquote
          role="status"
          className="border-l-2 border-teal-600 bg-white p-2"
        >
          Résumé · {fact.excerpt.slice(0, fact.start)}
          <mark>{fact.excerpt.slice(fact.start, fact.end)}</mark>
          {fact.excerpt.slice(fact.end)}
        </blockquote>
      )}
      <div className="rounded-lg bg-amber-50 p-3 text-amber-950">
        <h4 className="font-semibold">The catch</h4>
        {job.concerns.map((note, i) => (
          <p key={i}>{note}</p>
        ))}
        <p>
          Confirm availability and any unlisted requirements with the employer.
        </p>
      </div>
      <details>
        <summary className="cursor-pointer font-medium text-teal-900">
          Eligibility checks
        </summary>
        {job.checks.map((note, i) => (
          <p key={i}>{note}</p>
        ))}
      </details>
    </section>
  )
}
