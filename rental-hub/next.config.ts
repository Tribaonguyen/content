import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: { root: path.join(__dirname) },
  // PGlite (Postgres nhúng) chạy bằng WASM + fs, không bundle được
  serverExternalPackages: ["@electric-sql/pglite"],
  experimental: {
    serverActions: { bodySizeLimit: "10mb" }, // cho phép upload ảnh nhật ký
  },
};

export default nextConfig;
