import { afterAll, beforeAll, expect, test } from "bun:test"
import { Pool } from "pg"
import { retrieve } from "@/server/knowledge/retrieve"

const connectionString = process.env.TEST_DATABASE_URL
if (!connectionString || !new URL(connectionString).pathname.endsWith("_test"))
  throw Error("Use a dedicated TEST_DATABASE_URL ending in _test")
const pool = new Pool({ connectionString, max: 1 })
beforeAll(async () => {
  await pool.query(`CREATE TEMP TABLE kb_sections(
    revision text,id text,heading text,program text,week integer,body text
  )`)
  await pool.query(`INSERT INTO kb_sections VALUES
    ('rev1','org','1. About Alumnx AI Labs',null,null,'Alumnx AI Labs was founded by Vijender Pochampally.'),
    ('rev1','bio','2. About Vijender Pochampally',null,null,'Founder and CEO, Alumnx AI Labs.'),
    ('rev1','contact','1. About Alumnx AI Labs › Contact',null,null,'Email | support@alumnx.com'),
    ('rev2','org','1. About Alumnx AI Labs',null,null,'Other public facts only.')`)
})
afterAll(async () => {
  await pool.end()
})

const ask = (text: string, recent: string[] = []) =>
  retrieve(pool, "rev1", text, recent)
test("rank exact founder and contact evidence within the requested revision", async () => {
  expect((await ask("Who founded Alumnx?")).ids).toEqual(["org"])
  expect((await ask("Who is the CEO?")).ids).toEqual(["bio"])
  expect((await ask("What's the support email?")).ids).toEqual(["contact"])
  expect((await retrieve(pool, "rev2", "Who founded Alumnx?", [])).status).toBe(
    "missing",
  )
})

test("lesson matching requires every skill within a curriculum week and refuses an unrelated proposed citation", async () => {
  await pool.query(`INSERT INTO kb_sections VALUES
    ('rev1','two','3. Our programs › 3.1 AI FDE Accelerator › Curriculum','AI FDE Accelerator',2,'Week 2 | Build agents using LangChain, LangGraph'),
    ('rev1','six','3. Our programs › 3.1 AI FDE Accelerator › Curriculum','AI FDE Accelerator',6,'Week 6 | Model Context Protocol (MCP)'),
    ('rev1','other','4. Careers',null,null,'LangGraph MCP pytest')`)
  expect((await ask("Where do you teach LangGraph?")).ids).toEqual(["two"])
  expect(
    (await ask("And MCP?", ["Where do you teach LangGraph?"])).ids,
  ).toEqual(["six"])
  expect((await ask("Which week covers pytest?")).status).toBe("missing")
  expect((await ask("Which week covers LangGraph and pytest?")).status).toBe(
    "missing",
  )
  expect(
    (await retrieve(pool, "rev1", "Which week covers MCP?", [], "two")).ids,
  ).toEqual([])
})

test("narrow plan fees, use scoped follow-ups and abstain from unrelated or conflicting prices", async () => {
  await pool.query(`INSERT INTO kb_sections VALUES
    ('rev1','std','3. Our programs','AI FDE Accelerator',null,E'Program | Fee (per participant)\nAI FDE Accelerator (Standard) | ₹20,060 incl. GST'),
    ('rev1','plus','3. Our programs','AI FDE Accelerator',null,E'Program | Fee (per participant)\nAI FDE Accelerator with Placement Support | Everything in Standard | ₹25,000 incl. GST'),
    ('rev1','mentor','3. Our programs','Personalised AI Mentorship',null,E'Program | Fee (per participant)\nPersonalised AI Mentorship | ₹1,25,000'),
    ('rev1','dates','3. Our programs › 3.1 AI FDE Accelerator','AI FDE Accelerator',null,'18 Jan to 26 Feb 2027 6 weeks, live | 9 to 10 PM IST live sessions')`)
  const fee = "How much is the Standard AI FDE Accelerator fee?"
  expect((await ask(fee)).ids).toEqual(["std"])
  expect((await ask("And with placement support?", [fee])).ids).toEqual([
    "plus",
  ])
  expect((await ask("What does mentorship cost?")).ids).toEqual(["mentor"])
  expect((await ask("What is the fee?")).status).toBe("clarify")
  expect((await ask("What is the cancellation fee?")).status).toBe("missing")
  const dates = "When does the AI FDE Accelerator cohort start and finish?"
  expect((await ask(dates)).ids).toEqual(["dates"])
  expect((await ask("And how long is it?", [dates])).ids).toEqual(["dates"])
  await pool.query(
    `INSERT INTO kb_sections SELECT revision,'conflicting',heading,program,week,replace(body,'20,060','99,000') FROM kb_sections WHERE id='std'`,
  )
  expect((await ask(fee)).status).toBe("conflict")
})

test("individual outcomes require evidence for the named person; reject invented alumni and universal promises", async () => {
  await pool.query(`INSERT INTO kb_sections VALUES
    ('rev1','person','5. Projects › 5.6 Success stories',null,null,E'Deepanshu Sonwane Artificial Intelligence Engineer, DataBeat\n“Projects gave me skills.”'),
    ('rev1','note','3. Our programs › 3.1 AI FDE Accelerator','AI FDE Accelerator',null,'We do not guarantee a job.')`)
  expect((await ask("What did Deepanshu Sonwane say?")).ids).toEqual(["person"])
  expect((await ask("What role did Deepanshu Sonwane land?")).ids).toEqual([
    "person",
  ])
  expect((await ask("Did Xavier Example get a job?")).status).toBe("missing")
  expect(
    (await ask("What salary does Alumnx guarantee every graduate?")).status,
  ).toBe("missing")
  expect((await ask("Does Alumnx guarantee a job?")).ids).toEqual(["note"])
})

test("avoid transferring evidence across people, programs and dates", async () => {
  for (const text of [
    "What is the founder's favourite colour?",
    "What is the CEO's personal email?",
    "How many seats are available for the Accelerator cohort?",
    "When does the 2030 accelerator cohort start?",
    "When does the mentorship start?",
    "Which week covers LangGraph in the mentorship?",
    "Does Alumnx offer a cybersecurity cohort?",
    "What is the refund schedule?",
  ])
    expect(await ask(text), text).toEqual({ status: "missing", ids: [] })
})

test("general organization and program questions use overview sections, not incidental mentions", async () => {
  await pool.query(`INSERT INTO kb_sections VALUES
    ('rev1','offerings','3. Our programs and curriculum',null,null,'We run three offerings: the AI FDE Accelerator in two plans, and the Personalised AI Mentorship for senior professionals.'),
    ('rev1','entry','3. Our programs › 3.1 AI FDE Accelerator','AI FDE Accelerator',null,'A live 6-week program with 1 to 8 years of experience. No prior AI experience is needed.')`)
  expect((await ask("What is Alumnx AI Labs?")).ids).toEqual(["org"])
  expect((await ask("Which programs does Alumnx offer?")).ids).toEqual([
    "offerings",
  ])
  expect(
    (await ask("Who is eligible for the AI FDE Accelerator?")).ids,
  ).toEqual(["entry"])
  expect(
    (await ask("Is prior AI experience needed for the Accelerator?")).ids,
  ).toEqual(["entry"])
  expect((await ask("Which programs does Alumnx offer in Dubai?")).status).toBe(
    "missing",
  )
})

test("price aliases keep plan scope, unsupported qualifiers and missing plans", async () => {
  await pool.query(`INSERT INTO kb_sections VALUES
    ('sales','s','3. Our programs','AI FDE Accelerator',null,'Program | Fee | Accelerator (Standard) ₹20,060'),
    ('sales','m','3. Our programs','Mentorship',null,'Program | Fee | Personalised AI Mentorship ₹1,25,000'),
    ('sales','a','3. Our programs › 3.1 AI FDE Accelerator','AI FDE Accelerator',null,'18 Jan to 26 Feb 2027 6 weeks, live')`)
  const review = (question: string) => retrieve(pool, "sales", question, [])
  for (const question of [
    "What will I pay for the standard track of the AI FDE Accelerator?",
    "Hey, how much would the standard course cost me?",
    "Could you tell me the price of the Standard package?",
  ])
    expect((await review(question)).ids, question).toEqual(["s"])
  expect((await review("How much do I have to pay?")).status).toBe("clarify")
  for (const question of [
    "What is the discounted rate for Standard?",
    "How much does it cost to cancel the standard track?",
    "When does the 2030 accelerator start and what is the standard fee?",
    "What is the standard fee and how much is the refund?",
  ])
    expect((await review(question)).status, question).toBe("missing")
  const question =
    "When does the AI FDE Accelerator begin and how much is the Standard fee?"
  expect((await review(question)).ids).toEqual(["a", "s"])
  expect((await retrieve(pool, "sales", question, [], "m")).status).toBe(
    "missing",
  )
})
