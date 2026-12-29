import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  // The default bottom-left badge covers Attach résumé on narrow screens.
  devIndicators: false,
  poweredByHeader: false,
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Frame-Options", value: "DENY" },
        {
          key: "Content-Security-Policy",
          value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
        },
        {
          key: "Permissions-Policy",
          value: "camera=(), microphone=(), geolocation=()",
        },
      ],
    },
    // Form POSTs need a non-null Origin for the reviewer sign-in and sign-out checks.
    {
      source: "/dashboard",
      headers: [{ key: "Referrer-Policy", value: "same-origin" }],
    },
  ],
}

export default nextConfig
