import type { Citation as Source } from "@/server/knowledge"

const label = ({ heading, week }: Source, position?: number) => {
  const section = heading
    .split(" › ")
    .slice(0, 2)
    .map((part) => part.match(/^\d+(?:\.\d+)?/)?.[0])
    .filter(Boolean)
    .at(-1)
  return [
    position ? "Source " + position : "Source",
    section && "§" + section,
    week && "Week " + week,
  ]
    .filter(Boolean)
    .join(" · ")
}

export const Citation = ({
  source,
  position,
}: {
  source: Source
  position?: number
}) => (
  <details className="mt-2 rounded-lg border border-teal-900/15 bg-teal-50/50 px-3 text-sm open:pb-3">
    <summary className="min-h-11 cursor-pointer py-3 font-medium text-teal-900">
      {label(source, position)}
    </summary>
    <p className="mt-2 font-medium">{source.heading}</p>
    <blockquote className="my-2 border-l-2 border-teal-300 pl-3">
      {source.excerpt}
    </blockquote>
    <p className="mb-2 text-xs text-stone-600">
      Reviewed {source.reviewed} · Revision {source.revision.slice(0, 12)} ·{" "}
      {source.id}
    </p>
    <a
      className="text-teal-900 underline underline-offset-2"
      href={source.source}
      target="_blank"
      rel="noopener noreferrer"
    >
      Open official Alumnx Knowledge Base ↗
    </a>
  </details>
)
