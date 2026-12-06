/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    outputFileTracingIncludes: {
      "/*": ["./data/releases/**/*"],
    },
  },
};

module.exports = nextConfig;
