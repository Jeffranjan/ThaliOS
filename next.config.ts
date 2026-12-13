import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.THALIOS_E2E === "1" ? ".next/e2e" : ".next",
  async redirects() {
    return [{ source: "/", destination: "/login", permanent: false }];
  },
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
