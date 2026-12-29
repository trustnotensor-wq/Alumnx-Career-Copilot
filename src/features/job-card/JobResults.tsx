import type { Snapshot } from "@db/jobs/snapshot"
import type { RankedJob } from "@/server/jobs/rank"
import { MatchEvidence } from "@/features/job-card/MatchEvidence"
import { isPortalLink } from "@/server/jobs/portal-link"
import type { Listing } from "@/server/jobs/search"
import dayjs from "dayjs"

export const JobResults = ({
  jobs,
  snapshot,
  selectedId,
}: {
  jobs: Listing[]
  snapshot?: Snapshot
  selectedId?: string | null
}) => (
  <>
    <PortalList
      selectedId={selectedId}
      jobs={jobs.filter((job) => isPortalLink(job.url)).map(listingFacts)}
    />
    {snapshot &&
      !!(
        snapshot.uncertain.length +
        snapshot.excluded.length +
        snapshot.remaining.length
      ) && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-semibold text-teal-900">
            Why were others left out?
          </summary>
          <Omitted label="Needs confirmation" jobs={snapshot.uncertain} />
          <Omitted label="Excluded" jobs={snapshot.excluded} />
          {!!snapshot.remaining.length && (
            <p>Only the three highest-ranked fits are shown.</p>
          )}
        </details>
      )}
  </>
)

const Omitted = ({ label, jobs }: { label: string; jobs: RankedJob[] }) =>
  !jobs.length ? null : (
    <section className="mt-3">
      <h4 className="font-semibold">
        {label} · {jobs.length}
      </h4>
      {jobs.map((job) => (
        <div key={job.id} className="border-b border-stone-200 py-2">
          <p className="font-medium">
            {job.title} {job.company && "· " + job.company}
          </p>
          {job.concerns.map((note, i) => (
            <p key={i} className="text-stone-600">
              {note}
            </p>
          ))}
        </div>
      ))}
    </section>
  )

// Missing salaries are omitted. A null value can also come from unresolved
// keyword duplicates, which do not carry the dual search's dispute list.
const listingFacts = (job: Listing) => {
  const uncertainPay = job.salary === null || job.disputed?.includes("salary")
  return {
    ...job,
    ranked: "reasons" in job ? (job as RankedJob) : undefined,
    details: [
      job.location,
      job.mode,
      job.experience,
      !uncertainPay && job.salary && "Salary · " + job.salary,
    ]
      .filter(Boolean)
      .join(" · "),
    unconfirmed: uncertainPay
      ? ["salary", ...(job.unconfirmed ?? [])]
      : job.unconfirmed,
    missing: Object.entries({
      company: job.company,
      location: job.location,
      "work mode": job.mode,
      experience: job.experience,
      skills: job.skills?.length,
    })
      .filter(([, value]) => !value)
      .map(([label]) => label)
      .join(", "),
  }
}

const PortalList = ({
  jobs,
  selectedId,
}: {
  jobs: ReturnType<typeof listingFacts>[]
  selectedId?: string | null
}) =>
  jobs.length === 0 ? null : (
    <ol aria-label="Job results" className="mt-3 space-y-3">
      {jobs.map((job, index) => (
        <li
          key={job.id}
          aria-current={job.id === selectedId ? "true" : undefined}
          className="rounded-xl border border-teal-900/15 bg-teal-50/40 p-3 text-sm aria-[current=true]:ring-2 aria-[current=true]:ring-teal-700"
        >
          <h3 className="font-semibold text-teal-950">
            {job.id === selectedId && (
              <span className="mr-2 inline-block rounded-full bg-teal-800 px-2 py-0.5 text-xs text-white">
                Selected
              </span>
            )}
            {index + 1}. {job.title}
          </h3>
          {job.company && <p className="text-stone-700">{job.company}</p>}
          {job.details && (
            <p className="mt-2 [overflow-wrap:anywhere]">{job.details}</p>
          )}
          {!!job.skills?.length && (
            <p className="mt-1">{job.skills.join(", ")}</p>
          )}
          {job.ranked && <MatchEvidence job={job.ranked} />}
          {job.missing && (
            <p className="mt-1 text-xs text-stone-600">
              Not listed · {job.missing}
            </p>
          )}
          {!!job.unconfirmed?.length && (
            <p className="mt-1 font-medium text-amber-900">
              Needs confirmation · {job.unconfirmed.join(", ")}
            </p>
          )}
          <p className="mt-2 text-xs text-stone-600">
            Alumnx Jobs · Retrieved{" "}
            <time dateTime={job.retrievedAt}>
              {dayjs(job.retrievedAt).format("D MMM YYYY, h:mm A")}
            </time>
          </p>
          <a
            className="mt-2 inline-block font-medium text-teal-900 underline underline-offset-2"
            aria-label={`View ${job.title} on Alumnx Jobs, result ${index + 1}`}
            href={job.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            View listing ↗
          </a>
        </li>
      ))}
    </ol>
  )
