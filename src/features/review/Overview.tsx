import type { Report } from "@/server/review/report"

const percent = (n:number,d:number) => d ? Math.round(100*n/d)+"%" : "Unavailable"

export const Costs = ({groups}:{groups:Report["usage"]}) => (
  <div className="space-y-2 text-xs leading-5 tabular-nums text-slate-600">
    {!groups.length && "No recorded model attempts"}
    {groups.map(group=>(
      <details key={group.label+group.total+group.tokens}>
        <summary className="min-h-6 cursor-pointer">
          {group.label} · {group.total} · {group.tokens}
        </summary>
        {group.stages.map(s=><p className="pl-3" key={s.stage}>{s.stage} · {s.total} · {s.tokens}</p>)}
      </details>
    ))}
  </div>
)

const Feedback = ({title,votes}:{title:string;votes:Report["human"]}) => (
  <section className="min-w-0">
    <h3 className="flex flex-wrap justify-between gap-x-2 font-semibold">{title}<span>{votes.total}</span></h3>
    <div className="my-3 flex h-3 overflow-hidden rounded-sm bg-stone-100" aria-hidden>
      {[votes.happy,votes.neutral,votes.unhappy].map((n,i)=>(
        <span key={i} className={["bg-teal-700","bg-slate-400","bg-orange-600"][i]}
          style={{width:votes.total?percent(n,votes.total):0}}/>
      ))}
    </div>
    <div className="flex flex-wrap gap-x-4 text-sm">
      <span className="text-teal-800">Happy {votes.happy}</span>
      <span className="text-slate-600">Neutral {votes.neutral}</span>
      <span className="text-orange-800">Not happy {votes.unhappy}</span>
    </div>
  </section>
)

export const Overview = ({data}:{data:Report}) => (
  <>
    <dl className="grid grid-cols-1 min-[22rem]:grid-cols-2 gap-5 border-y border-teal-900/20 py-6 sm:grid-cols-4">
      {[
        ["Completed replies",data.completed+" / "+data.count],
        ["Vote coverage",percent(data.human.total,data.completed)],
        ["Happy among human ratings",percent(data.human.happy,data.human.total)],
        ["p95 · "+data.timed+" timed turns",data.p95===null?"Unavailable":data.p95+" ms"],
      ].map(([label,n])=>(
        <div key={label}><dt className="text-sm text-slate-600">{label}</dt>
          <dd className="mt-1 text-xl font-semibold tracking-tight tabular-nums sm:text-2xl">{n}</dd>
        </div>
      ))}
    </dl>
    <div className="grid gap-8 py-8 md:grid-cols-2">
      <section className="space-y-6">
        <h2 className="text-xl font-semibold">Reply sentiment</h2>
        <Feedback title="Human Provided" votes={data.human}/>
        <Feedback title="AI Evaluated · measured" votes={data.measured}/>
        {(data.simulated.total>0 || !data.measured.total) && (
          <Feedback title="AI Evaluated · simulated" votes={data.simulated}/>
        )}
        <p className="text-sm text-slate-600">{data.waiting} pending · {data.unknown} unknown. A human vote replaces any inferred label.</p>
      </section>
      <section>
        <h2 className="mb-3 text-xl font-semibold">Question types</h2>
        {data.categories.map(c=>(
          <details className="border-b border-stone-200 py-2" key={c.name}>
            <summary className="min-h-8 cursor-pointer text-sm capitalize">
              <span className="float-right font-semibold tabular-nums">{c.count}</span>{c.name}
              <span className="mt-1 block h-1 bg-teal-600" style={{width:percent(c.count,data.count)}}/>
            </summary>
            <Costs groups={c.usage}/>
          </details>
        ))}
        <h3 className="mb-1 mt-5 font-semibold">Tokens and estimated cost</h3>
        <Costs groups={data.usage}/>
      </section>
    </div>
  </>
)
