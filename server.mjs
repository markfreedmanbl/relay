import { options, prepareTurn, models, connectors } from "./options.mjs";
const followups = new Map();
import { hub, devices, combined, companion } from "./devices.mjs";
import { history, readLocal } from "./history.mjs";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { promisify } from "node:util";
import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import readline from "node:readline";
const run = async (file, args, opts = {}) =>
  (
    await promisify(execFile)(file, args, {
      timeout: 40000,
      maxBuffer: 24000000,
      ...opts,
    })
  ).stdout.trim();
const gh = async (route, method = "GET", data = {}) => {
  const raw = await run("gh", [
    "api",
    route,
    "-X",
    method,
    ...Object.entries(data).flatMap(([k, v]) => [
      typeof v === "boolean" ? "-F" : "-f",
      k + "=" + v,
    ]),
  ]);
  return raw ? JSON.parse(raw) : {};
};
const home = path.resolve(
  process.env.RELAY_HOME || path.join(os.homedir(), ".relay"),
);
fs.mkdirSync(home, { recursive: true, mode: 0o700 });
const db = home + "/sessions.json";
const sessions = fs.existsSync(db) ? JSON.parse(fs.readFileSync(db)) : [];
function save() {
  fs.writeFileSync(db + ".tmp", JSON.stringify(sessions), { mode: 0o600 });
  fs.renameSync(db + ".tmp", db);
}
// Older Relay builds stored a flat log. Preserve it as an excerpt without guessing who produced each line.
for (const s of sessions)
  if (!s.messages && s.log) {
    s.messages = s.log
      .trim()
      .split(/\n(?=› )/)
      .flatMap((turn) => {
        if (!turn.startsWith("› ")) return [{ role: "activity", text: turn }];
        const [first, ...rest] = turn.split("\n");
        return [
          { role: "user", text: first.slice(2) },
          ...(rest.length
            ? [{ role: "legacy", text: rest.join("\n").trim() }]
            : []),
        ];
      });
  }
for (const s of sessions)
  if (s.status === "Running") {
    s.status = "Interrupted";
    delete s.queued;
  }
const children = new Map();
const claude =
  !process.env.RELAY_DESKTOP && fs.existsSync("node_modules/.bin/claude")
    ? path.resolve("node_modules/.bin/claude")
    : "claude";
const codexHome = process.env.CODEX_HOME || path.join(os.homedir(), ".codex");
let ephemeral = false;
try {
  fs.accessSync(codexHome, fs.constants.W_OK);
} catch {
  ephemeral = true;
}
async function agents() {
  const [codex, anthropic] = await Promise.all([
    run("codex", ["login", "status"]).then(
      () => true,
      () => false,
    ),
    run(claude, ["auth", "status"])
      .then((x) => JSON.parse(x).loggedIn)
      .catch(() => false),
  ]);
  return { Codex: codex, "Claude Code": anthropic, ephemeral };
}
let dashboard, loading;
async function refresh() {
  const errors = [];
  const safe = (p, k, d) =>
    p.catch((e) => {
      errors.push(k + ": " + e.message.slice(-240));
      return d;
    });
  const search = (type) =>
    safe(
      gh(
        "search/issues?q=is:open+involves:@me+is:" +
          type +
          "&sort=updated&per_page=100",
      ),
      type,
      { items: [] },
    );
  const [user, repos, p, i, auth] = await Promise.all([
    safe(gh("user"), "GitHub", {}),
    safe(gh("user/repos?sort=pushed&per_page=100"), "Repositories", []),
    search("pr"),
    search("issue"),
    agents(),
  ]);
  const slim = ({
    title,
    number,
    updated_at,
    user,
    draft,
    repository_url,
    comments,
  }) => ({
    title,
    number,
    date: updated_at,
    author: user.login,
    draft,
    repo: repository_url.split("/repos/")[1],
    comments,
  });
  dashboard = {
    login: user.login,
    repos: repos.map((r) => ({
      repo: r.full_name,
      title: r.name,
      branch: r.default_branch,
      date: r.pushed_at,
      language: r.language,
      description: r.description,
    })),
    prs: p.items.map(slim),
    issues: i.items.map(slim),
    pt: p.total_count,
    it: i.total_count,
    auth,
    errors,
    time: Date.now(),
  };
  return dashboard;
}
function load(force) {
  if (!force && dashboard && Date.now() - dashboard.time < 90000)
    return dashboard;
  return (loading ??= refresh().finally(() => (loading = null)));
}
const list = () =>
  [
    ...sessions.map(({ log, dir, messages, queued, ...s }) => ({
      ...s,
      hasQueue: !!queued,
    })),
    ...history(sessions).map((x) =>
      live(x.thread) ? { ...x, status: "Running" } : x,
    ),
  ].sort((a, b) => b.date.localeCompare(a.date));
function launch(s, prompt, settings) {
  const { model, effort, images } = settings;
  s.model = model;
  s.effort = effort;
  let turn;
  s.status = "Running";
  s.date = new Date().toISOString();
  s.messages ??= s.log ? [{ role: "activity", text: s.log }] : [];
  function message(role, text) {
    if (!text) return;
    s.messages.push({
      role,
      text: String(text).slice(-150000),
      time: new Date().toISOString(),
    });
    let bytes = 0;
    for (let i = s.messages.length - 1; i >= 0; i--) {
      bytes += s.messages[i].text.length;
      if (bytes > 300000 || s.messages.length - i > 600) {
        s.messages.splice(0, i + 1);
        s.truncated = true;
        break;
      }
    }
  }
  message("user", prompt);
  Object.assign(s.messages.at(-1), {
    model,
    effort,
    imageCount: images.length,
  });
  s.log += "\n› " + prompt + "\n";
  save();
  const append = (line, role = "activity") => {
    message(role, line);
    s.log = (s.log + line + "\n").slice(-150000);
  };
  const controller = new AbortController();
  children.set(s.id, controller);
  (async () => {
    if (!s.imported && !fs.existsSync(s.dir + "/.git")) {
      append("Checking out " + s.repo + "…");
      await run(
        "gh",
        [
          "repo",
          "clone",
          s.repo,
          s.dir,
          "--",
          "--depth=1",
          "--single-branch",
          "--branch",
          s.branch,
        ],
        { signal: controller.signal, timeout: 180000 },
      );
    }
    const isCodex = s.agent === "Codex";
    turn = prepareTurn(isCodex, settings, prompt);
    const args = isCodex
      ? [
          "exec",
          ...turn.flags,
          "--sandbox",
          "workspace-write",
          "--json",
          ...(ephemeral ? ["--ephemeral"] : []),
          ...(s.imported ? ["--skip-git-repo-check"] : []),
          ...(s.thread && !ephemeral ? ["resume", s.thread] : []),
          ...turn.attachments,
          "-",
        ]
      : [
          "-p",
          ...turn.flags,
          "--verbose",
          "--output-format",
          "stream-json",
          "--permission-mode",
          "acceptEdits",
          ...(s.thread ? ["--resume", s.thread] : []),
        ];
    const env = { ...process.env };
    delete env.RELAY_APP_KEY;
    delete env.RELAY_DESKTOP;
    delete env.GH_TOKEN;
    delete env.GITHUB_TOKEN;
    let lastReply = "",
      providerError = "";
    const child = spawn(isCodex ? "codex" : claude, args, {
      cwd: s.dir,
      signal: controller.signal,
      env,
    });
    child.stdin.on("error", () => {});
    child.stdin.end(turn.input);
    readline.createInterface({ input: child.stderr }).on("line", append);
    readline.createInterface({ input: child.stdout }).on("line", (line) => {
      try {
        const e = JSON.parse(line);
        if (
          e.type === "system" &&
          e.subtype === "init" &&
          Array.isArray(e.mcp_servers)
        )
          s.connectors = e.mcp_servers.map(({ name, status }) => ({
            name,
            status,
          }));
        s.thread = e.thread_id || e.session_id || s.thread;
        const blocks = Array.isArray(e.message?.content)
          ? e.message.content
          : [];
        const text =
          e.item?.type === "agent_message"
            ? e.item.text
            : e.type === "assistant"
              ? blocks
                  .filter((x) => x.type === "text")
                  .map((x) => x.text)
                  .join("\n")
              : "";
        if (e.type === "error" || e.type === "turn.failed" || e.is_error)
          providerError =
            e.error?.message || e.result || e.message || "Provider error";
        if (text) {
          lastReply = text;
          append(text, "assistant");
        } else if (
          typeof e.result === "string" &&
          !e.is_error &&
          e.result !== lastReply
        )
          append(e.result, "assistant");
        else if (e.item?.command && e.type !== "item.started")
          append(e.item.command);
        else if (e.item?.text && !e.item?.type)
          append(e.item.text, "assistant");
        for (const block of blocks)
          if (block.type === "tool_use") append(block.name);
        if (e.type === "turn.completed") providerError = "";
      } catch {
        append(line);
      }
    });
    await new Promise((resolve, reject) =>
      child
        .on("error", reject)
        .on("close", (code) =>
          code === 0
            ? resolve()
            : reject(Error("Agent exited with code " + code)),
        ),
    );
    if (controller.signal.aborted) throw Error("Stopped");
    if (providerError) throw Error(String(providerError));
    s.status = "Completed";
  })()
    .catch((e) => {
      s.status = controller.signal.aborted ? "Stopped" : "Failed";
      append(e.message, "activity");
    })
    .finally(() => {
      turn?.cleanup();
      children.delete(s.id);
      s.date = new Date().toISOString();
      const next = s.queued;
      const prefs = followups.get(s.id);
      followups.delete(s.id);
      delete s.queued;
      if (next && s.status === "Completed") {
        launch(s, next, prefs);
        return;
      }
      if (next)
        message(
          "activity",
          "Queued message cancelled because the previous run did not finish successfully.",
        );
      save();
    });
}
let activeClaude = [];
async function scanActive() {
  try {
    const items = JSON.parse(
      await run(claude, ["agents", "--json"], { timeout: 6000 }),
    );
    activeClaude = Array.isArray(items) ? items : [];
  } catch {
    activeClaude = [];
  }
}
function live(thread) {
  return (
    thread &&
    activeClaude.find((x) => (x.sessionId || x.session_id || x.id) === thread)
  );
}
function backgroundId(x) {
  const id = x?.id || x?.shortId;
  return (x?.type === "background" ||
    x?.kind === "background" ||
    x?.background === true) &&
    /^[a-z0-9-]{4,64}$/i.test(id || "")
    ? id
    : null;
}
function saved(id) {
  const x = readLocal(id),
    active = live(x.thread);
  const canResume =
    !active &&
    !(ephemeral && x.agent === "Codex") &&
    /^[a-f0-9]{8}-[a-f0-9-]{27}$/i.test(x.thread) &&
    path.isAbsolute(x.dir || "") &&
    fs.statSync(x.dir, { throwIfNoEntry: false })?.isDirectory();
  return {
    ...x,
    status: active ? "Running" : x.status,
    canResume: !!canResume,
    canStop: !!backgroundId(active),
  };
}
const locks = new Set();
let signing = false;
let work;
if (
  process.versions.electron &&
  process.env.RELAY_DESKTOP === "1" &&
  process.env.RELAY_APP_KEY
) {
  const { safeStorage, shell } = await import("electron");
  const { createWorkspace } = await import("./workspace.mjs");
  work = createWorkspace({
    home,
    safeStorage,
    openExternal: (url) => shell.openExternal(url),
  });
}
async function api(b) {
  if (b.op?.startsWith("work")) {
    if (work) return work(b);
    if (b.op === "workFeed") return { enabled: false, feeds: [] };
    throw Error("Use the Relay desktop app for work accounts.");
  }
  const { op, repo, number, body, title, branch } = b;
  if (
    ["pair", "disconnect", "devices", "heartbeat"].includes(op) ||
    b.peer ||
    b.id?.startsWith("peer:")
  )
    return hub(b);
  if (op === "signIn" && process.env.RELAY_DESKTOP === "1") {
    if (signing) throw Error("Sign-in already in progress");
    signing = true;
    try {
      await run(claude, ["auth", "login"], { timeout: 180000 });
      return true;
    } catch {
      throw Error(
        "Claude sign-in did not complete. Install Claude Code on this Mac and retry.",
      );
    } finally {
      signing = false;
    }
  }
  if (op === "dashboard")
    return {
      ...(await load(b.force)),
      sessions: combined(list()),
      devices: devices(),
    };
  if (op === "models") return models(codexHome);
  if (op === "connectors") return connectors(run);
  if (op === "sessions") return combined(list());
  if (op === "stopNative") {
    await scanActive();
    const id = backgroundId(live(saved(b.id).thread));
    if (!id)
      throw Error("Only verified Claude background sessions can be stopped");
    await run(claude, ["stop", id]);
    await scanActive();
    return true;
  }
  if (op === "resume") {
    const x = saved(b.id);
    if (
      !x.canResume ||
      !body?.trim() ||
      locks.has(x.thread) ||
      sessions.some((s) => s.thread === x.thread)
    )
      throw Error("This session is unavailable or already managed");
    if (b.directory !== x.dir || b.modified !== x.date)
      throw Error(
        "Session changed. Refresh and check that its original process is idle.",
      );
    locks.add(x.thread);
    try {
      const auth = await agents();
      await scanActive();
      if (!auth[x.agent])
        throw Error("Sign in to " + x.agent + " on the source device first.");
      if (live(x.thread) || saved(b.id).date !== x.date)
        throw Error("Session is active or has changed.");
      const s = {
        id: randomUUID(),
        imported: true,
        agent: x.agent,
        thread: x.thread,
        dir: x.dir,
        repo: x.repo,
        title: x.title,
        log: x.log,
        messages: x.messages,
        truncated: x.truncated,
      };
      const settings = options(s.agent, b);
      sessions.unshift(s);
      launch(s, body, settings);
      return s.id;
    } finally {
      locks.delete(x.thread);
    }
  }

  if (op === "start") {
    if (
      !["Codex", "Claude Code"].includes(b.agent) ||
      !dashboard?.repos.some((x) => x.repo === repo) ||
      !body?.trim() ||
      !branch ||
      branch.startsWith("-")
    )
      throw Error("Select a repository, branch and agent and enter a task.");
    if (!dashboard.auth[b.agent]) throw Error("Connect the agent first.");
    const id = randomUUID(),
      s = {
        id,
        dir: path.join(home, id),
        agent: b.agent,
        title: body.slice(0, 150),
        repo,
        branch,
        log: "",
      };
    const settings = options(s.agent, b);
    sessions.unshift(s);
    launch(s, body, settings);
    return id;
  }
  if (op === "read" && b.id?.startsWith("local-")) return saved(b.id);
  if (b.id) {
    const s = sessions.find((s) => s.id === b.id);
    if (!s) throw Error("Unknown session");
    if (op === "stop") {
      delete s.queued;
      followups.delete(s.id);
      children.get(s.id)?.abort();
    }
    if (op === "cancelQueue") {
      delete s.queued;
      followups.delete(s.id);
      save();
    }
    if (op === "continue") {
      if (!body?.trim()) throw Error("Enter a message");
      const settings = options(s.agent, b);
      if (children.has(s.id)) {
        if (s.queued) throw Error("A follow-up is already queued.");
        s.queued = body;
        followups.set(s.id, settings);
        save();
      } else launch(s, body, settings);
      return { status: s.status, queued: !!s.queued };
    }
    if (op === "diff")
      return (
        (await run("git", ["status", "--short"], { cwd: s.dir })) +
        "\n" +
        (await run("git", ["diff", "HEAD"], { cwd: s.dir }))
      );
    return { ...s, supportsQueue: true };
  }
  if (
    !/^[\w.-]+\/[\w.-]+$/.test(repo) ||
    repo.split("/").some((x) => /^\.+$/.test(x))
  )
    throw Error("Invalid repository");
  const root = "repos/" + repo;
  if (op === "runs")
    return (await gh(root + "/actions/runs?per_page=25")).workflow_runs.map(
      (r) => ({
        repo,
        title: r.name,
        status: r.conclusion || r.status,
        date: r.created_at,
        branch: r.head_branch,
        number: r.id,
      }),
    );
  if (op === "jobs")
    return (await gh(root + "/actions/runs/" + Number(number) + "/jobs")).jobs;
  if (op === "rerun")
    return gh(root + "/actions/runs/" + Number(number) + "/rerun", "POST");
  if (op === "create") return gh(root + "/issues", "POST", { title, body });
  if (op === "pull")
    return gh(root + "/pulls", "POST", {
      title,
      body,
      head: branch,
      base: b.base,
    });
  if (!Number.isSafeInteger(number)) throw Error("Invalid number");
  const issue = root + "/issues/" + number,
    pr = root + "/pulls/" + number;
  if (op === "detail") {
    const [item, comments, files] = await Promise.all([
      gh(b.pr ? pr : issue),
      gh(issue + "/comments?per_page=100"),
      b.pr ? gh(pr + "/files?per_page=100") : [],
    ]);
    return { item, comments, files };
  }
  if (op === "comment") return gh(issue + "/comments", "POST", { body });
  if (op === "close") return gh(issue, "PATCH", { state: "closed" });
  if (op === "merge" && !b.sha) throw Error("Refresh before merging");
  if (op === "merge")
    return gh(pr + "/merge", "PUT", { sha: b.sha, merge_method: "squash" });
  if (op === "review" && !b.sha) throw Error("Refresh before reviewing");
  if (op === "review")
    return gh(pr + "/reviews", "POST", {
      event: b.event,
      body,
      commit_id: b.sha,
    });
  throw Error("Unknown action");
}
const port = Number(process.env.PORT || 3000);
if (process.env.NODE_ENV !== "test") {
  scanActive();
  setInterval(scanActive, 12000).unref();
}
if (process.env.RELAY_DEVICE === "1")
  companion(http.createServer(), api, agents, list);
else {
  const server = http.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' data:; connect-src 'self' http://127.0.0.1:43187 http://127.0.0.1:43188 http://127.0.0.1:43189 http://127.0.0.1:43190 http://127.0.0.1:43191 http://127.0.0.1:43192; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
    );
    try {
      if (
        process.env.RELAY_APP_KEY &&
        req.headers["x-relay-desktop"] !== process.env.RELAY_APP_KEY
      )
        throw Error("Use the Relay app");
      if (req.url === "/Relay.zip" && process.env.RELAY_ARCHIVE) {
        res.setHeader("Content-Type", "application/zip");
        res.end(fs.readFileSync(process.env.RELAY_ARCHIVE));
        return;
      }
      if (req.url === "/api") {
        if (
          req.method !== "POST" ||
          req.headers["x-relay"] !== "1" ||
          !["localhost", "127.0.0.1", process.env.RELAY_HOST].includes(
            req.headers.host.split(":")[0],
          ) ||
          req.headers["sec-fetch-site"] === "cross-site"
        )
          throw Error("Private workspace only");
        let raw = "";
        for await (const c of req) {
          raw += c;
          if (raw.length > 12000000) throw Error("Request too large");
        }
        const result = await api(JSON.parse(raw));
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(result));
        return;
      }
      const file =
        req.url.split("?")[0] === "/" ? "index.html" : req.url.slice(1);
      if (!/^[\w.-]+\.(html|css|js|svg|png|woff2)$/.test(file))
        throw Error("Unknown path");
      res.setHeader(
        "Content-Type",
        {
          html: "text/html",
          js: "text/javascript",
          css: "text/css",
          png: "image/png",
          svg: "image/svg+xml",
          woff2: "font/woff2",
        }[file.split(".").pop()],
      );
      const origin = process.env.RELAY_HOST
        ? "https://" + process.env.RELAY_HOST
        : "http://localhost:" + port;
      res.end(
        file === "index.html"
          ? fs
              .readFileSync(
                new URL("./public/index.html", import.meta.url),
                "utf8",
              )
              .replaceAll("__ORIGIN__", origin)
          : fs.readFileSync(new URL("./public/" + file, import.meta.url)),
      );
    } catch (e) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: e.message.slice(-600) }));
    }
  });
  await new Promise((resolve, reject) =>
    server
      .once("error", reject)
      .listen(port, process.env.RELAY_HOST ? "0.0.0.0" : "127.0.0.1", resolve),
  );
  console.log("Relay on http://localhost:" + port);
}
