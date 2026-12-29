// Each beat ties the narration, subtitles and GSAP animation to the same clock.
export const beats = [
  { id: "hook", chapter: "The shortlist", line: "Nine listings. Zero recommendations. Why would a career assistant turn down all nine?" },
  { id: "intro", line: "I’m using Alumnx Career Copilot to find Python jobs in Bengaluru." },
  { id: "profile", chapter: "Résumé evidence", line: "I consent to uploading a fictional résumé. Tapping Python reveals the exact line that supports it." },
  { id: "dates", line: "These jobs overlap by six months. Counting each month once gives me three years of experience, instead of three and a half." },
  { id: "search", chapter: "Two searches, one decision", line: "Two searches run in parallel. One uses keywords, the other a redacted résumé. If one fails, the other can still return jobs." },
  { id: "rank", line: "We merge duplicates by job identifier. Hard constraints come first. Only eligible jobs get ranked." },
  { id: "exclude", line: "This role needs seven years. I have three. Moving won’t change that." },
  { id: "pool", line: "Seven jobs conflict. Two need confirmation." },
  { id: "preview", chapter: "What if I move?", line: "What if I include Hyderabad? Two of those nine now qualify. My saved city hasn’t changed." },
  { id: "apply", line: "I say, apply that change. Let’s look at the second result, DataBeat." },
  { id: "fit", line: "The listing mentions Python and SQL. My résumé supports both. My three years fall within the advertised range." },
  { id: "catch", line: "Here’s the catch. DataBeat lists LangGraph. My résumé leaves that unverified. I can check the original posting." },
  { id: "skills", chapter: "From a job to a lesson", line: "What should I learn first? Five skills tie at one mention each. For DataBeat, I’d pick LangGraph." },
  { id: "lessons", line: "Where does Alumnx teach it? The curriculum points to week two. And MCP? Week six." },
  { id: "source", line: "When Gemini selects a source, the server checks its identifier and shows the original text." },
  { id: "missing", line: "What about pytest? The assistant can’t verify a lesson and says so." },
  { id: "undo", chapter: "Control and cost", line: "Undo restores Bengaluru, even after I reopen the chat. Eight follow-ups, with no new searches or model calls to write replies." },
  { id: "dashboard", chapter: "Inside the reviewer dashboard", line: "My Happy vote appears on the reviewer dashboard. Sixteen neutral ratings came from AI. Human votes take priority." },
  { id: "meter", line: "Postgres reserves budget before each Gemini call. Estimated cost for this whole chat? Just over a tenth of a cent." },
  { id: "architecture", chapter: "Architecture and results", line: "Gemini helps interpret requests. The server decides eligibility using rules. Postgres saves the evidence so I can revisit each decision." },
  { id: "proof", line: "Across sixteen simulated searches, all thirty-one recommendations matched our labels. The three-card limit left one suitable job out." },
  { id: "end", line: "Try the sample résumé. Change one constraint and see exactly why the shortlist changes." },
] as const
export type Beat = typeof beats[number]
export type Scene = Beat["id"]

// Speech spelling only. Captions retain the original product and skill names.
export const spoken = (text: string) => text
  .replaceAll("Alumnx", "Alum Nex").replaceAll("Copilot", "Co-pilot")
  .replaceAll("DataBeat", "Data Beat").replaceAll("LangGraph", "Lang Graph")
  .replaceAll("MCP", "M C P").replaceAll("from AI", "from A I")
  .replaceAll("SQL", "S Q L").replaceAll("pytest", "pie test")
  .replaceAll("’", "'")
