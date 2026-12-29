// Queue metadata and the reply commit together. Existing conversations are
// deliberately not backfilled: migration must never initiate historical spend.
export const sentimentSchema = `
  CREATE TABLE IF NOT EXISTS sentiment (
    turn_id uuid PRIMARY KEY REFERENCES turns(id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'pending'
      CHECK (status IN ('pending','running','evaluated','unknown','voted')),
    rating text CHECK (rating IN ('happy','neutral','unhappy')),
    created_at timestamptz NOT NULL DEFAULT now(),
    due_at timestamptz NOT NULL DEFAULT now() + interval '30 seconds',
    lease_id uuid,
    lease_until timestamptz,
    failures integer NOT NULL DEFAULT 0,
    dispatched_at timestamptz,
    observed_at timestamptz,
    CHECK ((status='evaluated') = (rating IS NOT NULL)),
    CHECK ((status='running') = (lease_id IS NOT NULL AND lease_until IS NOT NULL))
  );
  CREATE INDEX IF NOT EXISTS due_sentiment ON sentiment(due_at,created_at)
    WHERE status='pending';
  CREATE UNIQUE INDEX IF NOT EXISTS single_sentiment_worker ON sentiment(status)
    WHERE status='running';

  CREATE OR REPLACE FUNCTION queue_sentiment() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    INSERT INTO sentiment(turn_id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
    RETURN NEW;
  END $$;
  DROP TRIGGER IF EXISTS enqueue_sentiment ON turns;
  CREATE TRIGGER enqueue_sentiment AFTER INSERT OR UPDATE OF status ON turns
    FOR EACH ROW WHEN (NEW.status='completed') EXECUTE FUNCTION queue_sentiment();

  CREATE OR REPLACE FUNCTION supersede_sentiment() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    UPDATE sentiment SET status='voted',rating=NULL,lease_id=NULL,lease_until=NULL
      WHERE turn_id=NEW.turn_id;
    RETURN NEW;
  END $$;
  DROP TRIGGER IF EXISTS human_feedback_wins ON feedback;
  CREATE TRIGGER human_feedback_wins AFTER INSERT OR UPDATE OF rating ON feedback
    FOR EACH ROW EXECUTE FUNCTION supersede_sentiment();
`
