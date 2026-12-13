import React, { useEffect, useRef, useState } from "react";
import { Paperclip, X, Plug } from "lucide-react";
import "./options.css";

export function useImages() {
  const [images, set] = useState([]),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  async function add(files) {
    if (!files?.length || busy) return;
    warn("");
    wait(true);
    try {
      if (images.length + files.length > 4)
        throw Error("Attach up to four images.");
      const next = [];
      for (const file of files) {
        if (
          !/^image\/(png|jpeg|webp|gif)$/.test(file.type) ||
          file.size > 20 * 1024 * 1024
        )
          throw Error("Use PNG, JPEG, GIF or WebP up to 20 MB.");
        const bitmap = await createImageBitmap(file);
        const canvas = document.createElement("canvas"),
          ctx = canvas.getContext("2d");
        const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        let data;
        for (const quality of [0.9, 0.76, 0.55, 0.35]) {
          data = canvas.toDataURL("image/jpeg", quality);
          if (data.length <= 2400000) break;
        }
        if (data.length > 2400000) throw Error("Try a smaller image.");
        next.push(data);
      }
      set([...images, ...next]);
    } catch (e) {
      warn(e.message);
    } finally {
      wait(false);
    }
  }
  const handlers = {
    onPaste: (e) => {
      if (e.clipboardData.files.length) {
        e.preventDefault();
        add([...e.clipboardData.files]);
      }
    },
    onDragOver: (e) => {
      if (e.dataTransfer.types.includes("Files")) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    onDrop: (e) => {
      if (e.dataTransfer.files.length) {
        e.preventDefault();
        e.stopPropagation();
        add([...e.dataTransfer.files]);
      }
    },
  };
  return { images, set, add, error, busy, handlers };
}
export function AgentOptions({
  agent,
  settings,
  change,
  upload,
  models = [],
  shared = false,
}) {
  const input = useRef(null);
  const codex = agent === "Codex";
  const ids = codex
    ? models.length
      ? models.map((x) => x.id)
      : ["gpt-5.4", "gpt-5.3-codex", "gpt-5.2-codex"]
    : ["sonnet", "opus", "haiku"];
  const { model = "", effort = "" } = settings || {};
  const supported = codex && models.find((m) => m.id === model)?.efforts;
  const levels = supported?.length
    ? supported
    : codex
      ? ["minimal", "low", "medium", "high", "xhigh"]
      : ["low", "medium", "high", "xhigh", "max"];
  const [custom, toggle] = useState(false);
  return (
    <div className="turn-tools">
      {upload.error && (
        <div role="alert" className="error">
          {upload.error}
        </div>
      )}
      {upload.images.length > 0 && (
        <div className="image-strip">
          {upload.images.map((src, i) => (
            <button
              key={i}
              type="button"
              aria-label={"Remove image " + (i + 1)}
              onClick={() =>
                upload.set(upload.images.filter((_, n) => n !== i))
              }
            >
              <img src={src} alt={"Attachment " + (i + 1)} />
              <X />
            </button>
          ))}
        </div>
      )}
      <div className="turn-controls">
        <input
          hidden
          ref={input}
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={(e) => {
            upload.add([...e.target.files]);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          title="Attach images or paste with ⌘ V"
          aria-label="Attach images"
          onClick={() => input.current.click()}
          disabled={upload.busy}
        >
          <Paperclip />
          {upload.busy ? "Loading…" : ""}
        </button>
        {!shared && (
          <>
            <select
              title={agent + " model"}
              aria-label="Model"
              value={custom ? "*" : model}
              onChange={(e) => {
                const isCustom = e.target.value === "*";
                toggle(isCustom);
                change({ model: isCustom ? "" : e.target.value, effort: "" });
              }}
            >
              <option value="">Default model</option>
              {[...new Set([...ids, ...(model ? [model] : [])])].map((id) => (
                <option key={id}>{id}</option>
              ))}
              <option value="*">Custom ID…</option>
            </select>
            <select
              aria-label="Reasoning effort"
              title="Reasoning effort"
              value={effort}
              onChange={(e) => change({ effort: e.target.value })}
            >
              <option value="">Effort · Auto</option>
              {[...new Set([...levels, ...(effort ? [effort] : [])])].map(
                (level) => (
                  <option key={level} value={level}>
                    {level === "xhigh"
                      ? "Extra high"
                      : level[0].toUpperCase() + level.slice(1)}
                  </option>
                ),
              )}
            </select>
          </>
        )}
      </div>
      {custom && (
        <input
          aria-label="Custom model ID"
          value={model}
          placeholder="Enter a supported model ID"
          onChange={(e) => change({ model: e.target.value.trim() })}
        />
      )}
    </div>
  );
}
export function ConnectorList({ api }) {
  const [data, show] = useState(null);
  function refresh() {
    show(null);
    api("connectors")
      .then(show)
      .catch((e) => show({ items: [], error: e.message }));
  }
  useEffect(refresh, []);
  return (
    <section className="pad">
      <div className="heading">
        <h2>Agent connectors</h2>
        <button className="link" disabled={!data} onClick={refresh}>
          Refresh
        </button>
      </div>
      <p>
        Local MCP servers from Codex and Claude Code settings. Availability
        depends on the project and sign-in.
      </p>
      {data?.error && <p role="alert">{data.error}</p>}
      {!data ? (
        "Checking servers…"
      ) : data.items.length ? (
        data.items.map((x, i) => (
          <div className="agent" key={i}>
            <Plug />
            <div>
              <b>{x.name}</b>
              <span className="meta">
                {x.agent} · {x.status}
              </span>
            </div>
          </div>
        ))
      ) : (
        <p>No configured servers found.</p>
      )}
    </section>
  );
}
