import type { RankedJob } from "@/server/jobs/rank"

// Stored atomically in turns.decision JSONB alongside displayed jobs and card IDs.
export type Snapshot = {
  revision: number
  coverage: string
  retrievedAt: string
  uncertain: RankedJob[]
  excluded: RankedJob[]
  remaining: RankedJob[]
}
