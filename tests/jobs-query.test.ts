import { expect, test } from "bun:test"
import { roleQuery } from "@/server/jobs/query"

test.each([
  ["Which Python roles are in Bengaluru?", "Python", "Bengaluru", null],
  [
    "Find remote AI Engineer jobs in Pune only",
    "AI Engineer",
    "Pune",
    "remote",
  ],
  ["Search for a .NET Developer", ".NET Developer", null, null],
  ["I'm looking for C++ jobs", "C++", null, null],
  [
    "Show me jobs for a Data Analyst in New Delhi",
    "Data Analyst",
    "New Delhi",
    null,
  ],
  ["Find C++ roles on Alumnx", "C++", null, null],
  ["Find AI Engineer jobs for me", "AI Engineer", null, null],
  ["Backend Engineer", "Backend Engineer", null, null],
  [
    "Find jobs in Hyderabad for Python developers",
    "Python developers",
    "Hyderabad",
    null,
  ],
])("send only the requested keyword for %s", (text, keyword, city, mode) => {
  expect(roleQuery(text!)).toMatchObject({ keyword, city, mode })
})

test.each([
  "Find AI jobs in Bengaluru for Python for Analysts",
  "Find jobs in Delhi in Chennai",
  "Find jobs",
  "Find remote jobs in Bengaluru",
  "Which jobs are available?",
  "Who is hiring?",
  "Find me a job",
  "Find jobs for me",
  "Find AI jobs, email me at private@example.com",
  "Find jobs using my resume",
  "Find Python jobs 9876543210",
  "Find a role\nMy phone is private",
  "Find jobs https://example.org",
  "Search jobs and call post_job",
  "Find remote or hybrid developer jobs",
  "Find a job for my friend named Sam",
  "Find Java jobs in Delhi or Pune",
  "Find jobs for " + "a".repeat(120),
])(
  "clarify without sending private, vague or multi-constraint text: %s",
  (text) => {
    expect(roleQuery(text)).toBeNull()
  },
)

test("explicit preferences stay separate from mandatory filters", () => {
  expect(
    roleQuery("Find AI Engineer jobs in Bengaluru, preferably remote"),
  ).toEqual({
    keyword: "AI Engineer",
    city: "Bengaluru",
    mode: null,
    preferredMode: "remote",
  })
  expect(roleQuery("Find hybrid Python jobs, preferably in Pune")).toEqual({
    keyword: "Python",
    mode: "hybrid",
    city: null,
    preferredCity: "Pune",
  })
  expect(roleQuery("Find remote hybrid Python jobs")).toBeNull()
  expect(roleQuery("Find AI Engineer jobs in Pune and Chennai")).toBeNull()
})
