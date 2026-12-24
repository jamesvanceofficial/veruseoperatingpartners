import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Stage 52 — the name from the ad. The free assessment itself stays at /scan.
  async redirects() {
    return [
      { source: "/free-assessment", destination: "/scan", permanent: true },
      // Stage 54 — Traffic & Leads moved into the Marketing section.
      { source: "/traffic", destination: "/marketing/traffic", permanent: true },
    ];
  },
};

export default nextConfig;
