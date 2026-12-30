import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The everyday version, run from Raycast, is built apart from .next (see ../local-apps).
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
