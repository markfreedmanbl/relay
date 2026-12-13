import fs from "node:fs";
import path from "node:path";
import os from "node:os";

export function options(agent, b) {
  const { model = "", effort = "", images = [] } = b;
  if (
    typeof model !== "string" ||
    (model && !/^[a-zA-Z0-9][a-zA-Z0-9.:/_+[\]-]{0,127}$/.test(model))
  )
    throw Error("Invalid model ID");
  if (
    ![
      "",
      "low",
      "medium",
      "high",
      "xhigh",
      agent === "Codex" ? "minimal" : "max",
    ].includes(effort)
  )
    throw Error("Invalid effort for this agent");
  if (
    !Array.isArray(images) ||
    images.length > 4 ||
    images.some(
      (x) =>
        typeof x !== "string" ||
        x.length > 2400000 ||
        !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(x),
    )
  )
    throw Error("Choose up to four valid images");
  return { model, effort, images };
}
export function prepareTurn(isCodex, { model, effort, images }, prompt) {
  const flags = model ? ["--model", model] : [];
  if (effort)
    flags.push(
      ...(isCodex
        ? ["-c", 'model_reasoning_effort="' + effort + '"']
        : ["--effort", effort]),
    );
  let dir;
  const cleanup = () => {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  };
  let input = prompt;
  const attachments = [];
  try {
    if (images.length && isCodex) {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), "relay-turn-"));
      images.forEach((image, i) => {
        const file = path.join(dir, i + ".jpg");
        fs.writeFileSync(file, Buffer.from(image.split(",")[1], "base64"), {
          mode: 0o600,
        });
        attachments.push("--image", file);
      });
    } else if (images.length) {
      flags.push("--input-format", "stream-json");
      input =
        JSON.stringify({
          type: "user",
          message: {
            role: "user",
            content: [
              ...images.map((image) => ({
                type: "image",
                source: {
                  type: "base64",
                  media_type: "image/jpeg",
                  data: image.split(",")[1],
                },
              })),
              { type: "text", text: prompt },
            ],
          },
        }) + "\n";
    }
    return { input, flags, attachments, cleanup };
  } catch (e) {
    cleanup();
    throw e;
  }
}
function read(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return {};
  }
}
export function models(home) {
  const found = read(path.join(home, "models_cache.json")).models;
  if (!Array.isArray(found)) return [];
  return found
    .filter((m) => m.visibility !== "hide" && typeof m.slug === "string")
    .map((m) => ({
      id: m.slug,
      efforts: m.supported_reasoning_levels?.map((x) => x.effort) || [],
    }));
}
export async function connectors(run) {
  const items = [];
  let error = "";
  try {
    const rows = JSON.parse(
      await run("codex", ["mcp", "list", "--json"], { timeout: 8000 }),
    );
    for (const row of rows)
      items.push({
        agent: "Codex",
        name: row.name,
        status: row.enabled === false ? "Disabled" : "Configured",
      });
  } catch {
    error = "Codex could not list MCP servers.";
  }
  const conf = read(
    process.env.CLAUDE_CONFIG_DIR
      ? path.join(process.env.CLAUDE_CONFIG_DIR, ".claude.json")
      : path.join(os.homedir(), ".claude.json"),
  );
  const servers = new Set(Object.keys(conf.mcpServers || {}));
  for (const project of Object.values(conf.projects || {}))
    for (const name of Object.keys(project?.mcpServers || {}))
      servers.add(name);
  for (const name of servers)
    items.push({ agent: "Claude Code", name, status: "Configured" });
  return { items, error };
}
