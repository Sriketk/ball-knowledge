import type { NextConfig } from "next";

const config: NextConfig = {
  images: {
    remotePatterns: [{ protocol: "https", hostname: "cdn.nba.com" }],
  },
  transpilePackages: ["@ball-knowledge/players"],
};

export default config;
