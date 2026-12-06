import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Statements upload one file per request. The default 10 MB cap doesn't
    // reject a bigger body, it silently truncates it; 25 MB leaves room for the
    // 20 MB per-file limit in src/lib/statement-parse.ts.
    proxyClientMaxBodySize: "25mb",
  },
  async redirects() {
    return [
      // Routes renamed in the UI rework — keep old links working.
      { source: "/spending", destination: "/transactions", permanent: false },
      { source: "/insights", destination: "/month", permanent: false },
    ];
  },
};

export default nextConfig;
