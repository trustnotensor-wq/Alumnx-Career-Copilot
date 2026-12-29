import type { GapReport } from "@/server/jobs/gaps"
import { isPortalLink } from "@/server/jobs/portal-link"

type Job = GapReport["jobs"][number]

const JobSource = ({ job }: { job: Job }) => {
  const label = [job.company, job.title].filter(Boolean).join(" · ")
  return isPortalLink(job.url) ? (
    <a
      className="font-medium text-teal-900 underline underline-offset-2"
      href={job.url}
      target="_blank"
      rel="noopener noreferrer"
    >
      {label} ↗
    </a>
  ) : (
    <span>{label}</span>
  )
}

const JobFields = ({ job }: { job: Job }) => (
  <div className="mb-2 rounded-md bg-teal-50 p-2">
    <JobSource job={job} />
    {!!job.requiredSkills?.length && (
      <p>Required · {job.requiredSkills.join(", ")}</p>
    )}
    {!!job.skills?.length && <p>Mentioned · {job.skills.join(", ")}</p>}
  </div>
)

const jobsForGap = (
  report: GapReport,
  required: string[],
  mentioned: string[],
) =>
  report.jobs.filter(
    (job) => required.includes(job.id) || mentioned.includes(job.id),
  )

const otherSources = (report: GapReport) => {
  const seen = new Set(report.unknown)
  for (const gap of report.gaps)
    for (const id of [...gap.required, ...gap.mentioned]) seen.add(id)
  return report.jobs.filter((job) => !seen.has(job.id))
}

export const SkillEvidence = ({ report }: { report: GapReport }) => (
  <section
    aria-label="Skill evidence"
    className="mt-3 border-t border-stone-200 pt-2 text-sm"
  >
    {!!report.gaps.length && (
      <h3 className="font-semibold text-stone-800">
        Unverified in your résumé
      </h3>
    )}
    {report.gaps.map(({ skill, required, mentioned }) => (
      <details key={skill} className="border-b border-stone-100">
        <summary className="cursor-pointer py-2 text-teal-900">
          <strong>{skill}</strong> · {required.length + mentioned.length} of{" "}
          {report.jobs.length}
          <span className="ml-2 inline-block text-xs text-stone-600">
            {required.length} required · {mentioned.length} mentioned
          </span>
        </summary>
        {jobsForGap(report, required, mentioned).map((job) => (
          <JobFields key={job.id} job={job} />
        ))}
      </details>
    ))}
    {report.jobs
      .filter((job) => report.unknown.includes(job.id))
      .map((job) => (
        <p key={job.id} className="mt-2 text-stone-600">
          Skill list unknown · <JobSource job={job} />
        </p>
      ))}
    {!!report.matched.length && (
      <details>
        <summary className="cursor-pointer py-2 font-medium text-teal-900">
          Résumé evidence · {report.matched.length}
        </summary>
        {otherSources(report).map((job) => (
          <JobFields key={job.id} job={job} />
        ))}
        {report.matched.map((fact) => (
          <blockquote
            key={fact.value}
            className="mb-2 border-l-2 border-amber-400 bg-amber-50 p-2"
          >
            {fact.excerpt.slice(0, fact.start)}
            <mark>{fact.excerpt.slice(fact.start, fact.end)}</mark>
            {fact.excerpt.slice(fact.end)}
          </blockquote>
        ))}
      </details>
    )}
  </section>
)
