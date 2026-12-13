import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["qrcode", "nodemailer", "web-push"],
  images: { unoptimized: true },
  // Photos are shrunk in the browser first; the extra room means an unshrunk photo gets a
  // friendly "too big" message from the app instead of a crash page.
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // No other site can frame Wishes and trick someone into clicking its buttons.
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Secret links (/s/..., /v/..., calendar feeds) never ride along to other sites.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        // Guest and read-only links are secrets: keep them out of search engines.
        source: "/(s|v)/:token",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
};

export default nextConfig;
