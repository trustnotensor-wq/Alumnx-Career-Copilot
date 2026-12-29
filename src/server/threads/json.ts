// Enforce limits on actual bytes even when Content-Length is absent or stale.
type Rejection = { ok: false; status: 400 | 408 | 413 }
export const readBody = async (
  request: Request,
  maxBytes: number,
  timeoutMs = 5000,
): Promise<{ ok: true; value: string } | Rejection> => {
  const reader = request.body?.getReader()
  if (!reader) return { ok: false, status: 400 }
  let expired = false
  const cancel = () => void reader.cancel().catch(() => {})
  const timer = setTimeout(() => {
    expired = true
    cancel()
  }, timeoutMs)
  try {
    if (Number(request.headers.get("content-length")) > maxBytes) {
      cancel()
      return { ok: false, status: 413 }
    }
    const bytes = new Uint8Array(maxBytes)
    let size = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (expired) return { ok: false, status: 408 }
      if (done) break
      if (size + value.byteLength > maxBytes) {
        cancel()
        return { ok: false, status: 413 }
      }
      bytes.set(value, size)
      size += value.byteLength
    }
    return {
      ok: true,
      value: new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size)),
    }
  } catch {
    return { ok: false, status: expired ? 408 : 400 }
  } finally {
    clearTimeout(timer)
    reader.releaseLock()
  }
}

export const readJson = async (
  request: Request,
  maxBytes = 32768,
  timeoutMs = 5000,
): Promise<{ ok: true; value: unknown } | Rejection> => {
  const body = await readBody(request, maxBytes, timeoutMs)
  if (!body.ok) return body
  try {
    return { ok: true, value: JSON.parse(body.value) }
  } catch {
    return { ok: false, status: 400 }
  }
}
