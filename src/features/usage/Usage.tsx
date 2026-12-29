import type { Attempt } from "@/server/model"
import { summarizeUsage } from "@/features/usage/summary"

type Props = { label?: string; direct: boolean; attempts: Attempt[] }

export const Usage = ({ label, attempts, direct }: Props) => (
  <div className="mt-2 space-y-2 text-xs leading-5 text-teal-950/80 tabular-nums">
    {direct && !attempts.length && (
      <p>{label ?? "Conversation"} · No model calls · No model charge</p>
    )}
    {summarizeUsage(attempts).map((group) => (
      <details key={group.key}>
        <summary className="cursor-pointer hover:underline">
          {label ?? "Conversation"} · {group.label} estimate · {group.total}
        </summary>
        {(!label || group.attempts.length > 1) && <p>{group.tokens}</p>}
        {(!label || group.attempts.length > 1) &&
          group.stages.map((item) => (
            <p key={item.stage}>
              {item.stage} · {item.tokens} · {item.total}
            </p>
          ))}
        {label &&
          group.attempts.map((item) => (
            <div key={item.id} className="mt-1 border-l-2 border-teal-200 pl-2">
              <p>
                {item.stage} · Attempt {item.attempt} · {item.model} ·{" "}
                {item.result}
              </p>
              <p>
                {item.tokens} · {item.total} · {item.priceVersion}
              </p>
            </div>
          ))}
      </details>
    ))}
  </div>
)
