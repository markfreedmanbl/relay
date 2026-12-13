import { randomUUID } from "node:crypto";
import { hostname } from "node:os";

const peers = new Map();
function drop(p) {
  peers.delete(p.id);
  for (const job of p.jobs.values()) job.reject(Error("Device disconnected"));
}
function prune() {
  for (const p of peers.values()) if (Date.now() - p.seen > 45000) drop(p);
}
export function devices() {
  prune();
  return [...peers.values()].map(({ id, name, auth, seen }) => ({
    id,
    name,
    auth,
    seen,
  }));
}
const tag = (p, id) => "peer:" + p.id + ":" + id;
export function combined(local) {
  prune();
  return [
    ...local.map((x) => ({ ...x, device: "Relay host" })),
    ...[...peers.values()].flatMap((p) =>
      p.rows.map((x) => ({ ...x, id: tag(p, x.id), device: p.name })),
    ),
  ].sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
export async function hub(b) {
  prune();
  if (b.op === "pair") {
    const id = randomUUID(),
      key = randomUUID();
    peers.set(id, {
      id,
      key,
      name: String(b.name).slice(0, 70),
      auth: {},
      seen: Date.now(),
      rows: [],
      jobs: new Map(),
    });
    return { id, key };
  }
  if (b.op === "devices") return devices();
  const p = peers.get(b.peer || b.id?.split(":")[1]);
  if (!p) throw Error("Device offline. Reconnect from the source computer.");
  if (b.op === "disconnect") {
    drop(p);
    return true;
  }
  if (b.op === "heartbeat") {
    if (b.key !== p.key) throw Error("Pairing ended");
    p.seen = Date.now();
    if (b.rows) {
      p.rows = b.rows;
      p.auth = b.auth;
    }
    for (const r of b.results || []) {
      const job = p.jobs.get(r.id);
      if (!job) continue;
      if (r.error) job.reject(Error(r.error));
      else job.resolve(r.value);
    }
    const jobs = [];
    for (const [id, job] of p.jobs) {
      if (job.sent) continue;
      jobs.push({ id, request: job.request });
      job.sent = true;
    }
    return jobs;
  }
  if (
    ![
      "start",
      "read",
      "resume",
      "stop",
      "continue",
      "diff",
      "stopNative",
      "cancelQueue",
    ].includes(b.op)
  )
    throw Error("Unsupported device operation");
  const id = b.id?.split(":")[2];
  if (b.op !== "start" && !id) throw Error("Missing session");
  const request = {
    op: b.op,
    id,
    body: b.body,
    model: b.model,
    effort: b.effort,
    images: b.images,
    agent: b.agent,
    repo: b.repo,
    branch: b.branch,
    directory: b.directory,
    modified: b.modified,
  };
  const jid = randomUUID();
  const result = await new Promise((resolve, reject) => {
    const t = setTimeout(
      () =>
        reject(Error("Device did not respond. Check its tab before retrying.")),
      30000,
    );
    p.jobs.set(jid, { request, resolve, reject, t });
  }).finally(() => {
    clearTimeout(p.jobs.get(jid)?.t);
    p.jobs.delete(jid);
  });
  if (["start", "resume"].includes(b.op)) return tag(p, result);
  if (b.op === "read")
    return { ...result, device: p.name, ephemeral: p.auth.ephemeral };
  return result;
}

// Standalone helper. The local browser forwards only session operations to this process.
export function companion(server, api, agents, list) {
  const target = new URL(process.argv[2] || "http://localhost:3000");
  if (
    target.protocol !== "https:" &&
    !["localhost", "127.0.0.1"].includes(target.hostname)
  )
    throw Error("Use a private HTTPS dashboard.");
  const pin = randomUUID().replaceAll("-", "").slice(0, 16);
  const token = randomUUID();
  let paired = false,
    tries = 0,
    auth,
    lastAuth = 0;
  server.on("request", async (req, res) => {
    const send = (x) => res.end(JSON.stringify(x));
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    try {
      if (
        req.headers.host !== "127.0.0.1:43187" ||
        req.headers.origin !== target.origin ||
        req.url !== "/bridge"
      )
        throw Error("Wrong Relay origin");
      res.setHeader("Access-Control-Allow-Origin", target.origin);
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, X-Relay-Key",
      );
      res.setHeader("Access-Control-Allow-Methods", "POST");
      res.setHeader("Access-Control-Allow-Private-Network", "true");
      if (req.method === "OPTIONS") return res.end();
      if (req.method !== "POST") throw Error("POST required");
      const key = req.headers["x-relay-key"];
      if (!paired && ++tries <= 8 && key === pin) {
        paired = true;
        return send({ token, name: hostname() });
      }
      if (!paired || key !== token)
        throw Error(
          "Invalid or expired pairing code. Restart the helper for a fresh code.",
        );
      let raw = "";
      for await (const c of req) {
        raw += c;
        if (raw.length > 12000000) throw Error("Too large");
      }
      const b = JSON.parse(raw);
      if (b.op === "snapshot") {
        if (!auth || Date.now() - lastAuth > 30000) {
          auth = await agents();
          lastAuth = Date.now();
        }
        return send({ auth, rows: list() });
      }
      if (
        ![
          "start",
          "read",
          "resume",
          "stop",
          "continue",
          "diff",
          "stopNative",
          "cancelQueue",
        ].includes(b.op) ||
        b.peer ||
        b.id?.startsWith("peer:")
      )
        throw Error("Session operations only");
      if (b.op === "start") await api({ op: "dashboard", force: true });
      send(await api(b));
    } catch (e) {
      res.statusCode = 400;
      send({ error: e.message.slice(-500) });
    }
  });
  server.listen(43187, "127.0.0.1", () =>
    console.log(
      "Open " +
        target.origin +
        " on THIS computer. In Connections → Pair device, enter " +
        pin +
        "\nKeep this terminal and the paired browser tab open. Ctrl+C disconnects.",
    ),
  );
}
