import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // The pitch is the team's interactive deck: one self-contained HTML file
  // (engine, fonts and logos inline) served at the root.
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/", destination: "/deck/index.html" },
        // Version B: the same deck restructured around the judging rubric.
        { source: "/b", destination: "/deck/versao-b.html" },
      ],
    };
  },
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
