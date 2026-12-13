import type { NextConfig } from "next";
import { join } from "node:path";
import { securityHeaders } from "./src/server/security-headers";

const nextConfig: NextConfig = {
  // The Trust page reads evaluation results from the repository root.
  outputFileTracingRoot: join(__dirname, "../.."),
  outputFileTracingIncludes: { "/trust": ["../../eval/results/**"] },
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders(process.env.NODE_ENV === "development", {
          api: process.env.NEXT_PUBLIC_API_URL,
          supabase: process.env.NEXT_PUBLIC_SUPABASE_URL,
          realtime: process.env.NEXT_PUBLIC_REALTIME_URL,
        }),
      },
    ];
  },
};

export default nextConfig;
