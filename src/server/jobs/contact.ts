// A narrow exception for standalone technology names. Paths, subdomains and
// email addresses still count as contact data even if they use those names.
const technology = /(?<![\p{L}\p{N}._/@-])(?:(?:node|next|vue|react|nuxt|express|nest|angular|three|d3|ember|backbone|svelte|chart|electron)\.js|(?:asp|vb|ado)\.net)(?=$|[\s,;!?)]|\.(?:\s|$))/giu

export const containsPrivateContact = (value: string) => {
  const text = value.normalize("NFKC").replace(/[。｡]/g, ".")
  if (/@|https?:\/\/|\bwww\.|\p{Nd}{5}|(?:\p{Nd}[\s()./+\p{Pd}]*){6}\p{Nd}/iu.test(text))
    return true
  return /[\p{L}\p{N}]\.(?:\p{L}{2,}|xn--)/iu.test(text.replace(technology, " "))
}
