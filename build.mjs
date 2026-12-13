import { build } from "esbuild";
import { copyFileSync } from "node:fs";
await build({
  entryPoints: ["app.jsx"],
  bundle: true,
  minify: true,
  outdir: "public",
  loader: { ".woff2": "file" },
});
for (const name of ["codex", "claude-color", "github", "notion"])
  copyFileSync(
    "node_modules/@lobehub/icons-static-svg/icons/" + name + ".svg",
    "public/" + name + ".svg",
  );
