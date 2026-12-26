import path from "node:path";
import type { NextConfig } from "next";

// The colours, the sample Line and the screenshots come from the app's own folders beside this one.
const repository = path.join(import.meta.dirname, "..");

export default {
  turbopack: { root: repository },
  outputFileTracingRoot: repository,
  images: { qualities: [75, 85] },
  poweredByHeader: false,
} satisfies NextConfig;
