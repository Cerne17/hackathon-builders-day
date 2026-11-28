import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@repo/agent", "@repo/brand", "@repo/camadas", "@repo/db", "@repo/detector", "@repo/eta", "@repo/gps", "@repo/incidentes", "@repo/routing", "@repo/shared", "@repo/smtr"],
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: { authInterrupts: true },
  // Browsers ask for /favicon.ico on their own; the app only ships icon.svg (#105).
  async redirects() {
    return [{ source: "/favicon.ico", destination: "/icon.svg", permanent: true }];
  },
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
