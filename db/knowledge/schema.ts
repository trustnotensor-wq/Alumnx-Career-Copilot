export const knowledgeSchema = `
  CREATE TABLE IF NOT EXISTS kb_revisions (
    id text PRIMARY KEY,
    reviewed date NOT NULL,
    source text NOT NULL,
    active boolean NOT NULL DEFAULT false
  );
  CREATE UNIQUE INDEX IF NOT EXISTS one_active_kb ON kb_revisions(active) WHERE active;
  CREATE TABLE IF NOT EXISTS kb_sections (
    revision text NOT NULL REFERENCES kb_revisions,
    id text NOT NULL,
    heading text NOT NULL,
    program text,
    week integer,
    body text NOT NULL,
    PRIMARY KEY (revision, id)
  );
  CREATE INDEX IF NOT EXISTS kb_search ON kb_sections
    USING gin (to_tsvector('simple',heading || ' ' || body));
`

export const officialSource =
  "https://docs.google.com/document/d/12lz4L7rbOod86ouZ_ir5pd_uwySbnuw6uUKwNaZcd84/edit?usp=sharing"
