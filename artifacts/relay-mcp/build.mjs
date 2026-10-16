// Bundles the MCP server into one file for npm. The workspace SDK is inlined;
// published dependencies stay external.
import { chmodSync } from "node:fs";
import { build } from "esbuild";

await build({
  entryPoints: ["src/index.ts"],
  outfile: "dist/index.js",
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  external: ["@modelcontextprotocol/sdk", "zod"],
  banner: { js: "#!/usr/bin/env node" },
  logLevel: "info",
});
chmodSync("dist/index.js", 0o755);
