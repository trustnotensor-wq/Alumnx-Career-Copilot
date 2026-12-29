import type { NextConfig } from "next"

// The sandboxed subprocess resolves modules from disk, outside the route
// bundle. Ship its text readers without PDF rendering assets or native addons.
const readerFiles = [
  "src/server/profile/read-document.ts",
  "node_modules/pdfjs-dist/package.json",
  "node_modules/pdfjs-dist/legacy/build/pdf.mjs",
  "node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
  "node_modules/word-extractor/package.json",
  "node_modules/word-extractor/lib/*.js",
  ...["yauzl", "pend", "saxes", "xmlchars"].flatMap((name) => [
    `node_modules/${name}/package.json`,
    `node_modules/${name}/**/*.js`,
  ]),
]

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/threads/**": readerFiles,
    "/api/v1/**": readerFiles,
  },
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
