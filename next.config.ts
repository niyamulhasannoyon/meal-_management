import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  images: {
    unoptimized: true,
  },
  experimental: {
    optimizePackageImports: [
      "lucide-react",
      "recharts",
      "date-fns",
      "framer-motion",
      "clsx",
      "tailwind-merge",
    ],
  },
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;
