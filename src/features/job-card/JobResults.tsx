import { isPortalLink } from "@/server/jobs/portal-link"
import type { Listing } from "@/server/jobs/search"
import dayjs from "dayjs"

export const JobResults = ({ jobs }: { jobs: Listing[] }) => (
  <PortalList
    jobs={jobs.filter((job) => isPortalLink(job.url)).map(listingFacts)}
  />
)

const listingFacts = (job: Listing) => ({
  ...job,
  details: [job.location, job.mode, job.experience].filter(Boolean).join(" · "),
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
})

const PortalList = ({ jobs }: { jobs: ReturnType<typeof listingFacts>[] }) =>
  jobs.length === 0 ? null : (
    <ol aria-label="Job results" className="mt-3 space-y-3">
      {jobs.map((job, index) => (
        <li
          key={job.id}
          className="rounded-xl border border-teal-900/15 bg-teal-50/40 p-3 text-sm"
        >
          <h3 className="font-semibold text-teal-950">
            {index + 1}. {job.title}
          </h3>
          {job.company && <p className="text-stone-700">{job.company}</p>}
          {job.details && <p className="mt-2">{job.details}</p>}
          {!!job.skills?.length && (
            <p className="mt-1">{job.skills.join(", ")}</p>
          )}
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
