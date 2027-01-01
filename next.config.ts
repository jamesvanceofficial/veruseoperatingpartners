import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Stage 52 — the name from the ad. The free assessment itself stays at /scan.
  async redirects() {
    return [
      { source: "/free-assessment", destination: "/scan", permanent: true },
      // Stage 54 — Traffic & Leads moved into the Marketing section.
      { source: "/traffic", destination: "/marketing/traffic", permanent: true },
      // Stage 70 — leads live in the pipeline, clients under All clients. One business keeps its address.
      { source: "/marketing/leads", destination: "/crm-pipeline", permanent: false },
      { source: "/organizations", destination: "/clients", permanent: false },
      { source: "/software-support", destination: "/subscriptions", permanent: false },
      { source: "/today", destination: "/dashboard", permanent: false },
    ];
  },
};

export default nextConfig;
