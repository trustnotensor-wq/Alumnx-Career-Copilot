import { useEvidence } from "@/features/chat/use-evidence"
import type { Turn } from "@/features/chat/use-chat"

export const ProfileEvidenceCard = ({
  profile,
}: {
  profile: NonNullable<Turn["profile"]>
}) => {
  const { groups, selected, actions } = useEvidence(profile)
  return (
    <section className="mt-3 space-y-3 border-t border-stone-200 pt-3 text-sm">
      <div>
        <h3 className="font-semibold text-teal-950">
          Profile revision {profile.revision}
        </h3>
        <p className="text-stone-600">Tap or focus a fact to see its source.</p>
      </div>
      {groups.map(({ title, facts }) => (
        <div key={title}>
          <h4 className="mb-1 font-medium">{title}</h4>
          <div className="flex flex-wrap gap-1.5">
            {!facts.length && <span className="text-stone-600">Unknown</span>}
            {facts.map((fact) => (
              <button
                key={fact.value}
                {...actions(fact)}
                className="rounded-xl bg-teal-50 px-3 py-2 text-left font-medium text-teal-900 aria-pressed:bg-teal-800 aria-pressed:text-white"
              >
                {fact.value}
              </button>
            ))}
          </div>
          {selected && facts.includes(selected) && (
            <blockquote
              className="mt-2 rounded-lg border-l-2 border-amber-400 bg-amber-50 p-3"
              role="status"
            >
              <p className="mb-1 text-xs font-semibold text-stone-600">
                Redacted excerpt
              </p>
              {selected.excerpt.slice(0, selected.start)}
              <mark className="rounded bg-amber-200 text-stone-950">
                {selected.excerpt.slice(selected.start, selected.end)}
              </mark>
              {selected.excerpt.slice(selected.end)}
            </blockquote>
          )}
        </div>
      ))}
      {profile.experience.length > 0 && (
        <p className="text-xs text-stone-600">Overlapping months count once.</p>
      )}
    </section>
  )
}
