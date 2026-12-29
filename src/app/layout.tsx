import type { ReactNode } from "react"
import "@/app/globals.css"

export const metadata = { title: "Alumnx Career Copilot" }

const RootLayout = ({ children }: { children: ReactNode }) => (
  <html lang="en">
    <body>{children}</body>
  </html>
)

export default RootLayout
