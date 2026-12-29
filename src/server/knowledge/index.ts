import { compareSchedule } from "@/server/knowledge/timetable"
import type { Pool } from "pg"
import { officialSource } from "@db/knowledge/schema"
import { createSectionCache } from "@/server/knowledge/cache"
import { retrieve } from "@/server/knowledge/retrieve"

type Revision = { revision: string; source: string; reviewed: string }
export type Citation = Revision & {
  id: string
  heading: string
  program: string | null
  week: number | null
  excerpt: string
}
export type KnowledgeAnswer = {
  examined?: Revision
  reply: string
  citations: Citation[]
  evidence: string[]
  knowledgeStatus: "found" | "missing" | "conflict" | "clarify" | "unavailable"
  clarification: string | null
}

const missing = "I couldn’t find that in the Alumnx Knowledge Base."

const unavailable = async (): Promise<KnowledgeAnswer> => ({
  reply:
    "The Alumnx Knowledge Base is temporarily unavailable. Please try again shortly.",
  knowledgeStatus: "unavailable",
  citations: [],
  evidence: [],
  clarification: null,
})

export const createKnowledge = (db: Pool) => {
  const cache = createSectionCache(
    async (revision, id) =>
      (
        await db.query(
          "SELECT id,heading,program,week,body FROM kb_sections WHERE revision=$1 AND id=$2",
          [revision, id],
        )
      ).rows[0],
  )
  return async (recent: string[]) => {
    const snapshot = await db
      .query<Revision>(
        "SELECT id AS revision,source,reviewed::text FROM kb_revisions WHERE active AND source=$1",
        [officialSource],
      )
      .then((result) => result.rows[0])
      .catch(() => undefined)
    if (!snapshot) return unavailable
    const read = cache.open(snapshot.source, snapshot.revision)
    const answer = async (text: string): Promise<KnowledgeAnswer> => {
      const match = await retrieve(db, snapshot.revision, text, recent)
      if (match.status !== "found") {
        const clarification =
          match.question ??
          (match.status === "conflict"
            ? "The Knowledge Base has conflicting information. Which program or cohort do you mean?"
            : null)
        return {
          examined: snapshot,
          reply: clarification ?? missing,
          knowledgeStatus: match.status,
          citations: [],
          evidence: [],
          clarification,
        }
      }
      if (!match.ids.length) return unavailable()
      const citations = await Promise.all(
        match.ids.map(async (id) => {
          const { body, ...section } = await read(id)
          return { ...snapshot, ...section, excerpt: body }
        }),
      )
      return {
        reply:
          compareSchedule(
            text,
            citations.map((c) => c.excerpt),
          ) ?? citations.map((row) => row.excerpt).join("\n\n"),
        citations,
        evidence: match.ids,
        knowledgeStatus: match.status,
        clarification: match.question ?? null,
      }
    }
    return (text: string) => answer(text).catch(unavailable)
  }
}
