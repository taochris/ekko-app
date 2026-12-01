import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1", "localhost", "192.168.1.81", "cb4fbc2ca64e2d.lhr.life"],
  reactStrictMode: false,
  experimental: {
    serverActions: {
      bodySizeLimit: "15mb",
    },
  },
  // Exclure @ffmpeg-installer du bundling pour éviter les require() dynamiques
  // (le module est chargé au runtime Node.js directement, pas via le bundle)
  serverExternalPackages: [
    "@ffmpeg-installer/ffmpeg", "fluent-ffmpeg", "ffprobe-static",
    "ogg-opus-decoder", "opus-decoder", "@wasm-audio-decoders", "@eshaz/web-worker",
    "opentype.js",
  ],
  async headers() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "ekko-app-six.vercel.app" }],
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      {
        source: "/(v|c|capsule|compte|account|payment-success|preview|api)(/.*)?",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
  outputFileTracingIncludes: {
    "/api/capsules/[id]/process": ["./node_modules/@ffmpeg-installer/**"],
    "/api/stripe/webhook":        ["./public/fonts/**"],
  },
};

export default nextConfig;
