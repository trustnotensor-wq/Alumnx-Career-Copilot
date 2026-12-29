export const register = async () => {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { ensureWorker } = await import("@/server/runtime")
    ensureWorker()
  }
}
