// Bundles the MCP server into one file for npm. The workspace SDK is inlined;
// published dependencies stay external.
import { chmodSync, readFileSync } from "node:fs";
import { build } from "esbuild";

const { version } = JSON.parse(readFileSync("package.json", "utf8"));

await build({
  entryPoints: ["src/index.ts"],
  outfile: "dist/index.js",
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  external: ["@modelcontextprotocol/sdk", "zod"],
  // The server reports the version it was published as.
  define: { __VERSION__: JSON.stringify(version) },
  banner: { js: "#!/usr/bin/env node" },
  logLevel: "info",
});
chmodSync("dist/index.js", 0o755);
