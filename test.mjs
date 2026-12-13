import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import os from "node:os";
import path from "node:path";

test("private API, local history and session lifecycle with isolated CLI fixtures", async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "relay-test-"));
  const fixture = (name, src) =>
    fs.writeFileSync(tmp + "/" + name, "#!/bin/sh\n" + src, { mode: 0o700 });
  fixture(
    "gh",
    `case "$1 $2" in
 "repo clone") mkdir -p "$4/.git";;
 "api user") echo '{"login":"fixture"}';;
 "api user/repos"*) echo '[{"full_name":"org/repo","name":"repo","default_branch":"main"}]';;
 *) echo '{"items":[],"total_count":0}';;
 esac`,
  );
  fixture(
    "codex",
    `if [ "$1" = login ]; then exit 0; fi
 if [ "$1" = mcp ]; then echo '[{"name":"docs","env":{"token":"hidden"}}]'; exit 0; fi
 echo "$@" >> "$HOME/flags"
 read line
 echo '{"type":"thread.started","thread_id":"test"}'
 echo '{"item":{"text":"test reply"}}'
 if [ "$line" = "wait" ]; then exec sleep 20; fi
 if [ "$line" = "slow" ]; then sleep 0.55; fi`,
  );
  fs.mkdirSync(tmp + "/sessions");
  fs.writeFileSync(
    tmp + "/sessions/abc.jsonl",
    JSON.stringify({
      type: "session_meta",
      payload: { id: "11111111-2222-3333-4444-555555555555", cwd: tmp },
    }) +
      "\n" +
      JSON.stringify({
        type: "event_msg",
        payload: { type: "user_message", message: "External prompt" },
      }),
  );
  const port = 31000 + Math.floor(Math.random() * 1000);
  const server = spawn(process.execPath, ["server.mjs"], {
    env: {
      HOME: tmp,
      PATH: tmp + ":" + process.env.PATH,
      PORT: port,
      CODEX_HOME: tmp,
      RELAY_HOME: tmp + "/data",
    },
  });
  t.after(() => server.kill());
  await once(server.stdout, "data");
  const url = "http://127.0.0.1:" + port + "/api";
  const api = async (op, params = {}) =>
    (
      await fetch(url, {
        method: "POST",
        headers: { "x-relay": "1" },
        body: JSON.stringify({ op, ...params }),
      })
    ).json();
  assert.equal((await fetch(url, { method: "POST" })).status, 400);
  const dashboard = await api("dashboard");
  assert.deepEqual((await api("connectors")).items, [
    { name: "docs", agent: "Codex", status: "Configured" },
  ]);
  assert.equal(dashboard.login, "fixture");
  assert.equal(dashboard.sessions[0].title, "External prompt");
  assert.match(
    (await api("read", { id: dashboard.sessions[0].id })).log,
    /External prompt/,
  );
  const prior = await api("read", { id: dashboard.sessions[0].id });
  assert.equal(prior.canResume, true);
  const resume = {
    id: prior.id,
    directory: prior.dir,
    modified: prior.date,
    body: "resume",
  };
  assert.match(
    (await api("resume", { ...resume, directory: "/wrong" })).error,
    /changed/,
  );
  const resumed = await api("resume", resume);
  await sleep(350);
  const resumedItem = await api("read", { id: resumed });
  assert.equal(resumedItem.status, "Completed");
  assert.match(resumedItem.log, /External prompt/);
  assert.equal(resumedItem.dir, tmp);
  const id = await api("start", {
    agent: "Codex",
    repo: "org/repo",
    body: "first task",
    model: "gpt-5.4",
    effort: "high",
    images: ["data:image/jpeg;base64,/9j/AA=="],
    branch: "main",
  });
  await sleep(300);
  const session = await api("read", { id });
  assert.equal(session.status, "Completed");
  assert.match(session.log, /test reply/);
  assert.match(
    fs.readFileSync(tmp + "/flags", "utf8"),
    /--model gpt-5.4 -c model_reasoning_effort="high".*--image/,
  );
  assert.equal(session.messages[0].imageCount, 1);
  assert.equal(JSON.stringify(session).includes("/9j/"), false);
  assert.equal(
    session.messages.find((m) => m.role === "user").text,
    "first task",
  );
  assert.equal(
    session.messages.find((m) => m.role === "assistant").text,
    "test reply",
  );
  assert.equal(
    (await api("sessions")).some((s) => s.messages || s.log || s.dir),
    false,
  );
  await api("continue", { id, body: "slow" });
  assert.equal((await api("continue", { id, body: "next" })).queued, true);
  assert.match(
    (await api("continue", { id, body: "third" })).error,
    /already queued/,
  );
  await sleep(950);
  const finished = await api("read", { id });
  assert.equal(finished.status, "Completed");
  assert.deepEqual(
    finished.messages.filter((m) => m.role === "user").map((m) => m.text),
    ["first task", "slow", "next"],
  );
  await api("continue", { id, body: "wait" });
  await api("continue", { id, body: "cancel me" });
  await api("cancelQueue", { id });
  assert.equal((await api("read", { id })).queued, undefined);
  await api("continue", { id, body: "do not run" });
  await sleep(150);
  assert.equal((await api("read", { id })).status, "Running");
  await api("stop", { id });
  await sleep(100);
  const stopped = await api("read", { id });
  assert.equal(stopped.status, "Stopped");
  assert.equal(stopped.queued, undefined);
  assert.equal(
    stopped.messages.some((m) => m.text === "do not run"),
    false,
  );
});

test("device routing isolates sessions, validates pairing and handles disconnect", async () => {
  const { hub, combined } = await import("./devices.mjs");
  const { id: peer, key } = await hub({ op: "pair", name: "Other Mac" });
  await assert.rejects(hub({ op: "heartbeat", peer, key: "incorrect" }));
  const beat = (args = {}) => hub({ op: "heartbeat", peer, key, ...args });
  await beat({
    rows: [
      { id: "one", date: new Date().toISOString(), title: "Other session" },
    ],
    auth: { Codex: true },
  });
  const [row] = combined([]);
  assert.equal(row.device, "Other Mac");
  const reading = hub({ op: "read", id: row.id });
  const [job] = await beat();
  assert.equal(job.request.id, "one");
  assert.deepEqual(await beat(), []);
  await beat({ results: [{ id: job.id, value: { log: "Earlier session" } }] });
  assert.equal((await reading).log, "Earlier session");
  await assert.rejects(hub({ op: "merge", peer }));
  await hub({ op: "disconnect", peer });
  assert.deepEqual(combined([]), []);
  await assert.rejects(beat());
});

import { createWorkspace, fetchItems, serviceLink } from "./workspace.mjs";
test("Work feed normalizes inbox, mentions and agenda and limits external links", async () => {
  assert.equal(serviceLink("https://slack.com.example.org/message"), null);
  assert.equal(serviceLink("file:///tmp/doc"), null);
  assert.equal(
    serviceLink("https://meet.google.com/abc"),
    "https://meet.google.com/abc",
  );
  const [email] = await fetchItems("mail", "demo", async (url) =>
    url.includes("labelIds")
      ? { messages: [{ id: "m" }] }
      : {
          payload: { headers: [{ name: "subject", value: "Review" }] },
          internalDate: "1000",
          labelIds: ["UNREAD"],
        },
  );
  assert.equal(email.title, "Review");
  assert.equal(email.unread, true);
  const messages = await fetchItems("slack", "demo", async (url) =>
    url.endsWith("auth.test")
      ? { user_id: "A" }
      : {
          messages: {
            matches: [
              { user: "A" },
              { channel: { id: "D1" }, ts: "30", user: "B", text: "Hi <@A>" },
            ],
          },
        },
  );
  assert.equal(messages.length, 1);
  assert.equal(messages[0].text, "Hi @you");
  const events = await fetchItems("calendar", "demo", async () => ({
    items: [
      { status: "cancelled" },
      { attendees: [{ self: true, responseStatus: "declined" }] },
      { start: { date: "2026-12-10" }, end: { date: "2026-12-11" } },
    ],
  }));
  assert.equal(events.length, 1);
  assert.equal(events[0].allDay, true);
});
test("Connections survive restart, retain stale results on failure and disconnect locally", async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "work-test-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  let offline = false;
  const safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (s) => Buffer.from(s).reverse(),
    decryptString: (b) => Buffer.from(b).reverse().toString(),
  };
  const request = async (url) => {
    if (offline) throw Error("offline");
    return url.includes("/blocks/")
      ? {
          results: [
            {
              type: "paragraph",
              paragraph: { rich_text: [{ plain_text: "Hello" }] },
            },
          ],
        }
      : {
          results: [
            {
              id: "p",
              properties: {
                Name: { type: "title", title: [{ plain_text: "Memo" }] },
              },
            },
          ],
        };
  };
  const setup = () => createWorkspace({ home, safeStorage, request });
  const source = "notion";
  await setup()({ source, op: "workConnect", credentials: "fixture-token" });
  assert.ok(
    !fs
      .readFileSync(path.join(home, "connections.bin"))
      .includes("fixture-token"),
  );
  const work = setup();
  const feed = async () =>
    (await work({ op: "workFeed", force: true })).feeds.find(
      (f) => f.source === source,
    );
  const first = await feed();
  assert.ok(!JSON.stringify(first).includes("fixture-token"));
  assert.equal(first.items[0].title, "Memo");
  assert.deepEqual(await work({ source, op: "workRead", item: "p" }), {
    text: "Hello",
  });
  offline = true;
  assert.deepEqual(await feed(), { ...first, error: "offline" });
  await work({ source, op: "workDisconnect" });
  assert.deepEqual((await feed()).items, []);
  await assert.rejects(work({ source, op: "workRead", item: "p" }));
});

test("Claude vision input, Codex attachment cleanup and invalid options", async () => {
  const { prepareTurn, options } = await import("./options.mjs");
  assert.throws(() => options("Codex", { model: "--bad" }));
  assert.throws(() => options("Codex", { effort: "max" }));
  assert.throws(() => options("Claude Code", { images: ["text"] }));
  const images = ["data:image/jpeg;base64,/9j/AA=="];
  const claude = prepareTurn(
    false,
    options("Claude Code", { model: "opus", effort: "high", images }),
    "Describe",
  );
  assert.deepEqual(claude.flags, [
    "--model",
    "opus",
    "--effort",
    "high",
    "--input-format",
    "stream-json",
  ]);
  const content = JSON.parse(claude.input).message.content;
  assert.equal(content[0].source.data, "/9j/AA==");
  assert.equal(content[1].text, "Describe");
  const codex = prepareTurn(true, options("Codex", { images }), "Describe");
  assert.equal(fs.existsSync(codex.attachments[1]), true);
  codex.cleanup();
  assert.equal(fs.existsSync(codex.attachments[1]), false);
});
