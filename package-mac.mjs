import { packager } from "@electron/packager";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import icons from "png2icons";
const stage = fs.mkdtempSync(path.resolve(".stage-"));
for (const name of [
  "server.mjs",
  "options.mjs",
  "desktop.cjs",
  "workspace.mjs",
  "devices.mjs",
  "history.mjs",
  "public",
])
  fs.cpSync(name, stage + "/" + name, { recursive: true });
const { name, main, version, devDependencies } = JSON.parse(
  fs.readFileSync("package.json"),
);
fs.writeFileSync(
  stage + "/package.json",
  JSON.stringify({
    name,
    main,
    version,
    dependencies: { "electron-liquid-glass": "1.1.1" },
  }),
);
execFileSync(
  "npm",
  ["install", "--force", "--ignore-scripts", "--no-audit", "--no-fund"],
  { cwd: stage, stdio: "inherit" },
);
execFileSync("zip", [
  "-q",
  stage + "/Relay.zip",
  "package.json",
  "package-lock.json",
  "README.md",
  "device.mjs",
  "devices.mjs",
  "history.mjs",
  "server.mjs",
  "options.mjs",
]);
fs.writeFileSync(
  stage + "/Relay.icns",
  icons.createICNS(fs.readFileSync("mac/icon.png"), icons.BICUBIC, 0, false),
);
const out = await packager({
  dir: stage,
  platform: "darwin",
  arch: "arm64",
  electronVersion: devDependencies.electron.replace(/^\^/, ""),
  electronZipDir: process.env.ELECTRON_ZIP_DIR,
  name: "Relay",
  extendInfo: {
    NSAppleEventsUsageDescription:
      "Relay reads your inbox and calendar only when you connect Mail or Calendar.",
  },
  appBundleId: "app.relay.workspace",
  icon: stage + "/Relay.icns",
  out: "dist",
  overwrite: true,
  prune: false,
  osxSign: false,
});
console.log(out);
fs.rmSync(stage, { recursive: true, force: true });
