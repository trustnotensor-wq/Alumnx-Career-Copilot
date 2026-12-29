// Evidence lives in the version-checked turn decision. Only the server sees
// this digest, used to distinguish an exact retry from changed file content.
export const profileSchema = `
  ALTER TABLE turns ADD COLUMN IF NOT EXISTS attachment_digest text;
  CREATE INDEX IF NOT EXISTS profile_revisions ON turns(thread_id, seq DESC)
    WHERE status='completed' AND decision ? 'profile';
`
