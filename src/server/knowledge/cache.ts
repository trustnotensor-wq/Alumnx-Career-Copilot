type Section = {
  id: string
  heading: string
  week: number | null
  program: string | null
  body: string
}
type Loader = (revision: string, id: string) => Promise<Section | undefined>

export const createSectionCache = (load: Loader) => {
  const limit = 16 * 1024 * 1024
  let bytes = 0
  let active = ""
  const entries = new Map<string, Buffer>()
  const open = (source: string, revision: string) => {
    const scope = JSON.stringify([source, revision])
    if (scope !== active) {
      entries.clear()
      bytes = 0
      active = scope
    }
    return async (id: string): Promise<Section> => {
      const key = JSON.stringify([scope, id])
      const hit = entries.get(key)
      if (hit) {
        entries.delete(key)
        entries.set(key, hit)
        return JSON.parse(hit.toString())
      }
      const row = await load(revision, id)
      if (!row || row.id !== id) throw Error("Section unavailable")
      const { heading, week, program, body } = row
      const section = { id, heading, week, program, body }
      if (active === scope && !entries.has(key)) {
        const data = Buffer.from(JSON.stringify(section))
        const size = Buffer.byteLength(key) + data.byteLength
        if (size > limit) return section
        while (entries.size >= 256 || bytes + size > limit) {
          const [oldest, payload] = entries.entries().next().value!
          entries.delete(oldest)
          bytes -= Buffer.byteLength(oldest) + payload.byteLength
        }
        entries.set(key, data)
        bytes += size
      }
      return section
    }
  }
  return { open }
}
