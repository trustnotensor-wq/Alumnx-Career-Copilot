import type { Comparison } from "@/server/jobs/compare"

const Changes = ({ rows }: { rows: string[] }) =>
  rows.length ? (
    <ul className="mt-1 space-y-1">
      {rows.map((row, i) => (
        <li key={i}>{row}</li>
      ))}
    </ul>
  ) : (
    <p className="text-stone-600">None</p>
  )

export const FilterComparison = ({
  comparison,
}: {
  comparison: Comparison
}) => (
  <section aria-label="Filter comparison" className="mt-3 space-y-3 text-sm">
    <dl className="grid gap-px overflow-hidden rounded-xl bg-stone-200 ring-1 ring-stone-200 sm:grid-cols-2">
      <div className="bg-stone-50 p-3">
        <dt className="text-xs font-semibold text-stone-600">Before</dt>
        <dd className="mt-1">{comparison.before}</dd>
      </div>
      <div className="bg-teal-50 p-3">
        <dt className="text-xs font-semibold text-teal-800">After</dt>
        <dd className="mt-1">{comparison.after}</dd>
      </div>
    </dl>
    <div>
      <h4 className="font-semibold text-teal-900">Newly eligible</h4>
      <Changes rows={comparison.added} />
    </div>
    <div>
      <h4 className="font-semibold text-stone-800">No longer eligible</h4>
      <Changes rows={comparison.removed} />
    </div>
    {!!comparison.blocked.length && (
      <details>
        <summary className="cursor-pointer font-semibold text-stone-800">
          Still blocked · {comparison.blocked.length}
        </summary>
        <Changes rows={comparison.blocked} />
      </details>
    )}
    {!!comparison.unresolved.length && (
      <details>
        <summary className="cursor-pointer font-semibold text-amber-900">
          Needs confirmation · {comparison.unresolved.length}
        </summary>
        <Changes rows={comparison.unresolved} />
      </details>
    )}
  </section>
)
