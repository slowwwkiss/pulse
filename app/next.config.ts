import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // @anchor-lang/core's browser build references node `fs` in a Node-only
  // code path (ANCHOR_WALLET file loading). Alias it to an empty module so
  // the client bundle builds; that path is never executed in the browser.
  turbopack: {
    resolveAlias: {
      fs: "./lib/empty.ts",
    },
  },
};

export default nextConfig;
