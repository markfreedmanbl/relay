import { AgentOptions, useImages } from "./Options";
import React, {
  useState,
  useEffect,
  useRef,
  useLayoutEffect,
  memo,
} from "react";
import Markdown from "react-markdown";
import {
  Pin,
  PinOff,
  ArrowUp,
  Plus,
  X,
  Search,
  GripVertical,
  Check,
  Square,
  PanelsTopLeft,
  MessagesSquare,
  PanelLeft,
  Archive,
  ArchiveRestore,
  Pencil,
  GitCompare,
  Maximize2,
  Radio,
  Clock3,
  Clipboard,
  ArrowDown,
  SquareDashedMousePointer,
} from "lucide-react";
import "./chats.css";
const drafts = new Map();
const LIMIT = 6;
function useSetting(key, initial) {
  const [value, set] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  }, [value]);
  return [value, set];
}
function Button({ label, icon: Icon, onClick, active, disabled }) {
  return (
    <button
      type="button"
      className={"chat-icon" + (active ? " active" : "")}
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon />
    </button>
  );
}
function Badge({ status }) {
  return (
    <span key={status} className={"state-tag " + status.split(" ")[0]}>
      {status === "Completed" ? <Check /> : <i />}
      {status}
    </span>
  );
}
function Composer({
  id,
  label,
  busy,
  running,
  send,
  shared,
  box,
  agent,
  settings,
  change,
  models,
}) {
  const upload = useImages();
  busy = busy || upload.busy;
  const [draft, write] = useState(() => drafts.get(id) || "");
  const submit = async () => {
    if (busy || !draft.trim()) return;
    if (await send(draft.trim(), upload.images)) {
      upload.set([]);
      if (drafts.get(id) === draft) {
        drafts.delete(id);
        write("");
      }
    }
  };
  return (
    <div className={shared ? "shared-box" : "turn-box"} {...upload.handlers}>
      <div className={"compose" + (shared ? " broadcast" : "")}>
        <textarea
          ref={box}
          aria-label={label}
          value={draft}
          rows={1}
          maxLength={20000}
          placeholder={label}
          onChange={(e) => {
            drafts.set(id, e.target.value);
            write(e.target.value);
          }}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.nativeEvent.isComposing &&
              !e.shiftKey &&
              (!shared || e.metaKey || e.ctrlKey)
            ) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <button
          disabled={busy || !draft.trim()}
          aria-label={
            shared
              ? "Send to all"
              : running
                ? "Queue follow-up"
                : "Send message"
          }
          title={
            shared
              ? "Send to all (⌘ Enter)"
              : running
                ? "Queue follow-up"
                : "Send message (Enter)"
          }
          onClick={submit}
        >
          {shared ? (
            <>
              <Radio />
              <span>Send to all</span>
              <kbd>⌘ ↵</kbd>
            </>
          ) : running ? (
            <Clock3 />
          ) : (
            <ArrowUp />
          )}
        </button>
      </div>
      <AgentOptions {...{ agent, settings, change, models, shared, upload }} />
    </div>
  );
}
const renderers = {
  img: ({ alt }) => <span>{alt}</span>,
  a: ({ children }) => <span>{children}</span>,
  h1: "strong",
  h2: "strong",
  h3: "strong",
};
const Message = memo(function Message({
  role,
  text,
  time,
  agent,
  Logo,
  model,
  effort,
  imageCount,
}) {
  const [copied, copy] = useState(false);
  if (role === "activity")
    return (
      <details className="tool-line">
        <summary>{text.split("\n")[0].slice(0, 85)}</summary>
        <pre>{text}</pre>
      </details>
    );
  return (
    <div className={"chat-line " + role}>
      <div className="speaker">
        {role === "assistant" && <Logo agent={agent} />}
        {role === "user"
          ? "You"
          : role === "legacy"
            ? "Previous output"
            : agent}
        {time && (
          <time>
            {new Date(time).toLocaleTimeString([], {
              hour: "numeric",
              minute: "2-digit",
            })}
          </time>
        )}
        <Button
          label={copied ? "Copied" : "Copy message"}
          icon={copied ? Check : Clipboard}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              copy(true);
              setTimeout(() => copy(false), 1500);
            } catch {
              copy(false);
            }
          }}
        />
      </div>
      <div className="bubble">
        {role === "user" ? (
          text
        ) : (
          <Markdown skipHtml components={renderers}>
            {text}
          </Markdown>
        )}
      </div>
      {(model || effort || imageCount > 0) && (
        <small className="turn-caption">
          {[
            model,
            effort && effort + " effort",
            imageCount &&
              imageCount + (imageCount === 1 ? " image" : " images"),
          ]
            .filter(Boolean)
            .join(" · ")}
        </small>
      )}
    </div>
  );
});
function Transcript({ d, Logo }) {
  const scroll = useRef(null),
    follow = useRef(true);
  const [jump, showJump] = useState(false);
  const rows = d.messages?.length
    ? d.messages
    : [{ role: "activity", text: d.log || "Waiting for a message…" }];
  const [limit, expand] = useState(60);
  const bottom = () => {
    const el = scroll.current;
    el.scrollTop = el.scrollHeight;
    follow.current = true;
    showJump(false);
  };
  useLayoutEffect(() => {
    if (follow.current) bottom();
  }, [rows.length, d.status, d.log?.length, d.queued]);
  return (
    <div className="logbox">
      <div
        className="scroll-log"
        ref={scroll}
        role="log"
        aria-label="Conversation"
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current =
            el.scrollHeight - el.clientHeight - el.scrollTop < 48;
          showJump(!follow.current);
        }}
      >
        {d.truncated && <p>Showing available excerpts from this session.</p>}
        {rows.length > limit && (
          <button className="link" onClick={() => expand((n) => n + 60)}>
            Earlier messages
          </button>
        )}
        {rows.slice(-limit).map((m, i) => (
          <Message
            key={i + Math.max(0, rows.length - limit)}
            {...m}
            agent={d.agent}
            Logo={Logo}
          />
        ))}
        {d.status === "Running" && (
          <div className="working">
            <i />
            {d.agent} is working…
          </div>
        )}
      </div>
      {jump && (
        <button title="Jump to latest" className="jump" onClick={bottom}>
          <ArrowDown />
        </button>
      )}
    </div>
  );
}
function readable(d) {
  return (
    d &&
    !d.queued &&
    (!d.external || d.canResume) &&
    !(
      d.device &&
      d.device !== "Relay host" &&
      d.status === "Running" &&
      !d.supportsQueue
    )
  );
}
function cardTitle(x, meta) {
  return meta[x.id]?.title || x.title || "Untitled session";
}
export default function Chats({
  sessions,
  chosen,
  selectChat,
  api,
  go,
  start,
  notify,
  Logo,
  format,
  auth,
  refreshChats,
  repo,
  board,
}) {
  const [boards, saveBoards] = useSetting("relay.boards", [
    { id: "main", name: "My board", members: [], excluded: [] },
  ]);
  const [active, selectBoard] = useSetting("relay.currentBoard", "main");
  const current = boards.find((b) => b.id === active) || boards[0];
  const members = current.members.slice(0, LIMIT),
    excluded = current.excluded;
  // Split larger boards saved by earlier builds without dropping their chats.
  useEffect(() => {
    if (boards.some((b) => b.members.length > LIMIT))
      saveBoards((old) =>
        old.flatMap((b) =>
          Array.from(
            { length: Math.max(1, Math.ceil(b.members.length / LIMIT)) },
            (_, i) => ({
              ...b,
              id: i ? b.id + "-part-" + i : b.id,
              name: i ? b.name + " " + (i + 1) : b.name,
              members: b.members.slice(i * LIMIT, (i + 1) * LIMIT),
            }),
          ),
        ),
      );
  }, []);

  const [naming, renameBoard] = useState(false);
  function setField(field, value) {
    saveBoards((old) =>
      old.map((b) =>
        b.id === current.id
          ? {
              ...b,
              [field]: typeof value === "function" ? value(b[field]) : value,
            }
          : b,
      ),
    );
  }
  function saveMembers(value) {
    setField("members", value);
  }
  function mute(value) {
    setField("excluded", value);
  }
  function newBoard() {
    const id = crypto.randomUUID();
    saveBoards((old) => [
      ...old,
      { id, name: "Board " + (old.length + 1), members: [], excluded: [] },
    ]);
    selectBoard(id);
    report("");
    renameBoard(true);
  }
  function deleteBoard() {
    if (
      !confirm("Remove " + current.name + "? The chats will stay in Sessions.")
    )
      return;
    const others = boards.filter((b) => b.id !== current.id);
    saveBoards(others);
    selectBoard(others[0].id);
    drafts.delete("broadcast-" + current.id);
    report("");
  }
  const [connectorView, inspect] = useState(null);
  const [models, setModels] = useState([]);
  useEffect(() => {
    api("models")
      .then(setModels)
      .catch(() => {});
  }, []);
  const [meta, saveMeta] = useSetting("relay.preferences", {});
  const [mode, filter] = useState("All");
  const [q, search] = useState(repo || "");
  const [collapsed, collapse] = useState(false);
  const [store, setStore] = useState({});
  const [problems, errors] = useState({});
  const [sending, setBusy] = useState({});
  const [hover, drag] = useState(false);

  const [editing, edit] = useState("");
  const [diff, changes] = useState({});
  const [outcome, report] = useState("");
  const box = useRef(),
    locks = useRef(new Set()),
    pending = useRef(new Set()),
    status = useRef({});
  const [narrow, mobile] = useState(window.innerWidth < 760);
  const [phoneList, list] = useState(!chosen && !board);
  const [broadcasting, setBroadcast] = useState(false);
  useEffect(() => {
    const resize = () => mobile(window.innerWidth < 760);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  useEffect(() => {
    search(repo || "");
  }, [repo]);
  useEffect(() => {
    if (chosen) localStorage.relayLast = chosen;
  }, [chosen]);
  useEffect(() => {
    list(!chosen && !board);
    collapse(false);
    report("");
  }, [board, chosen]);
  useEffect(() => {
    if (board && members.length === LIMIT) {
      collapse(true);
      list(false);
    }
  }, [board, members.length, current.id]);
  const all = Object.fromEntries(sessions.map((x) => [x.id, x]));
  const title = (x) => cardTitle(x, meta);
  const shown = sessions
    .filter((x) => {
      const m = meta[x.id] || {};
      return (
        (mode === "Archived" ? m.archived : !m.archived) &&
        (mode !== "Pinned" || m.pinned) &&
        (mode !== "Running" || x.status === "Running") &&
        [title(x), x.agent, x.device, x.repo, x.status, x.branch]
          .join(" ")
          .toLowerCase()
          .includes(q.toLowerCase())
      );
    })
    .sort(
      (a, b) => Number(!!meta[b.id]?.pinned) - Number(!!meta[a.id]?.pinned),
    );
  const selected = chosen || shown[0]?.id;
  const ids = board ? members : selected ? [selected] : [];
  const online = ids.filter(
    (id) => all[id] || (!board && id === chosen && !id.startsWith("peer:")),
  );
  const details = (id) => (store[id] && online.includes(id) ? store[id] : null);
  function issue(id, text) {
    errors((old) => ({ ...old, [id]: text }));
  }
  async function load(id) {
    if (pending.current.has(id)) return;
    pending.current.add(id);
    try {
      const d = await api("read", { id });
      if (!d.messages?.length && d.log)
        d.messages = [{ role: "legacy", text: d.log }];
      if (status.current[id] === "Running" && d.status !== "Running")
        notify((meta[id]?.title || d.title).slice(0, 40) + " · " + d.status);
      status.current[id] = d.status;
      setStore((old) => ({ ...old, [id]: d }));
      issue("read" + id, "");
    } catch (e) {
      issue("read" + id, e.message);
    } finally {
      pending.current.delete(id);
    }
  }
  const revision = online
    .map((id) => id + all[id]?.date + all[id]?.status)
    .join("|");
  useEffect(() => {
    for (const id of online) load(id);
    const t = setInterval(() => {
      for (const id of online) load(id);
    }, 2000);
    return () => clearInterval(t);
  }, [revision]);
  useEffect(() => {
    function key(e) {
      if (document.querySelector(".modal,dialog[open]") || !board) return;
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && /^[1-6]$/.test(e.key)) {
        const card = document.querySelectorAll(".chat-grid .conversation")[
          Number(e.key) - 1
        ];
        if (card) {
          e.preventDefault();
          (card.querySelector("textarea") || card).focus();
        }
        return;
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === "b"
      ) {
        e.preventDefault();
        box.current?.focus();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [board]);
  function update(id, patch) {
    saveMeta((m) => ({ ...m, [id]: { ...m[id], ...patch } }));
  }
  function replace(id, next) {
    if (id === selected) selectChat(next);
    saveBoards((old) =>
      old.map((b) => ({
        ...b,
        members: b.members.map((x) => (x === id ? next : x)),
        excluded: b.excluded.map((x) => (x === id ? next : x)),
      })),
    );
    saveMeta((m) => ({ ...m, [next]: m[id] || {} }));
  }
  async function act(id, op, body, images) {
    if (locks.current.has(id)) return false;
    const d = details(id);
    locks.current.add(id);
    setBusy((s) => ({ ...s, [id]: true }));
    issue(id, "");
    try {
      const res = await api(op, {
        id,
        body,
        images,
        model: meta[id]?.model ?? d.model,
        effort: meta[id]?.effort ?? d.effort,
        ...(op === "resume" ? { directory: d.dir, modified: d.date } : {}),
      });
      if (op === "resume") replace(id, res);
      if (op === "diff")
        changes((m) => ({ ...m, [id]: res || "No local changes" }));
      else {
        if (op !== "resume") load(id);
        refreshChats().catch(() => {});
      }
      return true;
    } catch (e) {
      issue(id, e.message);
      return false;
    } finally {
      locks.current.delete(id);
      setBusy((s) => ({ ...s, [id]: false }));
    }
  }
  function confirmSaved(targets) {
    const dirs = targets
      .map(details)
      .filter((x) => x?.external)
      .map((x) => x.dir);
    return (
      !dirs.length ||
      window.confirm(
        "Resume the following saved chats? Confirm their original sessions are idle. Agents may edit these projects.\n\n" +
          dirs.join("\n"),
      )
    );
  }
  const ready = ids.filter(
    (id) =>
      !excluded.includes(id) &&
      readable(details(id)) &&
      !sending[id] &&
      !problems["read" + id],
  );
  const waiting = ready.filter((id) => details(id).status === "Running").length;
  const send = (id, text, images) =>
    act(id, details(id).external ? "resume" : "continue", text, images);
  async function broadcast(text, images) {
    if (!ready.length || broadcasting || !confirmSaved(ready)) return false;
    setBroadcast(true);
    report("");
    try {
      const results = await Promise.all(
        ready.map((id) => send(id, text, images)),
      );
      const ok = results.filter(Boolean).length;
      const fail = results.length - ok;
      report(
        [
          ok + " accepted",
          fail && fail + " failed · retry individually",
          ids.length - ready.length && ids.length - ready.length + " skipped",
        ]
          .filter(Boolean)
          .join(" · "),
      );
      return ok > 0;
    } finally {
      setBroadcast(false);
    }
  }
  function add(id, before) {
    if (!all[id] || id === before || broadcasting) return;
    if (!members.includes(id) && members.length >= LIMIT) {
      notify("Board full · Remove a chat or create another board");
      return;
    }
    saveMembers((m) => {
      if (!m.includes(id) && m.length >= LIMIT) return m;
      const rest = m.filter((x) => x !== id);
      const i = m.indexOf(before);
      rest.splice(i < 0 ? rest.length : i, 0, id);
      return rest;
    });
    report("");
  }
  function remove(id) {
    if (broadcasting) return;
    mute((old) => old.filter((x) => x !== id));
    saveMembers((m) => m.filter((x) => x !== id));
    report("");
  }
  function open(id) {
    selectChat(id);
    list(false);
    if (board) go("Sessions");
  }
  function dragStart(e, id) {
    e.dataTransfer.setData("application/x-relay-chat", id);
    e.dataTransfer.effectAllowed = "move";
  }
  function drop(e, before) {
    e.preventDefault();
    e.stopPropagation();
    drag(false);
    add(e.dataTransfer.getData("application/x-relay-chat"), before);
  }
  function panel(id) {
    const d = details(id),
      x = all[id] || d,
      m = meta[id] || {};
    const running = d?.status === "Running";
    const disabled = !!sending[id] || !!problems["read" + id];
    return (
      <section
        className="conversation"
        tabIndex={-1}
        key={id}
        onDrop={(e) => board && drop(e, id)}
      >
        <div
          className="chat-head"
          draggable={board}
          onDragStart={(e) => dragStart(e, id)}
        >
          {board && (
            <span
              className="slot"
              title={"Focus chat · ⌘" + (ids.indexOf(id) + 1)}
            >
              {ids.indexOf(id) + 1}
            </span>
          )}
          {x && <Logo agent={x.agent} />}
          <div className="grow">
            {editing === id ? (
              <input
                autoFocus
                aria-label="Chat name"
                maxLength={90}
                defaultValue={title(x)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.target.blur();
                  if (e.key === "Escape") {
                    e.target.value = title(x);
                    e.target.blur();
                  }
                }}
                onBlur={(e) => {
                  update(id, { title: e.target.value.trim() });
                  edit("");
                }}
              />
            ) : (
              <b title={x ? title(x) : "Offline"}>
                {x ? title(x) : m.title || "Unavailable chat"}
              </b>
            )}
            <div className="meta">
              {x
                ? [x.repo?.split("/").pop(), x.branch, x.device]
                    .filter(Boolean)
                    .join(" · ")
                : "Reconnect the source computer"}
            </div>
          </div>
          {board ? (
            <>
              <Button
                label="Open chat"
                icon={Maximize2}
                onClick={() => open(id)}
              />
              <Button
                label="Remove from board"
                icon={X}
                onClick={() => remove(id)}
              />
            </>
          ) : (
            x && (
              <>
                <Button label="Rename" icon={Pencil} onClick={() => edit(id)} />
                <Button
                  label={m.pinned ? "Unpin" : "Pin"}
                  icon={m.pinned ? PinOff : Pin}
                  active={m.pinned}
                  onClick={() => update(id, { pinned: !m.pinned })}
                />
                <Button
                  label={m.archived ? "Restore" : "Archive"}
                  icon={m.archived ? ArchiveRestore : Archive}
                  onClick={() => {
                    update(id, { archived: !m.archived });
                    selectChat(shown.find((y) => y.id !== id)?.id || "");
                    list(true);
                  }}
                />
                <Button
                  label={members.includes(id) ? "Open board" : "Add to board"}
                  icon={PanelsTopLeft}
                  onClick={() => {
                    if (!members.includes(id)) add(id);
                    go("Chat board");
                  }}
                />
              </>
            )
          )}
        </div>
        {d ? (
          <>
            <div className="chat-info">
              {board && readable(d) && (
                <label className="recipient" title="Include in shared messages">
                  <input
                    type="checkbox"
                    disabled={broadcasting}
                    aria-label={"Send shared messages to " + title(d)}
                    checked={!excluded.includes(id)}
                    onChange={() => {
                      mute((a) =>
                        a.includes(id) ? a.filter((x) => x !== id) : [...a, id],
                      );
                      report("");
                    }}
                  />
                </label>
              )}
              <Badge status={d.status} />
              <span className="grow">{d.agent}</span>
              {!board && d.connectors?.length > 0 && (
                <button
                  className="chat-action"
                  aria-expanded={connectorView === id}
                  onClick={() => inspect(connectorView === id ? null : id)}
                >
                  {d.connectors.length} connectors
                </button>
              )}
              {!d.external && (
                <button
                  className="chat-action"
                  disabled={disabled}
                  onClick={() =>
                    diff[id]
                      ? changes((v) => ({ ...v, [id]: null }))
                      : act(id, "diff")
                  }
                >
                  <GitCompare />
                  {diff[id] ? "Chat" : "Changes"}
                </button>
              )}
              {(d.canStop || (running && !d.external)) && (
                <button
                  className="chat-action stop"
                  disabled={disabled}
                  onClick={() =>
                    d.external
                      ? confirm("Stop this background session?") &&
                        act(id, "stopNative")
                      : act(id, "stop")
                  }
                >
                  <Square />
                  Stop
                </button>
              )}
            </div>
            {!board && connectorView === id && (
              <div className="session-servers">
                {d.connectors?.map((x, i) => (
                  <div key={i}>
                    <b>{x.name}</b> · {x.status}
                  </div>
                ))}
              </div>
            )}
            {diff[id] ? (
              <pre className="patch">{diff[id]}</pre>
            ) : (
              <Transcript d={d} Logo={Logo} />
            )}
            {d.queued ? (
              <div className="queued">
                <Clock3 />
                <span className="grow">
                  <b>Queued next</b>
                  <span className="meta" title={d.queued}>
                    {d.queued}
                  </span>
                </span>
                <Button
                  label="Cancel queued message"
                  icon={X}
                  onClick={() => act(id, "cancelQueue")}
                />
              </div>
            ) : d.external && !d.canResume ? (
              <p className="chat-note">
                View only · Resume is unavailable on this device.
              </p>
            ) : (
              <>
                <Composer
                  id={id}
                  busy={disabled || broadcasting || !readable(d)}
                  running={running}
                  label={
                    running
                      ? "Queue a follow-up…"
                      : d.external
                        ? "Resume this saved chat…"
                        : "Message " + d.agent + "…"
                  }
                  agent={d.agent}
                  models={id.startsWith("peer:") ? [] : models}
                  settings={{
                    model: m.model ?? d.model,
                    effort: m.effort ?? d.effort,
                  }}
                  change={(patch) => update(id, patch)}
                  send={(text, images) =>
                    confirmSaved([id]) && send(id, text, images)
                  }
                />
                {!board && (
                  <div className="hint">
                    {running
                      ? "Sent when the current task succeeds"
                      : d.agent === "Codex" && (d.ephemeral ?? auth.ephemeral)
                        ? "Ephemeral mode · New turn in the same checkout without prior context"
                        : "Enter to send · Shift Enter for a new line"}
                  </div>
                )}
              </>
            )}
          </>
        ) : (
          <div className="chat-note">
            {online.includes(id)
              ? "Loading conversation…"
              : "Device offline or session unavailable"}
          </div>
        )}
        {(problems[id] || problems["read" + id]) && (
          <p className="chat-error" role="alert">
            {problems[id] || problems["read" + id]}
          </p>
        )}
      </section>
    );
  }
  const showList = narrow ? phoneList : !collapsed;
  return (
    <div className={"chatspace " + (board ? "multi" : "single")}>
      {showList && (
        <section className="inbox">
          <div className="railhead">
            <h2>Conversations</h2>
            <span className="space" />
            <Button label="New chat" icon={Plus} onClick={() => start()} />
            {narrow && (
              <Button icon={X} label="Close list" onClick={() => list(false)} />
            )}
          </div>
          <div className="chat-search">
            <Search />
            <input
              aria-label="Filter chats"
              placeholder="Find a session…"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
            {q && <Button label="Clear" icon={X} onClick={() => search("")} />}
          </div>
          <div className="tabs">
            {["All", "Running", "Pinned", "Archived"].map((v) => (
              <button
                key={v}
                aria-pressed={mode === v}
                onClick={() => filter(v)}
              >
                {v}
              </button>
            ))}
          </div>
          <div className="thread-list">
            {shown.map((x) => (
              <div
                key={x.id}
                className={
                  "thread " +
                  ((board ? members.includes(x.id) : selected === x.id)
                    ? "picked"
                    : "")
                }
                draggable
                onDragStart={(e) => dragStart(e, x.id)}
              >
                <button
                  className="thread-main"
                  title={title(x)}
                  onClick={() =>
                    board
                      ? members.includes(x.id)
                        ? remove(x.id)
                        : add(x.id)
                      : open(x.id)
                  }
                >
                  {board && <GripVertical className="grip" />}
                  <Logo agent={x.agent} />
                  <div className="grow">
                    <b>{title(x)}</b>
                    <span className="meta">
                      {x.repo.split("/").pop()} · {format(x.date)}
                    </span>
                    <div className="thread-state">
                      <Badge status={x.status} />
                      {x.hasQueue && "Queued"}
                    </div>
                  </div>
                </button>
                <Button
                  label={(meta[x.id]?.pinned ? "Unpin " : "Pin ") + title(x)}
                  active={meta[x.id]?.pinned}
                  icon={meta[x.id]?.pinned ? PinOff : Pin}
                  onClick={() => update(x.id, { pinned: !meta[x.id]?.pinned })}
                />
                <Button
                  label={
                    members.includes(x.id)
                      ? "Remove from board · " + title(x)
                      : "Add to board · " + title(x)
                  }
                  icon={members.includes(x.id) ? Check : Plus}
                  active={members.includes(x.id)}
                  onClick={() =>
                    members.includes(x.id) ? remove(x.id) : add(x.id)
                  }
                />
              </div>
            ))}
            {!shown.length && (
              <div className="chat-note">
                {sessions.length ? "No matching chats" : "No conversations yet"}
              </div>
            )}
          </div>
          <button
            className="rail-link"
            onClick={() => go(board ? "Sessions" : "Chat board")}
          >
            {board ? <MessagesSquare /> : <PanelsTopLeft />}
            {board ? "Single chat" : "Chat board"}
            <small>{members.length}</small>
          </button>
        </section>
      )}
      {(!narrow || !phoneList) && (
        <div className="workspace-chats">
          <div className="boardbar">
            <Button
              label="Toggle conversations"
              icon={PanelLeft}
              onClick={() => (narrow ? list(true) : collapse(!collapsed))}
            />
            {board ? (
              <div className="board-picker">
                {naming ? (
                  <input
                    aria-label="Board name"
                    autoFocus
                    defaultValue={current.name}
                    onFocus={(e) => e.target.select()}
                    maxLength={36}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        e.target.value = current.name;
                        e.target.blur();
                      } else if (e.key === "Enter") e.target.blur();
                    }}
                    onBlur={(e) => {
                      if (e.target.value.trim())
                        setField("name", e.target.value.trim());
                      renameBoard(false);
                    }}
                  />
                ) : (
                  <select
                    aria-label="Current board"
                    value={current.id}
                    disabled={broadcasting}
                    onChange={(e) => {
                      selectBoard(e.target.value);
                      report("");
                    }}
                  >
                    {boards.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.members.length}/6)
                      </option>
                    ))}
                  </select>
                )}
                <Button
                  label="Rename board"
                  icon={Pencil}
                  onClick={() => renameBoard(true)}
                />
                <Button
                  label="New board"
                  disabled={broadcasting}
                  icon={Plus}
                  onClick={newBoard}
                />
                {boards.length > 1 && (
                  <Button
                    label="Delete board"
                    icon={X}
                    disabled={broadcasting}
                    onClick={deleteBoard}
                  />
                )}
              </div>
            ) : (
              <b>Session chat</b>
            )}
            {board && (
              <span className="summary">
                {ids.filter((id) => details(id)?.status === "Running").length}{" "}
                running ·{" "}
                {ids.filter((id) => details(id)?.status === "Completed").length}{" "}
                completed
              </span>
            )}
            <div className="space" />
            {board && ids.length > 0 && (
              <button
                className="chat-action"
                disabled={broadcasting}
                onClick={() => {
                  if (
                    !confirm(
                      "Clear this board? The sessions will keep running.",
                    )
                  )
                    return;
                  saveMembers([]);
                  mute([]);
                  report("");
                }}
              >
                Clear board
              </button>
            )}
            {!board && (
              <button className="chat-action" onClick={() => go("Chat board")}>
                <PanelsTopLeft />
                Board ({members.length})
              </button>
            )}
          </div>
          <div
            className={"chat-grid" + (hover ? " drag-over" : "")}
            data-count={ids.length}
            onDragOver={(e) => {
              if (board) {
                e.preventDefault();
                drag(true);
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) drag(false);
            }}
            onDrop={(e) => board && drop(e)}
          >
            {ids.length ? (
              ids.map(panel)
            ) : (
              <section className="blank-chats">
                {board ? <SquareDashedMousePointer /> : <MessagesSquare />}
                <h2>
                  {board ? "Build your chat board" : "Start a conversation"}
                </h2>
                <p>
                  {board
                    ? "Drag up to six sessions here or use the plus beside a chat. Each chat keeps its own history and controls."
                    : "Send a task to Codex or Claude Code, or connect a computer to find existing chats."}
                </p>
                <div className="choices">
                  {board && sessions.length ? (
                    <button
                      className="primary"
                      onClick={() => {
                        if (narrow) list(true);
                        collapse(false);
                        filter("All");
                        search("");
                      }}
                    >
                      Choose chats
                    </button>
                  ) : (
                    <button className="primary" onClick={() => start()}>
                      <Plus />
                      New session
                    </button>
                  )}
                  <button className="light" onClick={() => go("Connections")}>
                    Connections
                  </button>
                </div>
              </section>
            )}
          </div>
          {board && ids.length > 0 && (
            <section className="shared">
              <div className="shareline">
                <b
                  title={ready
                    .map((id) => title(all[id] || details(id)))
                    .join(", ")}
                >
                  {ready.length} of {ids.length} recipients
                </b>
                <span>
                  {waiting > 0 && waiting + " will queue · "}⌘ ⇧ B to focus
                </span>
              </div>
              <Composer
                key={current.id}
                id={"broadcast-" + current.id}
                shared
                box={box}
                busy={!ready.length || broadcasting}
                label="Message all available chats…"
                send={broadcast}
              />
              {outcome && <p role="status">{outcome}</p>}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
