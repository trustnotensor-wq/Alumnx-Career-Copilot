import {
  candidateSections,
  matchesQualifiers,
} from "@/server/knowledge/candidates"
import { compareSchedule } from "@/server/knowledge/timetable"
import { lessonFollowUp } from "@/server/knowledge/contextual"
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

type Selector = (
  rows: { id: string; heading: string; body: string }[],
  previous: string,
) => Promise<string[]>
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
    const answer = async (
      text: string,
      choose?: Selector,
    ): Promise<KnowledgeAnswer> => {
      let match = await retrieve(db, snapshot.revision, text, recent)
      if (
        match.status === "missing" &&
        !match.scoped &&
        choose &&
        text.length <= 1000 &&
        !lessonFollowUp(text, recent.at(-1) ?? "")
      ) {
        const previous =
          /^(?:and|what about|how about|also|so)\b|\b(?:it|this|theirs|them|they|its|that|there|those|these|he|she|him|his|her|i also|we also)\b/i.test(
            text,
          )
            ? (recent.at(-1) ?? "")
            : ""
        const candidates = await candidateSections(
          db,
          snapshot.revision,
          text,
          previous,
        )
        if (candidates.length && matchesQualifiers(text, candidates)) {
          const ids = await choose(candidates, previous).catch(
            (): string[] => [],
          )
          const selected = candidates.filter((c) => ids.includes(c.id))
          if (
            ids.length > 0 &&
            ids.length <= 4 &&
            selected.length === ids.length &&
            matchesQualifiers(text, selected)
          )
            match = { status: "found", ids }
        }
      }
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
    return (text: string, choose?: Selector) =>
      answer(text, choose).catch(unavailable)
  }
}
