import type { NextConfig } from "next";

// The app is a fully static, client-side SPA so the exact same build can be
// served by Vercel *and* bundled inside the Tauri desktop app (works offline).
const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
