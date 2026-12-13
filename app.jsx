import { AgentOptions, useImages, ConnectorList } from "./Options";
import { useHub, Hub, HubDialog, Connections } from "./Hub";
import { Sun, Inbox, CalendarDays, BookOpen, Bookmark } from "lucide-react";
const hubPages = ["Today", "Inbox", "Calendar", "Notion", "Saved"];
import Chats from "./Chats";
import Shortcuts, { toggleGuide } from "./Shortcuts";
import { Keyboard } from "lucide-react";
import { PanelsTopLeft, MessagesSquare } from "lucide-react";
const B = "Chat board";
import Devices from "./Bridge";
const mac = location.search === "?mac";
if (mac) document.documentElement.classList.add("mac");
import { Count, Loading, tilt, dissolve, Flash, swap } from "./motions";
import React, { useState as state, useEffect as effect } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  SquareTerminal,
  GitPullRequest,
  GitPullRequestDraft,
  CircleDot,
  BookMarked,
  CirclePlay,
  Settings,
  Search,
  Plus,
  ArrowRight,
  ChevronRight,
  PanelLeft,
  RefreshCw,
  X,
  GitBranch,
  MessageSquare,
  CheckCircle2,
  XCircle,
  Clock3,
  MinusCircle,
  Layers,
  Activity,
  Box,
  ArrowUpRight,
  LoaderCircle,
  Bot,
  FolderGit2,
  SlidersHorizontal,
} from "lucide-react";
import Landscape from "./Landscape";
import "./style.css";
const A = "Active sessions",
  S = "Sessions",
  P = "Pull requests",
  I = "Issues",
  R = "Repositories",
  W = "Actions",
  O = "Overview",
  C = "Connections",
  agents = ["Codex", "Claude Code"];
const icons = {
  Today: Sun,
  Inbox,
  Calendar: CalendarDays,
  Notion: BookOpen,
  Saved: Bookmark,
  [S]: MessagesSquare,
  [B]: PanelsTopLeft,
  [P]: GitPullRequest,
  [I]: CircleDot,
  [R]: BookMarked,
  [W]: CirclePlay,
  [O]: LayoutDashboard,
  [C]: Settings,
};
const blank = {
  repos: [],
  prs: [],
  issues: [],
  sessions: [],
  auth: {},
  errors: [],
};
const format = (d) => {
  let m = Math.max(0, (Date.now() - Date.parse(d)) / 60000);
  return m < 1
    ? "now"
    : m < 60
      ? Math.floor(m) + "m ago"
      : m < 1440
        ? Math.floor(m / 60) + "h ago"
        : Math.floor(m / 1440) + "d ago";
};
async function api(op, params = {}) {
  const res = await fetch("/api", {
    method: "POST",
    headers: { "x-relay": "1", "Content-Type": "application/json" },
    body: JSON.stringify({ ...params, op }),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error);
  return data;
}
function Logo({ agent }) {
  return (
    <img
      width="29"
      height="29"
      alt={agent}
      src={agent === "Codex" ? "/codex.svg" : "/claude-color.svg"}
    />
  );
}
function App() {
  const hub = useHub(api);
  const [chosen, selectChat] = state(localStorage.relayLast || "");
  function openChat(id) {
    selectChat(id);
    go(S);
  }
  async function refreshChats() {
    const sessions = await api("sessions");
    set((d) => ({ ...d, sessions }));
  }
  const [notice, notify] = state("");
  effect(() => {
    if (notice) {
      const t = setTimeout(() => notify(""), 2900);
      return () => clearTimeout(t);
    }
  }, [notice]);
  const [page, setPage] = state("Today"),
    [data, set] = state(blank),
    [dialog, show] = state(null),
    [busy, setBusy] = state(false),
    [q, query] = state(""),
    [repo, filter] = state(""),
    [error, warn] = state(""),
    [runs, setRuns] = state([]),
    [collapsed, toggle] = state(false),
    [runError, runWarn] = state(""),
    [runLoading, setRL] = state(true),
    [name, setName] = state(localStorage.relayName || "");
  const { repos, prs, issues, sessions, auth, login, devices = [] } = data;
  const connected = (a) => auth[a] || devices.some((d) => d.auth[a]);
  const devicePanel = (
    <Devices api={api} devices={devices} update={() => sync(true)} />
  );
  async function sync(force = false) {
    setBusy(true);
    try {
      set(await api("dashboard", { force }));
      warn("");
    } catch (e) {
      warn(e.message);
    } finally {
      setBusy(false);
    }
  }
  effect(() => {
    sync();
    const t = setInterval(() => sync(), 120000);
    const s = setInterval(
      () =>
        Promise.all([api("sessions"), api("devices")])
          .then(([sessions, devices]) =>
            set((d) => ({ ...d, sessions, devices })),
          )
          .catch(() => {}),
      4000,
    );
    const key = (e) => {
      if (document.querySelector(".hub-dialog[open]")) return;
      if ((e.metaKey || e.ctrlKey) && (e.key === "/" || e.code === "Slash")) {
        e.preventDefault();
        if (!e.repeat) toggleGuide();
        return;
      }
      if (document.querySelector("dialog[open]")) return;

      if (e.metaKey && e.key === "n") {
        e.preventDefault();
        show({ type: "New session", agent: "Codex" });
      }
      if (e.metaKey && e.key === ",") {
        e.preventDefault();
        go(C);
      }
      if (e.key === "Escape") show(null);
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        show({ type: "Search" });
      }
    };
    window.addEventListener("keydown", key);
    return () => {
      clearInterval(t);
      clearInterval(s);
      window.removeEventListener("keydown", key);
    };
  }, []);
  const current = repo || repos[0]?.repo;
  effect(() => {
    let valid = true;
    if (current) {
      setRL(true);
      runWarn("");
      api("runs", { repo: current })
        .then((rows) => valid && setRuns(rows))
        .catch((e) => valid && runWarn(e.message))
        .finally(() => valid && setRL(false));
    }
    return () => {
      valid = false;
    };
  }, [current, data.time]);
  const rows = { [P]: prs, [I]: issues, [S]: sessions, [R]: repos, [W]: runs };
  const active = sessions.filter((x) => x.status === "Running").length;
  const counts = { [P]: data.pt, [I]: data.it, [R]: repos.length, [S]: active };
  function go(p, r = "") {
    setPage(p);
    query("");
    filter(r);
    show(null);
    toggle(false);
    window.scrollTo(0, 0);
  }
  const start = (agent = "Codex", r = current, body = "", branch) =>
    show({ type: "New session", agent, repo: r, body, branch });
  const display = name || login || "there";
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
  function nav(p) {
    let Icon = icons[p];
    return (
      <button
        key={p}
        className={page === p ? "selected" : ""}
        onClick={() => go(p)}
      >
        <Icon />
        {p}
        {[P, S, I].includes(p) && counts[p] > 0 && (
          <small>
            <Count n={counts[p]} />
          </small>
        )}
      </button>
    );
  }
  function row(p, x) {
    const Icon =
      p === P && x.draft
        ? GitPullRequestDraft
        : p === W
          ? { success: CheckCircle2, failure: XCircle, skipped: MinusCircle }[
              x.status
            ] || Clock3
          : icons[p];
    return (
      <button
        key={p + (x.id || x.repo + x.number)}
        className={"item " + (p === W ? "workflow" : "")}
        onClick={() => (p === S ? openChat(x.id) : show({ type: p, x }))}
      >
        {x.agent ? (
          <Logo agent={x.agent} />
        ) : (
          <Icon
            className={
              x.draft || x.status === "skipped"
                ? "gray"
                : p === P || x.status === "success"
                  ? "green"
                  : x.status === "failure"
                    ? "red"
                    : "accent"
            }
          />
        )}
        <span className="grow">
          <b>{x.title}</b>
          <span className="meta">
            {p === R ? x.repo : p === W ? x.branch : x.repo.split("/").pop()}
            {[P, I].includes(p) && " #" + x.number}
            {x.agent && " · " + x.agent + " · " + (x.device || "Relay host")}
            {p === P && x.draft && <em>Draft</em>}
            {p === W && " · " + x.status.replaceAll("_", " ")}
          </span>
        </span>
        {x.agent && <em>{x.status}</em>}
        <time>{format(x.date)}</time>
      </button>
    );
  }
  function heading(p, label = p) {
    return (
      <div className="heading">
        <h2>{label}</h2>
        <button onClick={() => go(p)} className="link">
          View all <ArrowRight />
        </button>
      </div>
    );
  }
  const agentList = (
    <section>
      <div className="heading">
        <h2>Coding agents</h2>
        <button
          className="icon"
          title="Manage connections"
          onClick={() => go(C)}
        >
          <Settings />
        </button>
      </div>
      {agents.map((a) => (
        <div key={a} className="agent">
          <Logo agent={a} />
          <div className="grow">
            <b>{a}</b>
            <span className="meta" key={String(auth[a])}>
              <i className={auth[a] ? "on" : ""} />
              {auth[a]
                ? sessions.some((s) => s.status === "Running" && s.agent === a)
                  ? "Running"
                  : "Ready"
                : connected(a)
                  ? "Paired device"
                  : data.time
                    ? "Sign in required"
                    : "Checking…"}
            </span>
          </div>
          <button
            className="light"
            onClick={() =>
              swap(() =>
                connected(a) ? start(a) : show({ type: C, agent: a }),
              )
            }
          >
            {connected(a) ? (
              <>
                <Plus /> Start
              </>
            ) : (
              "Connect"
            )}
          </button>
        </div>
      ))}
    </section>
  );
  const empty = !data.time ? (
    <Loading n={7} />
  ) : (
    <div className="empty">{busy ? "Loading…" : "No matching items"}</div>
  );
  const match = (x) =>
    (!repo || x.repo === repo) &&
    [
      x.title,
      x.repo,
      x.status,
      x.number,
      x.branch,
      x.agent,
      x.device,
      x.author,
      x.draft ? "draft" : "",
    ]
      .join(" ")
      .toLowerCase()
      .includes(q.toLowerCase());
  const results = rows[page]?.filter(match);
  const create = () =>
    show({
      type: page === I ? "New issue" : "New pull request",
      repo: current,
    });
  return (
    <div className={collapsed ? "app collapsed" : "app"}>
      <aside>
        <div className="brand">
          <span>
            <Layers />
          </span>
          Relay
        </div>
        <nav>
          {hubPages.map(nav)}
          <label>Coding</label>
          {[O, S, B].map(nav)}
          <label>GitHub</label>
          {[R, P, I, W].map(nav)}
          <details className="repo-fold">
            <summary>Recent repos</summary>
            {repos.slice(0, 4).map((r, i) => (
              <button
                className="recent"
                key={r.repo}
                onClick={() => show({ type: R, x: r })}
              >
                <span className={"square c" + i} />
                <b>{r.title}</b>
              </button>
            ))}
          </details>
        </nav>
        <div className="bottom">
          <button onClick={toggleGuide} aria-keyshortcuts="Meta+/">
            <Keyboard />
            Shortcuts<kbd>⌘ /</kbd>
          </button>
          {nav(C)}
          <button className="profile" onClick={() => go(C)}>
            <span className="avatar">{display.slice(0, 1).toUpperCase()}</span>
            <span className="grow">
              <b>{login || "Workspace"}</b>
              <span className="meta">Personal workspace</span>
            </span>
            <Settings />
          </button>
        </div>
      </aside>
      <main>
        <header>
          <button
            className="icon"
            aria-label="Toggle sidebar"
            aria-expanded={window.innerWidth > 960 ? !collapsed : collapsed}
            onClick={() => toggle(!collapsed)}
          >
            <PanelLeft />
          </button>
          <span className="divider" />
          <strong>{page}</strong>
          <div className="space" />
          <button
            aria-label="Search"
            className="search"
            onClick={() => show({ type: "Search" })}
          >
            <Search />
            <span>Search…</span>
            <kbd>⌘ K</kbd>
          </button>
          <button
            className="icon"
            onClick={() => {
              sync(true);
              hub.refresh(true);
            }}
            title="Refresh"
          >
            <RefreshCw className={busy || hub.busy ? "spin" : ""} />
          </button>
          <button className="primary new" onClick={() => swap(() => start())}>
            <Plus /> New session
          </button>
        </header>
        {page === S || page === B ? (
          <Chats
            {...{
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
            }}
            board={page === B}
          />
        ) : (
          <article>
            {[error, ...data.errors].filter(Boolean).map((e) => (
              <p className="error" key={e}>
                {e}
              </p>
            ))}
            {hubPages.includes(page) ? (
              <Hub
                key={page}
                {...{ hub, page, go, display, greeting, data, row }}
              />
            ) : page === O ? (
              <>
                <div className="hero">
                  <Landscape />
                  <div className="fade" />
                  <div className="greet">
                    <div>
                      {new Date().toLocaleDateString("en-US", {
                        weekday: "long",
                        month: "long",
                        day: "numeric",
                      })}
                    </div>
                    <h1>
                      Good {greeting}, {display}
                    </h1>
                    <span>Here’s what’s happening in your workspace.</span>
                  </div>
                </div>
                <div className="metrics">
                  {[S, P, I, R].map((p, i) => {
                    const Icon = icons[p];
                    return (
                      <button
                        key={p}
                        onPointerMove={tilt}
                        onPointerLeave={(e) =>
                          (e.currentTarget.style.transform = "")
                        }
                        onClick={() => go(p)}
                      >
                        <div className={"tile c" + i}>
                          <Icon />
                        </div>
                        <div>
                          <span>{[A, "Open PRs", "Open issues", R][i]}</span>
                          {data.time ? (
                            <Count n={counts[p] ?? "–"} />
                          ) : (
                            <strong className="ghost" />
                          )}
                        </div>
                        <ChevronRight />
                      </button>
                    );
                  })}
                </div>
                <div className="columns">
                  <div className="stack">
                    {sessions.length > 0 && (
                      <section>
                        {heading(S, "Recent sessions")}
                        {sessions.slice(0, 3).map((x) => row(S, x))}
                      </section>
                    )}
                    <section>
                      {heading(P)}
                      {prs.length
                        ? prs.slice(0, 7).map((x) => row(P, x))
                        : empty}
                    </section>
                  </div>
                  <div className="stack">
                    {agentList}
                    <section>
                      {heading(W, "Workflow runs")}
                      <div className="repoLine">
                        <BookMarked />
                        {current}
                      </div>
                      {runError ? (
                        <p className="error">{runError}</p>
                      ) : runLoading && !runs.length ? (
                        <Loading n={4} />
                      ) : runs.length ? (
                        runs.slice(0, 4).map((x) => row(W, x))
                      ) : (
                        empty
                      )}
                    </section>
                  </div>
                </div>
              </>
            ) : page === C ? (
              <div className="stack">
                <h1>Connections</h1>
                <Connections hub={hub} />
                <ConnectorList api={api} />
                {devicePanel}
                {agentList}
                <section>
                  <div className="agent">
                    <img src="/github.svg" width="28" />
                    <div>
                      <b>GitHub</b>
                      <span className="meta">
                        {login || "Run gh auth login, then refresh."}
                      </span>
                    </div>
                  </div>
                </section>
                <section className="pad">
                  <h2>Workspace</h2>
                  <p>
                    New tasks get their own checkout. Saved sessions resume in
                    the original project. Only resume idle conversations on
                    trusted devices.{" "}
                    {auth.ephemeral &&
                      "Codex runs in ephemeral mode because its home directory is read-only."}
                  </p>
                  <label>
                    Display name
                    <input
                      value={name}
                      placeholder={display}
                      onChange={(e) => {
                        setName(e.target.value);
                        localStorage.relayName = e.target.value;
                      }}
                    />
                  </label>
                </section>
              </div>
            ) : (
              <>
                <div className="heading">
                  <h1>{page}</h1>
                  {[P, I].includes(page) && (
                    <button className="light" onClick={create}>
                      <Plus />
                      {page === I ? "New issue" : "New pull request"}
                    </button>
                  )}
                </div>
                <div className="filters">
                  <div className="filter">
                    <input
                      placeholder={"Filter " + page.toLowerCase() + "…"}
                      value={q}
                      onChange={(e) => query(e.target.value)}
                    />
                    {q && (
                      <button
                        aria-label="Clear filter"
                        onClick={(e) => {
                          const field = e.currentTarget.previousSibling;
                          dissolve(field);
                          query("");
                          field.focus();
                        }}
                      >
                        <X />
                      </button>
                    )}
                  </div>
                  {page !== R && (
                    <select
                      value={page === W ? current : repo}
                      onChange={(e) => filter(e.target.value)}
                    >
                      {page !== W && <option value="">All repositories</option>}
                      {[
                        ...new Set([
                          ...repos.map((r) => r.repo),
                          ...rows[page].map((r) => r.repo),
                        ]),
                      ].map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                    </select>
                  )}
                </div>
                <section>
                  {page === W && runError ? (
                    <p className="error">{runError}</p>
                  ) : results?.length ? (
                    results.map((x) => row(page, x))
                  ) : (
                    empty
                  )}
                </section>
              </>
            )}
          </article>
        )}
      </main>
      <Shortcuts />
      {hub.dialog && <HubDialog hub={hub} />}
      {notice && <Flash message={notice} />}
      {dialog && (
        <Modal
          key={JSON.stringify(dialog)}
          {...{
            dialog,
            openChat,
            hub,
            show,
            rows,
            go,
            start,
            row,
            sync,
            auth,
            repos,
            notify,
            devices,
          }}
        />
      )}
    </div>
  );
}
function Modal({
  openChat,
  hub,
  dialog,
  show,
  rows,
  go,
  start,
  row,
  sync,
  auth,
  repos,
  notify,
  devices,
}) {
  const { type, x = {}, agent } = dialog;
  const [d, detail] = state(null),
    [busy, wait] = state(false),
    [error, warn] = state(""),
    [body, write] = state(dialog.body || ""),
    [title, setTitle] = state(""),
    [a, choose] = state(agent),
    [repo, select] = state(dialog.repo || x.repo || repos[0]?.repo);
  const [target, targetDevice] = state(
    auth[a] ? "" : devices.find((p) => p.auth[a])?.id || "",
  );
  const [settings, configure] = state({}),
    [models, setModels] = state([]);
  const upload = useImages();
  effect(() => {
    if (type === "New session")
      api("models")
        .then(setModels)
        .catch(() => {});
  }, []);
  const selectedAuth = target
    ? devices.find((p) => p.id === target)?.auth || {}
    : auth;
  const base = repos.find((r) => r.repo === repo)?.branch;
  const [branch, setBranch] = state(dialog.branch || base || "main");
  const close = () => show(null);
  effect(() => {
    const main = document.querySelector("main"),
      aside = document.querySelector("aside"),
      focus = document.activeElement;
    main.inert = aside.inert = true;
    if (!focus.closest(".modal"))
      document.querySelector(".modal button")?.focus();
    return () => {
      main.inert = aside.inert = false;
      focus?.focus();
    };
  }, []);
  const pr = type === P,
    task = type === "New session",
    creating = type.startsWith("New ");
  const fetchData = () =>
    api(type === W ? "jobs" : "detail", { ...x, pr })
      .then(detail)
      .catch((e) => warn(e.message));
  effect(() => {
    if ([W, P, I].includes(type)) fetchData();
  }, []);
  async function act(op, extra = {}) {
    wait(true);
    warn("");
    try {
      const res = await api(op, {
        ...x,
        repo,
        branch,
        base,
        agent: a,
        title,
        body,
        sha: d?.item?.head?.sha,
        ...(op === "start" ? { ...settings, images: upload.images } : {}),
        ...(op === "start" && target ? { peer: target } : {}),
        ...extra,
      });
      if (op === "merge" && !res.merged) throw Error(res.message);
      if (op === "start") openChat(res);
      else if (op === "signIn") {
        notify("Claude Code signed in");
        close();
      } else if (["comment", "review"].includes(op)) {
        write("");
        await fetchData();
      } else close();
      if (
        [
          "pull",
          "comment",
          "review",
          "close",
          "merge",
          "create",
          "rerun",
        ].includes(op)
      )
        notify(
          {
            pull: "Pull request created",
            comment: "Comment posted",
            review: "Review submitted",
            close: "Closed on GitHub",
            merge: "Pull request merged",
            create: "Issue created",
            rerun: "Workflow requested",
          }[op],
        );
      sync(true);
    } catch (e) {
      warn(e.message);
    } finally {
      wait(false);
    }
  }
  const confirmAction = (op, label) => {
    if (window.confirm(label + " in " + repo + "?")) act(op);
  };
  const workMatches =
    type === "Search"
      ? hub.items
          .filter((x) =>
            [x.from, x.title, x.source, x.text]
              .join(" ")
              .toLowerCase()
              .includes(body.toLowerCase()),
          )
          .slice(0, body ? 50 : 4)
      : [];
  const matches =
    type === "Search"
      ? Object.entries(rows).flatMap(([p, l]) =>
          l
            .filter((y) =>
              [y.repo, y.title, y.number, y.agent]
                .join(" ")
                .toLowerCase()
                .includes(body.toLowerCase()),
            )
            .slice(0, body ? 50 : 3)
            .map((y) => row(p, y)),
        )
      : [];
  const textarea = (
    <textarea
      placeholder={
        task
          ? "Describe the coding task…"
          : creating
            ? "Description"
            : "Write a message…"
      }
      rows="4"
      value={body}
      onChange={(e) => write(e.target.value)}
    />
  );
  const loading = error ? null : <Loading n={3} />;
  return (
    <div
      className="overlay"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <section
        className="modal"
        aria-label={type}
        aria-modal="true"
        role="dialog"
      >
        <div className="heading">
          <h2>{type === C ? "Connect " + agent : type}</h2>
          <button aria-label="Close" className="icon" onClick={close}>
            <X />
          </button>
        </div>
        <fieldset disabled={busy}>
          {x.title && (
            <div>
              <h2>{x.title}</h2>
              <p>
                {repo} {x.number && "#" + x.number}
              </p>
            </div>
          )}
          {type === "Search" ? (
            <>
              <input
                autoFocus
                placeholder="Search messages, meetings, pages, sessions and GitHub…"
                value={body}
                onChange={(e) => write(e.target.value)}
              />
              <div>
                {workMatches.map((x) => (
                  <button
                    key={x.source + x.id}
                    className="item"
                    onClick={() => {
                      close();
                      hub.open({ x });
                    }}
                  >
                    <span className="grow">
                      <b>{x.title}</b>
                      <span className="meta">
                        {x.source} · {x.from} · {x.text}
                      </span>
                    </span>
                  </button>
                ))}
                {matches.length
                  ? matches
                  : workMatches.length
                    ? null
                    : "No results"}
              </div>
            </>
          ) : type === C ? (
            <>
              <p>
                Sign in on this computer or pair another computer from
                Connections. Credentials stay with the CLI.
              </p>
              {mac && agent === "Claude Code" ? (
                <button className="primary" onClick={() => act("signIn")}>
                  Sign in with Claude
                </button>
              ) : (
                <pre>
                  {agent === "Codex" ? "codex login" : "claude auth login"}
                </pre>
              )}
              <button
                className="primary"
                onClick={() => {
                  sync(true);
                  go(C);
                }}
              >
                Manage connections
              </button>
            </>
          ) : creating ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                act(task ? "start" : type === "New issue" ? "create" : "pull");
              }}
            >
              {task && (
                <div className="choices">
                  {agents.map((v) => (
                    <button
                      type="button"
                      className={v === a ? "chosen light" : "light"}
                      key={v}
                      onClick={() =>
                        swap(() => {
                          choose(v);
                          configure({});
                          if (!selectedAuth[v])
                            targetDevice(
                              auth[v]
                                ? ""
                                : devices.find((p) => p.auth[v])?.id || "",
                            );
                        })
                      }
                    >
                      <Logo agent={v} />
                      {v}
                    </button>
                  ))}
                </div>
              )}
              {task && devices.length > 0 && (
                <label>
                  Run on
                  <select
                    value={target}
                    onChange={(e) => targetDevice(e.target.value)}
                  >
                    <option value="">Relay host</option>
                    {devices.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Repository
                <select
                  value={repo}
                  onChange={(e) => {
                    select(e.target.value);
                    setBranch(
                      repos.find((r) => r.repo === e.target.value).branch,
                    );
                  }}
                >
                  {repos.map((r) => (
                    <option key={r.repo}>{r.repo}</option>
                  ))}
                </select>
              </label>
              {type !== "New issue" && (
                <label>
                  {task
                    ? "Starting branch"
                    : "Published branch to merge into " + base}
                  <input
                    required
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                  />
                </label>
              )}
              {!task && (
                <input
                  required
                  placeholder="Title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              )}
              {task ? (
                <div {...upload.handlers}>
                  {textarea}
                  <AgentOptions
                    key={a}
                    agent={a}
                    settings={settings}
                    change={(patch) => configure((v) => ({ ...v, ...patch }))}
                    upload={upload}
                    models={target ? [] : models}
                  />
                </div>
              ) : (
                textarea
              )}
              {task && (
                <p>
                  Use trusted repositories only. The agent can run commands and
                  edit files in a separate checkout. Changes stay local unless
                  published.
                </p>
              )}
              {task && !selectedAuth[a] ? (
                <button
                  type="button"
                  className="light"
                  onClick={() => show({ type: C, agent: a })}
                >
                  Connect {a}
                </button>
              ) : (
                <button
                  className="primary"
                  disabled={
                    !repo || (task && (!body.trim() || upload.busy)) || busy
                  }
                >
                  {task ? "Start session" : "Create on GitHub"}
                </button>
              )}
            </form>
          ) : type === R ? (
            <>
              <span>{x.description}</span>
              <p>
                {x.language} · {x.branch}
              </p>
              <div className="choices">
                {[P, I, W, S].map((p) => (
                  <button className="light" key={p} onClick={() => go(p, repo)}>
                    {p}
                  </button>
                ))}
              </div>
              <button className="primary" onClick={() => start("Codex", repo)}>
                New session
              </button>
            </>
          ) : type === W ? (
            d ? (
              <>
                {d.map((j) => (
                  <details key={j.id}>
                    <summary>
                      {j.name} · {j.conclusion || j.status}
                    </summary>
                    {j.steps?.map((t) => (
                      <p key={t.number}>
                        {t.name} · {t.conclusion || t.status}
                      </p>
                    ))}
                  </details>
                ))}
                <button
                  className="light"
                  onClick={() => confirmAction("rerun", "Re-run workflow")}
                >
                  Re-run workflow
                </button>
              </>
            ) : (
              loading
            )
          ) : d ? (
            <>
              <b>
                {d.item.user.login} · {d.item.state}
              </b>
              {pr && (
                <>
                  <code>
                    {d.item.head.ref} → {d.item.base.ref}
                  </code>
                  <span className="green">
                    +{d.item.additions}{" "}
                    <span className="red">−{d.item.deletions}</span> ·{" "}
                    {d.item.changed_files} files
                  </span>
                </>
              )}
              <div className="prose">{d.item.body}</div>
              {pr && (
                <div>
                  {d.files.map((f) => (
                    <details key={f.filename}>
                      <summary>{f.filename}</summary>
                      <pre>{f.patch || "Patch unavailable"}</pre>
                    </details>
                  ))}
                </div>
              )}
              {d.comments.map((c) => (
                <div className="prose" key={c.id}>
                  <b>{c.user.login}</b>
                  {c.body}
                </div>
              ))}
              <button
                className="light"
                onClick={() =>
                  start(
                    "Codex",
                    repo,
                    (pr ? "Review pull request" : "Investigate issue") +
                      " #" +
                      x.number +
                      " in " +
                      repo,
                    pr ? d.item.head.ref : undefined,
                  )
                }
              >
                Open in new session
              </button>
              {textarea}
              <div className="choices">
                <button
                  disabled={!body.trim()}
                  className="primary"
                  onClick={() => act("comment")}
                >
                  Comment
                </button>
                {pr && (
                  <>
                    <button
                      className="light"
                      disabled={!body.trim()}
                      onClick={() =>
                        act("review", { event: "REQUEST_CHANGES" })
                      }
                    >
                      Request changes
                    </button>
                    <button
                      className="light"
                      onClick={() =>
                        window.confirm("Approve this PR?") &&
                        act("review", { event: "APPROVE" })
                      }
                    >
                      Approve
                    </button>
                    <button
                      className="light"
                      disabled={x.draft}
                      onClick={() =>
                        confirmAction("merge", "Squash and merge #" + x.number)
                      }
                    >
                      Squash merge
                    </button>
                  </>
                )}
                <button
                  className="light"
                  onClick={() => confirmAction("close", "Close #" + x.number)}
                >
                  Close #{x.number}
                </button>
              </div>
            </>
          ) : (
            loading
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {busy && (
            <p className="thinking" role="status">
              Working…
            </p>
          )}
        </fieldset>
      </section>
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
