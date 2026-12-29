import type { Pool } from "pg"
import type { Budget } from "@/server/model/budget"

// Anonymous rolling quota. These counters intentionally survive conversation
// deletion. The attempt ledger remains authoritative for candidate receipts.
export const budgetSchema = `
  CREATE TABLE IF NOT EXISTS gemini_reservations (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    at timestamptz NOT NULL DEFAULT clock_timestamp(),
    tokens bigint NOT NULL,
    background boolean NOT NULL DEFAULT false,
    active boolean NOT NULL DEFAULT true,
    usd numeric NOT NULL
  );
  CREATE INDEX IF NOT EXISTS reservation_window ON gemini_reservations(at);
  CREATE TABLE IF NOT EXISTS gemini_totals (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    requests bigint NOT NULL DEFAULT 0,
    usd numeric NOT NULL DEFAULT 0
  );
  ALTER TABLE gemini_totals ADD COLUMN IF NOT EXISTS retry_at timestamptz;
  -- Only the first migration can seed the singleton. Old receipts do not
  -- contain reservation ceilings or exact foreground dispatch times.
  WITH legacy AS (
    SELECT CASE WHEN detail->>'stage'='sentiment'
                  THEN COALESCE(s.dispatched_at,t.deadline)
                  ELSE t.deadline END AS at,
           (detail->>'cost')::numeric AS usd,
           (detail->>'inputTokens')::bigint + (detail->>'outputTokens')::bigint
            + COALESCE((SELECT sum(value::bigint)
                        FROM jsonb_each_text(detail->'categories')),0) AS tokens
    FROM model_attempts a JOIN turns t ON t.id=a.turn_id
    LEFT JOIN sentiment s ON s.turn_id=a.turn_id
    WHERE NOT EXISTS (SELECT 1 FROM gemini_totals)
      AND detail->>'source'='measured' AND detail->>'currency'='USD'
      AND detail->>'cost' IS NOT NULL
  ), recent AS (
    SELECT * FROM legacy WHERE at>now()-interval '24 hours'
  ), seeded AS (
    INSERT INTO gemini_totals(requests,usd)
    SELECT count(*),COALESCE(sum(usd),0) FROM recent
    ON CONFLICT DO NOTHING RETURNING singleton
  )
  INSERT INTO gemini_reservations(at,usd,tokens,active)
  SELECT at,usd,tokens,false FROM recent CROSS JOIN seeded;
`

export const durableBudget =
  (pool: Pool, limits: Required<Budget>) =>
  async (tokens: number, cost: number, background: boolean) => {
    const share = background ? 0.8 : 1
    const db = await pool.connect()
    let id: string
    try {
      // Serialize only admission. The lock and connection end before dispatch.
      // The minute window doubles as a crash lease, longer than a 25s turn.
      // The singleton avoids a full-day scan on every request.
      await db.query(`
        BEGIN;
        SET LOCAL lock_timeout = '500ms';
        LOCK TABLE gemini_reservations IN SHARE ROW EXCLUSIVE MODE;
        WITH expired AS (
          DELETE FROM gemini_reservations WHERE at <= now()-interval '24 hours'
          RETURNING usd
        )
        UPDATE gemini_totals SET requests=requests-(SELECT count(*) FROM expired),
          usd=usd-(SELECT COALESCE(sum(usd),0) FROM expired)
        WHERE EXISTS (SELECT 1 FROM expired)`)
      const result = await db.query<{ id: string }>(
        `
        WITH admitted AS (
          UPDATE gemini_totals SET requests=requests+1, usd=usd+$2
          WHERE (retry_at IS NULL OR retry_at <= now()) AND requests+1 <= $3::numeric AND usd+$2 <= $4
            AND (SELECT count(*)+1 <= $5::numeric
              AND COALESCE(sum(tokens),0)+$1::bigint <= $6::numeric
              AND count(*) FILTER (WHERE active) < CASE WHEN $7 THEN 5 ELSE 6 END
              AND (NOT $7 OR count(*) FILTER (WHERE active AND background)=0)
              FROM gemini_reservations WHERE at > now()-interval '1 minute')
          RETURNING singleton
        )
        INSERT INTO gemini_reservations(tokens,usd,background)
        SELECT $1,$2,$7 FROM admitted RETURNING id`,
        [
          tokens,
          cost,
          limits.requestsPerDay * share,
          limits.spendPerDay * share,
          limits.requestsPerMinute * share,
          limits.tokensPerMinute * share,
          background,
        ],
      )
      await db.query("COMMIT")
      id = result.rows[0]?.id
    } catch {
      await db.query("ROLLBACK")
      throw Error("Model budget unavailable")
    } finally {
      db.release()
    }
    if (!id) throw Error("Model budget exhausted")

    return async (
      actualTokens = tokens,
      actualCost = cost,
      retryAfterMs = 0,
    ) => {
      await pool.query(
        `
        WITH settled AS (
          UPDATE gemini_reservations SET tokens=$2, usd=$3, active=false WHERE id=$1 AND active RETURNING id
        )
        UPDATE gemini_totals SET usd=usd-$4::numeric+$3,
          retry_at=CASE WHEN $5::double precision>0 THEN
            GREATEST(retry_at,now()+$5*interval '1 millisecond') ELSE retry_at END
        WHERE EXISTS (SELECT 1 FROM settled)`,
        [id, actualTokens, actualCost, cost, retryAfterMs],
      )
    }
  }
