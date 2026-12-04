// `output: "standalone"` is required for Docker/SPCS deployment.
// `images.unoptimized` avoids needing the sharp package.
//
// `turbopack.root` and `outputFileTracingRoot` are pinned to this app's
// own directory because Next.js 16 + Turbopack walks upward looking for
// a lockfile and silently re-roots the project if it finds one in a
// parent directory. Symptoms when this re-roots are nasty: `/` returns
// 404, chunk URLs contain the wrong path prefix, and
// `outputFileTracingRoot` is wrong at deploy time. Keeping these
// pinned to `__dirname` is the only reliable fix; do NOT remove them
// when adding new config.
//
// NEXT_PUBLIC_SAMPLE=true (set by `npm run build:try`) builds the static sample for GitHub Pages
// instead: a static export under NEXT_PUBLIC_BASE_PATH, answered from public/sample/ by lib/sample.ts.
// Only .tsx files count as routes there, so the route handlers (route.ts) are left out; it builds
// into .next-try/ so the live build and a running dev server are not touched.

import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sample = process.env.NEXT_PUBLIC_SAMPLE === "true";

/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingRoot: __dirname,
  turbopack: {
    root: __dirname,
  },
  images: {
    unoptimized: true,
  },
  // The dev badge sits over the sidebar footer during rehearsals.
  devIndicators: false,
  ...(sample
    ? {
        output: 'export',
        basePath: process.env.NEXT_PUBLIC_BASE_PATH ?? '',
        trailingSlash: true,
        pageExtensions: ['tsx'],
        distDir: '.next-try',
      }
    : {
        output: 'standalone',
        // snowflake-sdk uses dynamic requires and optional native addons. Keep it and the
        // SAR SDK external so the standalone server loads them from node_modules.
        serverExternalPackages: ["@snowflake/sar-sdk", "snowflake-sdk"],
      }),
}

export default nextConfig
