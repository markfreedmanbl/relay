import React, { useEffect, useState, useRef } from "react";
import {
  Mail,
  Hash,
  CalendarDays,
  ArrowRight,
  Plus,
  Bookmark,
  Inbox,
  Video,
  ExternalLink,
  X,
  Check,
  Clock,
  CalendarCheck,
  Unplug,
  ChevronRight,
  FolderKanban,
} from "lucide-react";
import Landscape from "./Landscape";
import { Loading } from "./motions";
import "./hub.css";

const names = {
  mail: "Email",
  slack: "Slack",
  calendar: "Calendar",
  notion: "Notion",
};
const sources = Object.keys(names);
const icons = { mail: Mail, slack: Hash, calendar: CalendarDays };
const time = (d) =>
  new Date(d).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const date = (d) =>
  new Date(d).toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
const key = (x) => x.source + "-" + x.id;
const offset = (n) => {
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() + n);
  return day;
};
function Icon({ source }) {
  const Glyph = icons[source];
  return (
    <span className={"hubicon " + source}>
      {Glyph ? <Glyph /> : <img src="/notion.svg" alt="" width={19} />}
    </span>
  );
}
export function useHub(api) {
  const [data, setData] = useState({ feeds: [] }),
    [busy, wait] = useState(true),
    [error, warn] = useState("");
  const [dialog, open] = useState(null);
  const [pins, save] = useState(() => {
    try {
      return JSON.parse(localStorage.relaySaved || "[]");
    } catch {
      return [];
    }
  });
  const seq = useRef(0);
  async function refresh(force = false) {
    const id = ++seq.current;
    wait(true);
    try {
      const next = await api("workFeed", { force });
      if (seq.current === id) {
        setData(next);
        warn("");
      }
    } catch (e) {
      if (seq.current === id) warn(e.message);
    } finally {
      if (seq.current === id) wait(false);
    }
  }
  useEffect(() => {
    refresh();
    const t = setInterval(() => refresh(), 120000);
    return () => clearInterval(t);
  }, []);
  function pin(x) {
    const k = key(x),
      p = pins.includes(k) ? pins.filter((y) => y !== k) : [k, ...pins];
    save(p);
    localStorage.relaySaved = JSON.stringify(p);
  }
  const feeds = Object.fromEntries(data.feeds.map((f) => [f.source, f]));
  const items = data.feeds
    .flatMap((f) => f.items)
    .sort((a, b) => new Date(b.date) - new Date(a.date));
  const row = (x) => (
    <WorkItem key={key(x)} {...{ x, open, pinned: pins.includes(key(x)) }} />
  );
  return {
    enabled: data.enabled,
    busy,
    error,
    refresh,
    feeds,
    items,
    open,
    dialog,
    pins,
    pin,
    row,
    api,
  };
}
function WorkItem({ x, open, pinned }) {
  const event = x.source === "calendar";
  const now =
    event && Date.now() >= Date.parse(x.date) && Date.now() < Date.parse(x.end);
  const summary = x.source === "slack" ? x.text : x.from;
  return (
    <button className="item work-item" onClick={() => open({ x })}>
      {event ? (
        <span className="event-clock">
          {x.allDay ? "All day" : time(x.date)}
          <span>{now ? "Now" : x.allDay ? "" : time(x.end)}</span>
        </span>
      ) : (
        <Icon source={x.source} />
      )}
      <span className="grow">
        <b>{x.title}</b>
        <span className="meta">
          {x.source === "slack" ? x.from + " · " : ""}
          {summary}
        </span>
      </span>
      {pinned && <Bookmark className="accent" aria-label="Saved" />}
      {x.unread && <em>Unread</em>}
      {event ? (
        x.join ? (
          <Video className="accent" />
        ) : (
          <ChevronRight />
        )
      ) : (
        <time>
          {new Date(x.date) >= offset(0) ? time(x.date) : date(x.date)}
        </time>
      )}
    </button>
  );
}
export function Connections({ hub }) {
  return (
    <section className="sources">
      <div className="heading">
        <h2>Work accounts</h2>
        <span className="meta">Read-only</span>
      </div>
      {!hub.enabled && !hub.busy && (
        <p className="pad">
          Manage these accounts in the Relay Mac app. Credentials stay on your
          computer.
        </p>
      )}
      {sources.map((s) => {
        const f = hub.feeds[s];
        return (
          <div className="agent" key={s}>
            <Icon source={s} />
            <div className="grow">
              <b>{names[s]}</b>
              <span className="meta">
                {f?.mode
                  ? f.error
                    ? "Needs attention"
                    : (f.mode === "apple"
                        ? "Apple "
                        : f.mode === "google"
                          ? "Google "
                          : "") +
                      "Connected · " +
                      time(f.synced)
                  : {
                      mail: "Apple Mail or Gmail",
                      calendar: "Apple Calendar or Google Calendar",
                      slack: "Direct messages and mentions",
                      notion: "Pages shared with Relay",
                    }[s]}
              </span>
            </div>
            <button className="light" onClick={() => hub.open({ source: s })}>
              {f?.mode ? "Manage" : "Connect"}
            </button>
          </div>
        );
      })}
    </section>
  );
}
function Setup({ hub, source: s, close }) {
  const [mode, setMode] = useState("apple"),
    [value, write] = useState(""),
    [busy, wait] = useState(false),
    [error, warn] = useState("");
  const existing = hub.feeds[s],
    google = ["mail", "calendar"].includes(s);
  async function submit(op) {
    wait(true);
    warn("");
    try {
      await hub.api(op, {
        source: s,
        mode: google ? mode : "api",
        credentials: value,
      });
      write("");
      await hub.refresh();
      close();
    } catch (e) {
      warn(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {existing?.mode && (
        <>
          <p>
            {existing.error ||
              "Connected. You can change the connection below or remove it from Relay. Removing it clears the local credentials and cached results."}
          </p>
          <button
            className="light"
            disabled={busy}
            onClick={() => submit("workDisconnect")}
          >
            <Unplug />
            Disconnect
          </button>
        </>
      )}
      {google && (
        <div className="choices">
          {["apple", "google"].map((v) => (
            <button
              key={v}
              className={"light " + (v === mode ? "chosen" : "")}
              aria-pressed={v === mode}
              onClick={() => {
                setMode(v);
                write("");
              }}
            >
              {v === "apple"
                ? "Use Mac accounts"
                : s === "mail"
                  ? "Gmail API"
                  : "Google Calendar API"}
            </button>
          ))}
        </div>
      )}
      {google ? (
        mode === "apple" ? (
          <p>
            Relay reads{" "}
            {s === "mail"
              ? "the latest 25 messages in your Mac Mail inbox"
              : "events for the next seven days in the Mac Calendar app"}
            . Add your Google account under System Settings → Internet Accounts
            if needed. Allow Automation when macOS asks.
          </p>
        ) : (
          <p>
            Enable the {s === "mail" ? "Gmail" : "Google Calendar"} API in your
            Google Cloud project. Create an OAuth client of type Desktop app,
            download its JSON file, and choose it below. Google opens in your
            default browser for read-only access.
          </p>
        )
      ) : s === "slack" ? (
        <p>
          Create a Slack app for your workspace and add the{" "}
          <code>search:read</code> user scope under OAuth & Permissions. Install
          it with workspace approval and enter its user OAuth token. Relay
          searches for recent DMs and mentions.
        </p>
      ) : (
        <p>
          Create a Notion internal integration with Read content permission. Add
          the integration to the pages you want in Relay and enter its secret
          below.
        </p>
      )}
      {hub.enabled ? (
        <>
          {google ? (
            mode === "google" && (
              <label>
                Desktop client JSON
                <input
                  type="file"
                  accept=".json"
                  onChange={async (e) => {
                    const file = e.target.files[0];
                    write(file && file.size < 64000 ? await file.text() : "");
                  }}
                />
              </label>
            )
          ) : (
            <label>
              {s === "slack"
                ? "Slack user OAuth token"
                : "Notion integration secret"}
              <input
                type="password"
                value={value}
                autoComplete="off"
                onChange={(e) => write(e.target.value)}
              />
            </label>
          )}
          <p>
            Connection details are encrypted on this Mac using Electron’s system
            storage. No messages are sent or marked as read by Relay.
          </p>
          <button
            className="primary"
            disabled={busy || (!(google && mode === "apple") && !value.trim())}
            onClick={() => submit("workConnect")}
          >
            {busy
              ? "Connecting…"
              : existing?.mode
                ? "Replace connection"
                : "Connect " + names[s]}
            <ArrowRight />
          </button>
        </>
      ) : (
        <p className="desktop-hint">
          Open Relay on your Mac and choose Connections → Work accounts to
          finish setup.
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
function Reader({ x, hub }) {
  const [text, setText] = useState(x.text),
    [busy, wait] = useState(false),
    [error, warn] = useState("");
  const params = { source: x.source, item: x.id };
  const saved = hub.pins.includes(key(x));
  useEffect(() => {
    if (["mail", "notion"].includes(x.source)) {
      wait(true);
      hub
        .api("workRead", params)
        .then((v) => setText(v.text))
        .catch((e) => warn(e.message))
        .finally(() => wait(false));
    }
  }, []);
  const launch = (join) =>
    hub.api("workOpen", { ...params, join }).catch((e) => warn(e.message));
  return (
    <>
      <div>
        <h2>{x.title}</h2>
        <p>{x.from}</p>
        <span className="meta">
          {date(x.date)} ·{" "}
          {x.allDay
            ? "All day"
            : time(x.date) + (x.end ? " – " + time(x.end) : "")}
        </span>
      </div>
      <div className="choices">
        <button className="light" onClick={() => hub.pin(x)}>
          {saved ? <Check /> : <Bookmark />}
          {saved ? "Saved" : "Save"}
        </button>
        {x.join && (
          <button className="primary" onClick={() => launch(true)}>
            <Video />
            Join meeting
          </button>
        )}
        {x.url && (
          <button className="light" onClick={() => launch(false)}>
            Open original <ExternalLink />
          </button>
        )}
      </div>
      {busy ? (
        <Loading n={2} />
      ) : (
        text && <div className="hub-text">{text}</div>
      )}
      {error && <p className="error">{error}</p>}
    </>
  );
}
export function HubDialog({ hub }) {
  const { x, source } = hub.dialog;
  const s = x?.source || source;
  const ref = useRef();
  const close = () => hub.open(null);
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onMouseDown={(e) => {
        if (e.target === ref.current) close();
      }}
      className="hub-dialog"
      aria-label={names[s]}
    >
      <section className="modal">
        <div className="heading">
          <Icon source={s} />
          <h2>{names[s]}</h2>
          <div className="space" />
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        <div className="hub-reader">
          {x ? (
            <Reader x={x} hub={hub} />
          ) : (
            <Setup {...{ hub, source, close }} />
          )}
        </div>
      </section>
    </dialog>
  );
}
export function Hub({ page, hub, go, display, greeting, data, row }) {
  const [q, search] = useState(""),
    [filter, tab] = useState("All"),
    [index, pick] = useState(0);
  const today = page === "Today",
    inbox = page === "Inbox",
    agenda = page === "Calendar",
    notes = page === "Notion",
    saved = page === "Saved";
  const { feeds, items, open, pins, busy } = hub;
  const connected = (s) => !!feeds[s]?.mode;
  const mail = items.filter((x) => ["mail", "slack"].includes(x.source));
  const messages = mail.filter(
    (x) => filter === "All" || names[x.source] === filter,
  );
  const pages = items.filter((x) => x.source === "notion");
  const events = items.filter((x) => x.source === "calendar").reverse();
  const onDay = (n) =>
    events.filter(
      (x) => new Date(x.date) < offset(n + 1) && new Date(x.end) > offset(n),
    );
  const next = events.filter((x) => new Date(x.end) > new Date());
  const visible = (
    inbox
      ? mail.filter(
          (x) =>
            filter === "All" ||
            names[x.source] === filter ||
            (filter === "Unread email" && x.unread),
        )
      : agenda
        ? onDay(index)
        : notes
          ? pages
          : items.filter((x) => pins.includes(key(x)))
  ).filter((x) =>
    [x.title, x.from, x.text].join(" ").toLowerCase().includes(q.toLowerCase()),
  );
  const missing = sources.filter((s) => !connected(s));
  function empty(label) {
    return <div className="empty">{label}</div>;
  }
  function link(p) {
    return (
      <button className="link" onClick={() => go(p)}>
        View all <ArrowRight />
      </button>
    );
  }
  function add(s) {
    return (
      <button
        className="add-source"
        key={s}
        onClick={() => open({ source: s })}
      >
        <Icon source={s} />
        <span>Connect {names[s]}</span>
        <Plus />
      </button>
    );
  }
  function heading(p, label = p) {
    return (
      <div className="heading">
        <h2>{label}</h2>
        {link(p)}
      </div>
    );
  }
  const running = data.sessions.filter((x) => x.status === "Running");
  const code = [
    ...running,
    ...data.sessions.filter((x) => x.status !== "Running"),
  ].slice(0, 3);
  const info = (
    <>
      {hub.error && (
        <p role="alert" className="error">
          {hub.error}
        </p>
      )}
      {Object.values(feeds)
        .filter((x) => x.error)
        .map((x) => (
          <button
            className="feed-error"
            key={x.source}
            onClick={() => open({ source: x.source })}
          >
            {names[x.source]} · {x.error}{" "}
            {x.synced ? "Last synced " + time(x.synced) : ""}
          </button>
        ))}
    </>
  );
  if (!today)
    return (
      <div className="hub stack">
        <div className="heading">
          <h1>{page}</h1>
          <button className="light" onClick={() => go("Connections")}>
            Manage accounts
          </button>
        </div>
        {info}
        {saved && (
          <p>Saved items appear while they’re in your connected feeds.</p>
        )}
        {agenda ? (
          <div className="week">
            {Array.from({ length: 7 }, (_, n) => (
              <button
                key={n}
                onClick={() => pick(n)}
                aria-pressed={n === index}
              >
                <span>
                  {n === 0
                    ? "Today"
                    : offset(n).toLocaleDateString([], { weekday: "short" })}
                </span>
                <strong>{offset(n).getDate()}</strong>
                <small>{onDay(n).length}</small>
              </button>
            ))}
          </div>
        ) : null}
        <section>
          <div className="tools-hub">
            {inbox && (
              <div className="tabs">
                {["All", "Email", "Slack", "Unread email"].map((v) => (
                  <button
                    aria-pressed={v === filter}
                    key={v}
                    onClick={() => tab(v)}
                  >
                    {v}
                  </button>
                ))}
              </div>
            )}
            <input
              value={q}
              placeholder={"Filter " + page.toLowerCase() + "…"}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          {visible.length ? (
            visible.map(hub.row)
          ) : busy ? (
            <Loading n={3} />
          ) : (
            empty(
              saved
                ? "Save a message, meeting or page to find it here."
                : agenda
                  ? "No events for this day."
                  : "No matching items.",
            )
          )}
          {!saved &&
            missing
              .filter((s) =>
                inbox
                  ? ["mail", "slack"].includes(s)
                  : notes
                    ? s === "notion"
                    : s === "calendar",
              )
              .map(add)}
        </section>
      </div>
    );
  return (
    <div className="hub stack">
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
          <span>
            {connected("calendar")
              ? onDay(0).length +
                (onDay(0).length === 1 ? " event today" : " events today")
              : "Your day in one place"}{" "}
            · {running.length} active session{running.length === 1 ? "" : "s"}
          </span>
        </div>
      </div>
      {info}
      <div className="day-grid">
        <div className="stack">
          <section>
            {heading("Inbox", "Inbox")}
            <div className="inbox-tabs tabs">
              {["All", "Email", "Slack"].map((t) => (
                <button
                  key={t}
                  onClick={() => tab(t)}
                  aria-pressed={filter === t}
                >
                  {t}
                </button>
              ))}
            </div>
            {busy && !mail.length ? (
              <Loading n={3} />
            ) : (
              messages.slice(0, 6).map(hub.row)
            )}
            {!busy &&
              missing
                .filter(
                  (s) =>
                    ["mail", "slack"].includes(s) &&
                    (filter === "All" || names[s] === filter),
                )
                .map(add)}
            {!busy &&
              !messages.length &&
              (filter === "All"
                ? connected("mail") && connected("slack")
                : connected(filter === "Email" ? "mail" : "slack")) &&
              empty("No recent messages.")}
          </section>
          <section>
            {heading("Pull requests", "Pull requests")}
            {data.prs.length ? (
              data.prs.slice(0, 4).map((x) => row("Pull requests", x))
            ) : data.time ? (
              empty("No open pull requests.")
            ) : (
              <Loading n={2} />
            )}
          </section>
        </div>
        <div className="stack">
          <section>
            {heading("Calendar", "Coming up")}
            {next.length ? (
              next.slice(0, 4).map((x, i) => (
                <React.Fragment key={key(x)}>
                  {(!i || date(x.date) !== date(next[i - 1].date)) && (
                    <div className="day-label">
                      {new Date(x.date) < offset(1) ? "Today" : date(x.date)}
                    </div>
                  )}
                  {hub.row(x)}
                </React.Fragment>
              ))
            ) : busy ? (
              <Loading />
            ) : connected("calendar") ? (
              empty("No upcoming events in the next seven days.")
            ) : (
              add("calendar")
            )}
          </section>
          <section>
            {heading("Sessions", "Coding sessions")}
            {code.length ? (
              code.map((x) => row("Sessions", x))
            ) : (
              <button className="add-source" onClick={() => go("Sessions")}>
                <MessagesIcon />
                Open conversations
                <ChevronRight />
              </button>
            )}
          </section>
          <section>
            {heading("Notion", "Recent pages")}
            {pages.length ? (
              pages.slice(0, 3).map(hub.row)
            ) : busy ? (
              <Loading />
            ) : connected("notion") ? (
              empty(
                "Share pages with your Notion integration to see them here.",
              )
            ) : (
              add("notion")
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
function MessagesIcon() {
  return (
    <span className="hubicon">
      <FolderKanban />
    </span>
  );
}
