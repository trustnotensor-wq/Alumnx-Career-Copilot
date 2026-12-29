export const register = async () => {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.VERCEL !== "1") {
    const { ensureWorker } = await import("@/server/runtime")
    ensureWorker()
  }
}
