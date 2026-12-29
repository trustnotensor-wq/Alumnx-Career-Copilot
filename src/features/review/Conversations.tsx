import type { Report } from "@/server/review/report"
import { Costs } from "@/features/review/Overview"

type Trace = Report["conversations"][number]["turns"][number]
const label = (value: string) => value==="unhappy" ? "Not happy" : value
const sentiment = (turn:Trace) =>
  turn.human ? "Human · "+label(turn.human) :
  turn.inferred ? "AI · "+(turn.assessmentSource ?? "unknown source")+" · "+label(turn.inferred) :
  turn.state!=="completed" ? "No reply" : turn.waiting ? "Pending" : "Unknown"

const TraceRow = ({turn}:{turn:Trace}) => (
  <li className="grid gap-2 border-t border-stone-200 py-4 text-sm md:grid-cols-[1fr_2fr]">
    <div>
      <p className="font-semibold capitalize">{turn.category} · {turn.state}</p>
      <p>{sentiment(turn)}</p>
      <p className="text-xs text-slate-600">{turn.elapsed===null?"Timing unavailable":turn.elapsed+" ms"}</p>
    </div>
    <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
      {turn.retrieval && <p>Knowledge · {turn.retrieval}</p>}
      {!!turn.evidence.length && <p>Sources · {turn.evidence.join(", ")}</p>}
      {turn.tools.map((tool,i)=><p key={i}>{tool.tool} · {tool.result} · {tool.ms} ms</p>)}
      {turn.matches!==null && <p>{turn.matches} jobs shown {turn.jobs && "· "+turn.jobs}</p>}
      {turn.calls.map((call,i)=><p key={i}>{call.stage} #{call.attempt} · {call.source} · {call.result} · {call.latencyMs} ms</p>)}
      <Costs groups={turn.usage}/>
    </div>
  </li>
)

export const Conversations = ({data}:{data:Report}) => (
  <section className="rounded-xl border border-stone-200 bg-white px-5 sm:px-7">
    <h2 className="py-5 text-xl font-semibold">Conversations · {data.conversations.length}</h2>
    {!data.count && <p className="pb-6">No turns recorded yet.</p>}
    {data.conversations.map(chat=>(
      <details key={chat.code} className="border-t border-stone-200 py-1">
        <summary className="min-h-11 cursor-pointer py-3">
          <span className="float-right text-xs text-slate-600">{chat.turns.length} turns</span>
          <span className="font-mono text-sm text-teal-800">{chat.code}</span>
          <span className="ml-3 text-sm">Latest · {chat.turns[0].category}</span>
        </summary>
        <div className="py-3"><Costs groups={chat.usage}/></div>
        <ol>{chat.turns.map((turn,i)=><TraceRow turn={turn} key={i}/>)}</ol>
      </details>
    ))}
  </section>
)
