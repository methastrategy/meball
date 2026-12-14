/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(process.env.NEXT_STANDALONE === "1" ? { output: "standalone" } : {}),
  experimental: {
    outputFileTracingIncludes: {
      "/*": ["./data/releases/**/*"],
    },
  },
};

module.exports = nextConfig;
