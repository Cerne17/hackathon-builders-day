import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@repo/agent", "@repo/camadas", "@repo/db", "@repo/eta", "@repo/gps", "@repo/incidentes", "@repo/routing", "@repo/shared"],
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: { authInterrupts: true },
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
