import { defineConfig } from "astro/config";

// Static output: deploys to Vercel (or Cloudflare Pages) with no adapter.
export default defineConfig({
  output: "static",
  trailingSlash: "ignore",
});
