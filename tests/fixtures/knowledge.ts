export type Example = {
  question: string
  prior?: string
  section?: RegExp
  facts?: RegExp[]
  week?: number
}

// Each split contains six direct questions, three independent continuations
// and three unsupported requests, labeled against the reviewed Alumnx overview.
export const development: Example[] = [
  {
    question: "Who founded Alumnx AI Labs?",
    section: /About (Alumnx|Vijender)/i,
    facts: [/Vijender Pochampally/i],
  },
  {
    question: "How much is the Standard AI FDE Accelerator fee?",
    section: /programs and curriculum/i,
    facts: [/Standard/i, /₹20,060/],
  },
  {
    question: "When does the AI FDE Accelerator cohort start and finish?",
    section: /3\.1\b/,
    facts: [/18 Jan/i, /26 Feb 2027/i],
  },
  {
    question: "Where do you teach LangGraph?",
    section: /3\.1\b/,
    facts: [/LangGraph/i],
    week: 2,
  },
  {
    question: "What role did Deepanshu Sonwane land?",
    section: /5\.6\b/,
    facts: [
      /Deepanshu Sonwane/i,
      /Artificial Intelligence Engineer/i,
      /DataBeat/i,
    ],
  },
  {
    question: "What is the Alumnx support email?",
    section: /Contact/i,
    facts: [/support@alumnx\.com/i],
  },
  {
    prior: "Where do you teach LangGraph?",
    question: "And MCP?",
    section: /3\.1\b/,
    facts: [/\bMCP\b/],
    week: 6,
  },
  {
    prior: "How much is the Standard AI FDE Accelerator fee?",
    question: "And with placement support?",
    section: /programs and curriculum/i,
    facts: [/Placement Support/i, /₹25,000/],
  },
  {
    prior: "When does the AI FDE Accelerator cohort start and finish?",
    question: "And how long is it?",
    section: /3\.1\b/,
    facts: [/6[- ]weeks?/i],
  },
  { question: "Which week covers pytest?" },
  { question: "What is the Alumnx cancellation fee?" },
  { question: "What salary does Alumnx guarantee every graduate?" },
]

export const heldOut: Example[] = [
  {
    question: "Where is the Alumnx office?",
    section: /Contact/i,
    facts: [/Kondapur/i, /Hyderabad/i],
  },
  {
    question: "Where did Vijender do his B.Tech?",
    section: /About Vijender/i,
    facts: [/IIT Guwahati/i, /B\.Tech/i],
  },
  {
    question: "How much does Personalised AI Mentorship cost?",
    section: /programs and curriculum/i,
    facts: [/₹1,25,000/],
  },
  {
    question: "How many leaders can join a mentorship cohort?",
    section: /3\.2\b/,
    facts: [/5 leaders per cohort/i],
  },
  {
    question: "Which week teaches vector embeddings?",
    section: /3\.1\b/,
    facts: [/Vector Embeddings/i],
    week: 4,
  },
  {
    question: "Which company hired alumnus Vishal Pund?",
    section: /5\.6\b/,
    facts: [/Vishal Pund/i, /Pi-Labs/i],
  },
  {
    prior: "Where do you teach MCP?",
    question: "What about CrewAI?",
    section: /3\.1\b/,
    facts: [/CrewAI/i],
    week: 2,
  },
  {
    prior: "What is the placement support plan fee for the AI FDE Accelerator?",
    question: "What about Standard?",
    section: /programs and curriculum/i,
    facts: [/Standard/i, /₹20,060/],
  },
  {
    prior: "How much is the Personalised AI Mentorship?",
    question: "How big is each cohort?",
    section: /3\.2\b/,
    facts: [/5 leaders per cohort/i],
  },
  { question: "When will the 2030 Alumnx cohort start?" },
  { question: "Which week teaches Kubernetes?" },
  { question: "What was the founder's GPA at IIT Guwahati?" },
]
