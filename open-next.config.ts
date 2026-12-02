import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";

export default {
  ...defineCloudflareConfig({
    incrementalCache: r2IncrementalCache,
  }),
  // `build` runs OpenNext (so Cloudflare's default build command works);
  // OpenNext in turn runs the plain Next.js build through this script.
  buildCommand: "pnpm build:next",
};
