// A narrow exception for standalone technology names. Paths, subdomains and
// email addresses still count as contact data even if they use those names.
const technology = /(?<![\p{L}\p{N}._/@-])(?:(?:node|next|vue|react|nuxt|express|nest|angular|three|d3|ember|backbone|svelte|chart|electron)\.js|(?:asp|vb|ado)\.net)(?=$|[\s,;!?)]|\.(?:\s|$))/giu

// Check the complete message before the query parser removes introductions.
export const personalDetails = (text: string) =>
  /\b(?:my (?:home |postal |mailing )?address|(?:living|live|reside|staying) at|date of birth|dob|born on|aadhaar|passport (?:number|no|id)|pan (?:number|card)|(?:student|employee|staff|candidate|customer|user|applicant|registration|enrollment|roll)[ -]?(?:id|number|no)|my id)\b/iu.test(
    text,
  ) ||
  /\b\d{1,4}[a-z]?(?:[ -][\p{L}.-]+){1,4} (?:road|rd|street|st|avenue|ave|lane|blvd|boulevard|drive|nagar|block)\b/iu.test(
    text,
  ) ||
  /(?:^|[,.!]\s*)(?:hi|hello|hey)?[,\s]*\p{Lu}[\p{L}'’-]+(?: +\p{Lu}[\p{L}'’-]+){0,3} +here\b/u.test(
    text,
  ) ||
  /\b(?:this is|i(?: am|['’]m)|myself)\s+(?!(?:an?|the|about|for|in|interested|looking|seeking|working|based|from|currently|not|new|ready|trying|considering|learning|available|open|still|wondering|confused|why)\b)[\p{L}'’-]+(?: [\p{L}'’-]+){0,2}(?=[,.!?;:\n]| (?:from|and|at|here|speaking|looking|seeking|searching)\b|$)/iu.test(
    text,
  ) ||
  /\b(?:my name(?: is|['’]s)|call me|name\s*:)\s*\p{L}/iu.test(text) ||
  /\b[Ii](?: am|['’]m) (?![Aa]n?\b)\p{Lu}[\p{L}'’.-]+(?:\s+\p{Lu}[\p{L}'’.-]+)?/u.test(
    text,
  )

export const containsPrivateContact = (value: string) => {
  const text = value.normalize("NFKC").replace(/[。｡]/g, ".")
  if (personalDetails(text.replace(/[ \t]+/g, " "))) return true
  if (/@|https?:\/\/|\bwww\.|\p{Nd}{5}|(?:\p{Nd}[\s()./+\p{Pd}]*){6}\p{Nd}/iu.test(text))
    return true
  return /[\p{L}\p{N}]\.(?:\p{L}{2,}|xn--)/iu.test(text.replace(technology, " "))
}
