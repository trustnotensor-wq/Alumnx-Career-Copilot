import type { Turn } from "@/features/chat/use-chat"

const Excerpt = ({body}:{body:string}) => {
  const [header,row,extra]=body.split("\n")
  if (!row || extra) return <p>{body}</p>
  const fields=row.split(" | ")
  if (header.startsWith("Program | Who it is for | Fee") && fields.length===3)
    return (
      <div>
        <p className="font-medium">{fields[0]}</p>
        <strong className="my-1 block text-teal-900">{fields[2]}</strong>
        <p className="text-sm text-slate-600">{fields[1]}</p>
      </div>
    )
  if (header.startsWith("Week | Theme and dates | Daily topics") && fields.length>=4) {
    const topics=fields.slice(2,-1).join(" · ").split("•").map(t=>t.trim()).filter(Boolean)
    return (
      <div>
        <p className="font-semibold">{fields[0]} · {fields[1]}</p>
        <ul className="my-2 list-disc space-y-1 pl-5 marker:text-teal-700">
          {topics.map((topic,i)=><li key={i}>{topic}</li>)}
        </ul>
        <p className="text-sm text-slate-600">{fields.at(-1)}</p>
      </div>
    )
  }
  if (fields.length===2 && /^(When |Website |Area )/.test(header))
    return <p><strong>{fields[0]}</strong> · {fields[1]}</p>
  return <p>{body}</p>
}

export const ProgramReply = ({turn}:{turn:Turn}) =>
  turn.citations?.length && turn.reply===turn.citations.map(c=>c.excerpt).join("\n\n")
    ? <div className="space-y-3">{turn.citations.map(c=><Excerpt key={c.id} body={c.excerpt}/>)}</div>
    : <p>{turn.reply}</p>
