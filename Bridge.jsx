import React, { useEffect, useState } from "react";
const mac = location.search === "?mac";
const peers = new Set();
async function local(port, key, request) {
  const response = await fetch("http://127.0.0.1:" + port + "/bridge", {
    method: "POST",
    headers: { "X-Relay-Key": key, "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(30000),
  });
  const value = await response.json();
  if (!response.ok) throw Error(value.error);
  return value;
}
export async function connect(api, pin, update, port) {
  const { name, token } = await local(port, pin.trim(), {});
  const { id, key } = await api("pair", { name });
  peers.add(id);
  let last = 0,
    results = [];
  async function tick() {
    try {
      const snapshot =
        Date.now() - last > 4500
          ? await local(port, token, { op: "snapshot" })
          : null;
      if (snapshot) last = Date.now();
      const jobs = await api("heartbeat", {
        peer: id,
        key,
        ...snapshot,
        results,
      });
      results = [];
      for (const job of jobs) {
        try {
          results.push({
            id: job.id,
            value: await local(port, token, job.request),
          });
        } catch (e) {
          results.push({ id: job.id, error: e.message });
        }
        last = 0;
      }
      if (peers.has(id))
        setTimeout(() => tick().catch(() => {}), results.length ? 10 : 850);
    } catch (e) {
      peers.delete(id);
      window.dispatchEvent(new CustomEvent("pair-lost", { detail: e.message }));
      throw e;
    }
  }
  await tick();
  update();
}
export default function Devices({ api, devices, update }) {
  const [port, choosePort] = useState("43187");
  const [error, warn] = useState(""),
    [pin, code] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    const lost = (e) => warn(e.detail);
    window.addEventListener("pair-lost", lost);
    return () => window.removeEventListener("pair-lost", lost);
  }, []);
  return (
    <section className="pad devices">
      <h2>Paired computers</h2>
      {devices.map((d) => (
        <div className="agent" key={d.id}>
          <div className="grow">
            <b>{d.name}</b>
            <p>
              Online ·{" "}
              {["Claude Code", "Codex"]
                .filter((x) => d.auth[x])
                .join(" and ") || "No agents signed in"}
            </p>
          </div>
          <button
            className="light"
            onClick={async () => {
              await api("disconnect", { peer: d.id });
              peers.delete(d.id);
              update();
            }}
          >
            Disconnect
          </button>
        </div>
      ))}
      {peers.size > 0 && !mac ? (
        <p>
          This tab connects your computer. Keep it open with the helper running.
        </p>
      ) : (
        <>
          <p>
            {mac
              ? "Transfer this archive to each other computer and unzip it. "
              : "On each computer with existing sessions, download and unzip the "}{" "}
            <a href="/Relay.zip" download>
              Relay helper
            </a>
            . In its folder, run these commands with Node.js 22 or newer.
          </p>
          <pre>
            npm ci{"\n"}npm run device -- {location.origin}
          </pre>
          <p>
            {mac
              ? "After signing in on the other computer, open a secure tunnel from this Mac. Replace user@computer with your SSH destination. Keep both processes open and enter the helper code below."
              : "Sign in through the CLI if asked. Return to this page on that computer, enter the terminal code and allow local network access."}{" "}
            Pair only your own computers. The workspace can read their sessions
            and run agents in your projects.
          </p>
          {mac && (
            <>
              <label>
                Tunnel port
                <select
                  value={port}
                  onChange={(e) => choosePort(e.target.value)}
                >
                  {[43187, 43188, 43189, 43190, 43191, 43192].map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
              <pre>
                ssh -NT -o ExitOnForwardFailure=yes -L 127.0.0.1:{port}
                :127.0.0.1:43187 user@computer
              </pre>
            </>
          )}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              wait(true);
              warn("");
              try {
                await connect(api, pin, update, port);
                code("");
              } catch (e) {
                warn(
                  e.message === "Failed to fetch"
                    ? "Cannot reach the helper. Check this computer’s terminal, browser permissions and dashboard URL."
                    : e.message,
                );
              } finally {
                wait(false);
              }
            }}
          >
            <label>
              One-time pairing code
              <input
                type="password"
                value={pin}
                autoComplete="off"
                onChange={(e) => code(e.target.value)}
                required
              />
            </label>
            <button disabled={busy || !pin.trim()} className="primary">
              Pair device
            </button>
          </form>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
