export const usageSchema = `
  ALTER TABLE turns ADD COLUMN IF NOT EXISTS decision jsonb;
  CREATE TABLE IF NOT EXISTS model_attempts (
    id uuid PRIMARY KEY,
    turn_id uuid NOT NULL REFERENCES turns(id) ON DELETE CASCADE,
    detail jsonb NOT NULL,
    CHECK (detail->>'id' = id::text AND detail->>'turnId' = turn_id::text)
  );
  CREATE INDEX IF NOT EXISTS turn_attempts ON model_attempts(turn_id);
`
