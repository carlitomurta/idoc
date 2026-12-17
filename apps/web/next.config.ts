import type { NextConfig } from "next";
const config: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  transpilePackages: ["@idoc/rules", "@idoc/ui"],
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination:
          (process.env.IDOC_API_URL || "http://127.0.0.1:3001") + "/api/:path*",
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'self'; connect-src 'self' blob:; script-src 'self' 'unsafe-inline' " +
              (process.env.NODE_ENV === "development"
                ? "'unsafe-eval'"
                : "'wasm-unsafe-eval'") +
              "; img-src 'self' blob: data:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
          },
        ],
      },
    ];
  },
};
export default config;
