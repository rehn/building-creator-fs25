import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // proxy.ts runs on /api/* too, and Next buffers a request body there and cuts it at 10 MB by default: a mod's zip (the Go API takes up to 64 MB) arrived broken. A bit over the API's limit,
  // so the API is the one that says "too large". Tested by test/next-config.test.mjs.
  experimental: { agentUpgrade: "security", proxyClientMaxBodySize: "100mb" },
  // The file worker (src/lib/make-worker.mjs) is started by path at run time, so the bundler does not see it: carry it and what it imports into the standalone build.
  outputFileTracingIncludes: { "/api/v1/**": ["./src/lib/make-worker.mjs", "./src/lib/scenery.mjs", "./src/editor/**/*.mjs"] },
  // (frame-ancestors is set per request in src/proxy.ts: it comes from FRAME_ANCESTORS of the running container.)
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
      ],
    }];
  },
};

export default nextConfig;
