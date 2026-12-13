// Only parse user and assistant text. Skip tool results, system prompts and internal reasoning.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
const root = process.env.CODEX_HOME || path.join(os.homedir(), ".codex");
const sources = [
  ["Codex", path.join(root, "sessions")],
  [
    "Claude Code",
    path.join(
      process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"),
      "projects",
    ),
  ],
];
const index = new Map();
let cache = [],
  last = 0;
function scan(dir, agent, out, level = 0) {
  if (level > 4) return;
  try {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, f.name);
      if (f.isDirectory() && f.name !== "subagents")
        scan(file, agent, out, level + 1);
      if (f.isFile() && f.name.endsWith(".jsonl")) {
        const st = fs.statSync(file);
        out.push({ file, agent, date: st.mtime.toISOString(), size: st.size });
      }
    }
  } catch {}
}
function parse({ file, agent, size, date }, full) {
  const fd = fs.openSync(file, "r");
  let text = "";
  try {
    const read = (pos, n) => {
      const buf = Buffer.alloc(Math.min(n, size));
      return buf
        .subarray(0, fs.readSync(fd, buf, 0, buf.length, pos))
        .toString();
    };
    text = read(0, 32000);
    if (size > 32000) {
      const n = full ? 256000 : 16000;
      text += "\n" + read(Math.max(32000, size - n), n);
    }
  } finally {
    fs.closeSync(fd);
  }
  const messages = [];
  let title = "",
    dir = "",
    thread = "",
    log = "";
  for (const line of text.split("\n")) {
    try {
      const e = JSON.parse(line),
        p = e.payload || {};
      if (e.type === "session_meta") {
        dir = p.cwd;
        thread = p.id;
      }
      if (e.cwd) dir = e.cwd;
      if (e.sessionId) thread = e.sessionId;
      const isUser = e.type === "user" || p.type === "user_message";
      if (!isUser && e.type !== "assistant" && p.type !== "agent_message")
        continue;
      const content = e.message?.content || p.message;
      const msg = Array.isArray(content)
        ? content.map((x) => (x.type === "text" ? x.text : "")).join("")
        : content;
      if (typeof msg !== "string" || !msg) continue;
      if (isUser && !title) title = msg.slice(0, 150);
      if (full)
        messages.push({
          role: isUser ? "user" : "assistant",
          text: msg,
          time: e.timestamp,
        });
      log += (isUser ? "› " : "") + msg + "\n";
    } catch {}
  }
  const id = "local-" + createHash("sha256").update(file).digest("hex");
  return {
    file,
    id,
    thread,
    title: title || "Local session",
    date,
    agent,
    repo: path.basename(dir || "Local"),
    status: "Saved log",
    external: true,
    ...(full
      ? {
          dir,
          messages,
          truncated: size > 288000,
          log: log || "No text in the sampled log.",
        }
      : {}),
  };
}
export function history(sessions) {
  if (Date.now() - last > 10000) {
    const files = [];
    for (const [a, d] of sources) scan(d, a, files);
    cache = files
      .sort((a, b) => b.date.localeCompare(a.date))

      .flatMap((f) => {
        try {
          const prev = index.get(f.file);
          if (prev?.date === f.date && prev.size === f.size) return [prev];
          const row = { ...parse(f, false), size: f.size };
          index.set(f.file, row);
          return [row];
        } catch {
          return [];
        }
      });
    const current = new Set(files.map((f) => f.file));
    for (const key of index.keys()) if (!current.has(key)) index.delete(key);
    last = Date.now();
  }
  return cache
    .filter((x) => !sessions.some((s) => s.thread && s.thread === x.thread))
    .map(({ file, ...x }) => x);
}
export function readLocal(id) {
  const record = cache.find((x) => x.id === id);
  if (!record) throw Error("Refresh the local log list");
  const { file, ...item } = parse(
    {
      ...record,
      size: fs.statSync(record.file).size,
      date: fs.statSync(record.file).mtime.toISOString(),
    },
    true,
  );
  return item;
}
