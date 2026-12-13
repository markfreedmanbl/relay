import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import path from "node:path";
const cli = path.resolve("node_modules/.bin/claude");
const rl = createInterface({ input: stdin, output: stdout });
console.log(
  "Only pair with your own private Relay workspace. Pairing shares session metadata, requested logs and agent control with that workspace.",
);
if (stdin.isTTY) {
  for (const [name, bin, args] of [
    ["Claude Code", cli, ["auth"]],
    ["Codex", "codex", []],
  ]) {
    const check = spawnSync(
      bin,
      [...args, ...(args.length ? ["status"] : ["login", "status"])],
      { encoding: "utf8" },
    );
    if (check.error) {
      console.log(name + " is not installed.");
      continue;
    }
    if (
      check.status !== 0 ||
      (args.length && !JSON.parse(check.stdout).loggedIn)
    ) {
      const answer = await rl.question(
        "Sign in to " + name + " on this computer now? [Y/n] ",
      );
      if (!/^n/i.test(answer)) {
        rl.pause();
        spawnSync(bin, [...args, "login"], { stdio: "inherit" });
        rl.resume();
      }
    }
  }
}
rl.close();
process.env.RELAY_DEVICE = "1";
await import("./server.mjs");
