import type { Pool } from "pg"
import type { Attempt } from "@/server/model"

export const recordAttempt =
  (db: Pool, turnId: string) => async (attempt: Attempt) => {
    if (attempt.turnId !== turnId) throw Error("Invalid attempt owner")
    const values = [attempt.id, turnId, attempt]
    if (attempt.result === "pending") {
      const inserted = await db.query(
        `INSERT INTO model_attempts(id,turn_id,detail)
         SELECT $1,id,$3 FROM turns WHERE id=$2 AND
         (status='pending' AND deadline>clock_timestamp()
          OR status='completed' AND $4='sentiment')`,
        [...values, attempt.stage],
      )
      if (!inserted.rowCount) throw Error("Turn unavailable")
      return
    }
    // A paid result can arrive after expiry. Never resurrect a deleted turn.
    await db.query(
      `UPDATE model_attempts SET detail=$3
       WHERE id=$1 AND turn_id=$2 AND detail->>'result'='pending'`,
      values,
    )
  }

export const attemptList = `(
  SELECT jsonb_build_object(
    'attempts',COALESCE(jsonb_agg(detail),'[]'::jsonb),
    'attemptIds',COALESCE(jsonb_agg(id),'[]'::jsonb)
  ) FROM (
    SELECT id,detail FROM model_attempts WHERE turn_id=turns.id
    ORDER BY detail->>'stage'='sentiment', (detail->>'attempt')::int
  ) ordered_attempts
)`
