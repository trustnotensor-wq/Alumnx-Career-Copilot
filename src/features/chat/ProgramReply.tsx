import type { Turn } from "@/features/chat/use-chat"

const Excerpt = ({ body }: { body: string }) => {
  const [header, row, extra] = body.split("\n")
  if (!row) {
    const items = header.split(" | ")
    if (items.length > 1)
      return (
        <ul className="list-disc space-y-1 pl-5 marker:text-teal-700">
          {items.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      )
    return <p>{body.replace(/^\* /, "")}</p>
  }
  if (extra) return <p>{body}</p>
  if (row.startsWith("“"))
    return (
      <figure>
        <figcaption className="font-semibold">{header}</figcaption>
        <blockquote className="mt-1 border-l-2 border-teal-300 pl-3 text-slate-700">
          {row}
        </blockquote>
      </figure>
    )
  const fields = row.split(" | ")
  const plans = header.split("|").map((field) => field.trim())
  if (
    header.startsWith("| Standard ") &&
    fields.length === 3 &&
    plans.length === 3
  )
    return (
      <div>
        <p className="font-semibold">{fields[0]}</p>
        <dl className="mt-1 divide-y divide-stone-200 text-sm">
          {plans.slice(1).map((plan, i) => (
            <div
              key={plan}
              className="flex items-baseline justify-between gap-4 py-1"
            >
              <dt className="text-slate-700">{plan}</dt>
              <dd className="shrink-0 font-semibold text-teal-900">
                {fields[i + 1]}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    )
  if (header.startsWith("Program | Who it is for | Fee") && fields.length === 3)
    return (
      <div>
        <p className="font-medium">{fields[0]}</p>
        <strong className="my-1 block text-teal-900">{fields[2]}</strong>
        <p className="text-sm text-slate-600">{fields[1]}</p>
      </div>
    )
  if (
    header.startsWith("Week | Theme and dates | Daily topics") &&
    fields.length >= 4
  ) {
    const topics = fields
      .slice(2, -1)
      .join(" · ")
      .split("•")
      .map((t) => t.trim())
      .filter(Boolean)
    return (
      <div>
        <p className="font-semibold">
          {fields[0]} · {fields[1]}
        </p>
        <ul className="my-2 list-disc space-y-1 pl-5 marker:text-teal-700">
          {topics.map((topic, i) => (
            <li key={i}>{topic}</li>
          ))}
        </ul>
        <p className="text-sm text-slate-600">{fields.at(-1)}</p>
      </div>
    )
  }
  if (
    fields.length === 2 &&
    /^(When|Website|Area|Stage|Key ingredients|Rank|Step) \|/.test(header)
  )
    return (
      <div>
        <strong className="block text-teal-900">{fields[0]}</strong>
        <p>{fields[1]}</p>
      </div>
    )
  if (header === "Role | Main focus | Typical tools" && fields.length === 3)
    return (
      <div>
        <strong className="text-teal-900">{fields[0]}</strong>
        <p>{fields[1]}</p>
        <p className="mt-1 text-sm text-slate-600">
          Typical tools · {fields[2]}
        </p>
      </div>
    )
  if (header === "# | Project | Domain" && fields.length === 3)
    return (
      <div>
        <strong>
          {fields[0]}. {fields[1]}
        </strong>
        <p className="text-sm text-slate-600">{fields[2]}</p>
      </div>
    )
  return <p>{body}</p>
}

export const ProgramReply = ({ turn }: { turn: Turn }) => {
  const parts = turn.reply?.split("\n\n")
  if (!parts || parts.length !== turn.citations?.length)
    return <p>{turn.reply}</p>
  return (
    <div className="divide-y divide-stone-200 leading-relaxed">
      {turn.citations.map(({ id, excerpt }, i) => (
        <div key={id} className="py-2 first:pt-0 last:pb-0">
          {parts[i] === excerpt ? (
            <Excerpt body={excerpt} />
          ) : (
            <p>{parts[i]}</p>
          )}
        </div>
      ))}
    </div>
  )
}
