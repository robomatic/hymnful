import { defineConfig } from "astro/config";

// Static output: deploys to Vercel (or Cloudflare Pages) with no adapter.
export default defineConfig({
  site: "https://hymnful.app",
  output: "static",
  trailingSlash: "ignore",
});
