import { budgetSchema } from "@db/usage/budget"
import { sentimentSchema } from "@db/sentiment/schema"
import { profileSchema } from "@db/profile/schema"
import { knowledgeSchema } from "@db/knowledge/schema"
import { seedKnowledge } from "@/server/knowledge/import"
import { usageSchema } from "@db/usage/schema"
import { Pool } from "pg"

export const migrate = async (pool: Pool) => {
  await pool.query(`
    BEGIN;
    CREATE TABLE IF NOT EXISTS guest_sessions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      token_hash text UNIQUE NOT NULL,
      expires_at timestamptz NOT NULL
    );
    CREATE TABLE IF NOT EXISTS threads (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      owner_id uuid NOT NULL REFERENCES guest_sessions ON DELETE CASCADE,
      title text NOT NULL DEFAULT 'New conversation',
      version integer NOT NULL DEFAULT 0,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS owner_history ON threads(owner_id, updated_at DESC);
    CREATE TABLE IF NOT EXISTS turns (
      seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      id uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(),
      thread_id uuid NOT NULL REFERENCES threads ON DELETE CASCADE,
      request_id uuid NOT NULL,
      text text NOT NULL,
      status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','expired','completed','failed')),
      reply text,
      base_version integer NOT NULL,
      created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
      deadline timestamptz NOT NULL,
      UNIQUE(thread_id,request_id),
      CHECK ((status='completed') = (reply IS NOT NULL))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_writer ON turns(thread_id) WHERE status='pending';
    CREATE INDEX IF NOT EXISTS ordered_turns ON turns(thread_id,seq);
    ${usageSchema}
    ${profileSchema}
    ${knowledgeSchema}
    CREATE TABLE IF NOT EXISTS feedback (
      turn_id uuid PRIMARY KEY REFERENCES turns(id) ON DELETE CASCADE,
      rating text NOT NULL CHECK (rating IN ('happy', 'neutral', 'unhappy')),
      updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
    );
    ALTER TABLE turns ADD COLUMN IF NOT EXISTS finished_at timestamptz;
    ALTER TABLE turns ADD COLUMN IF NOT EXISTS tool_trace jsonb;
    ALTER TABLE turns ADD COLUMN IF NOT EXISTS model_source text NOT NULL DEFAULT 'simulated'
      CHECK(model_source IN ('simulated','measured'));
    ${sentimentSchema}
    ${budgetSchema}
    COMMIT;
  `)
  await seedKnowledge(pool)
}

if (import.meta.main) {
  if (!process.env.DATABASE_URL) throw Error("Missing DATABASE_URL")
  const pool = new Pool({ connectionString: process.env.DATABASE_URL })
  await migrate(pool).finally(() => pool.end())
}
