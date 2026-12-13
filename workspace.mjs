import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { randomBytes, createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

export const sources = ["mail", "calendar", "slack", "notion"];
const scope = {
  mail: "https://www.googleapis.com/auth/gmail.readonly",
  calendar: "https://www.googleapis.com/auth/calendar.events.readonly",
};
const gmail = "https://gmail.googleapis.com/gmail/v1/users/me";
const notion = "https://api.notion.com/v1";
const slack = "https://slack.com/api";
const rnd = () => randomBytes(32).toString("base64url");
const iso = (t) => new Date(t).toISOString();
const clean = (s) =>
  String(s || "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

export function serviceLink(value) {
  try {
    const u = new URL(value);
    if (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      [
        "mail.google.com",
        "calendar.google.com",
        "meet.google.com",
        "slack.com",
        "notion.so",
        "notion.site",
        "zoom.us",
        "teams.microsoft.com",
      ].some((host) => u.hostname === host || u.hostname.endsWith("." + host))
    )
      return u.href;
  } catch {}
  return null;
}
async function json(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(16000),
  });
  if (!res.ok)
    throw Error(
      res.status === 429
        ? "Rate limited. Try again in a few minutes."
        : [401, 403].includes(res.status)
          ? "Check account permissions or reconnect this service."
          : "Service returned HTTP " + res.status + ".",
    );
  const value = await res.json();
  if (value.ok === false)
    throw Error(
      value.error === "missing_scope"
        ? "Slack requires the search:read user scope."
        : "Slack could not complete this request. Check the user token and workspace policy.",
    );
  return value;
}
const googleToken = (params) =>
  json("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams(params),
  });
async function authorize(source, credentials, open) {
  let client;
  try {
    client = JSON.parse(credentials).installed;
  } catch {}
  if (
    !client?.client_id?.endsWith(".apps.googleusercontent.com") ||
    !client.client_secret
  )
    throw Error("Choose a Google OAuth Desktop app credentials JSON file.");
  const state = rnd(),
    verifier = rnd();
  const callback = http.createServer();
  await new Promise((resolve, reject) =>
    callback.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  const redirect_uri =
    "http://127.0.0.1:" + callback.address().port + "/callback";
  let timer;
  try {
    const grant = new Promise((resolve, reject) => {
      timer = setTimeout(
        () => reject(Error("Google sign-in timed out.")),
        180000,
      );
      callback.on("request", (req, res) => {
        const u = new URL(req.url, redirect_uri);
        if (
          u.pathname !== "/callback" ||
          u.searchParams.get("state") !== state
        ) {
          res.writeHead(400);
          res.end();
          return;
        }
        const code = u.searchParams.get("code");
        res.setHeader("Content-Type", "text/plain");
        res.end(
          "Return to Relay to check the connection. You can close this tab.",
        );
        if (!code) reject(Error("Google sign-in was cancelled."));
        else resolve(code);
      });
    });
    const query = new URLSearchParams({
      client_id: client.client_id,
      redirect_uri,
      response_type: "code",
      scope: scope[source],
      state,
      access_type: "offline",
      prompt: "consent",
      code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    });
    await open("https://accounts.google.com/o/oauth2/v2/auth?" + query);
    const auth = {
      client_id: client.client_id,
      client_secret: client.client_secret,
    };
    const result = await googleToken({
      ...auth,
      code: await grant,
      code_verifier: verifier,
      redirect_uri,
      grant_type: "authorization_code",
    });
    if (!result.refresh_token)
      throw Error(
        "Google did not grant offline access. Reconnect to continue.",
      );
    return { mode: "google", ...auth, refresh_token: result.refresh_token };
  } finally {
    clearTimeout(timer);
    callback.close();
  }
}
const nativeScripts = {
  mail: `const app=Application("Mail")
 const inbox=app.inbox.messages
 const result=[]
 const total=Math.min(25,inbox.length)
 for(let i=0;i<total;i++){
  try{
   const m=inbox[i]
   result.push({id:String(m.id()),title:m.subject()||"(No subject)",from:m.sender(),date:m.dateReceived().toISOString(),unread:!m.readStatus()})
  }catch{}
 }
 JSON.stringify(result)`,
  calendar: `const app=Application("Calendar")
 const start=new Date();start.setHours(0,0,0,0)
 const end=new Date(start);end.setDate(end.getDate()+7)
 const result=[]
 for(const cal of app.calendars()){
 const entries=cal.events.whose({_and:[{startDate:{"<":end}},{endDate:{">":start}}]})()
 for(const event of entries){
 let allDay=false
 try{allDay=event.alldayEvent()}catch(e){try{allDay=event.allDayEvent()}catch(ignored){}}
 result.push({id:cal.name()+":"+event.uid()+":"+event.startDate().getTime(),title:event.summary()||"Busy",from:cal.name(),date:event.startDate().toISOString(),end:event.endDate().toISOString(),allDay,text:event.location()||""})
 }
 }
 JSON.stringify(result)`,
};
async function native(source, id) {
  const script = id
    ? `const m=Application("Mail").inbox.messages.byId(${Number(id)})
 JSON.stringify({text:m.content().slice(0,75000)})`
    : nativeScripts[source];
  try {
    const res = await promisify(execFile)(
      "/usr/bin/osascript",
      ["-l", "JavaScript", "-e", script],
      { timeout: 45000, maxBuffer: 3000000 },
    );
    return JSON.parse(res.stdout);
  } catch {
    throw Error(
      "Check that the Mac app is set up and allow Relay in System Settings → Privacy & Security → Automation.",
    );
  }
}
function plain(part) {
  if (part?.mimeType === "text/plain" && part.body?.data)
    return Buffer.from(part.body.data, "base64url").toString("utf8");
  return (part?.parts || []).map(plain).filter(Boolean).join("\n");
}
export async function fetchItems(
  source,
  token,
  request = json,
  now = new Date(),
) {
  const headers = { Authorization: "Bearer " + token };
  if (source === "mail") {
    const list = await request(
      gmail + "/messages?labelIds=INBOX&maxResults=25",
      { headers },
    );
    const rows = [];
    for (let i = 0; i < (list.messages || []).length; i += 5) {
      rows.push(
        ...(await Promise.all(
          list.messages.slice(i, i + 5).map(async ({ id }) => {
            const m = await request(
              gmail +
                "/messages/" +
                encodeURIComponent(id) +
                "?format=metadata&metadataHeaders=Subject&metadataHeaders=From",
              { headers },
            );
            const header = (k) =>
              m.payload?.headers?.find((h) => h.name.toLowerCase() === k)
                ?.value;
            return {
              id,
              title: header("subject") || "(No subject)",
              from: header("from") || "Gmail",
              date: iso(+m.internalDate),
              unread: m.labelIds?.includes("UNREAD"),
              text: clean(m.snippet),
              url: "https://mail.google.com/mail/u/0/#all/" + m.threadId,
            };
          }),
        )),
      );
    }
    return rows;
  }
  if (source === "calendar") {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    const params = new URLSearchParams({
      timeMin: iso(start),
      timeMax: iso(end),
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: "250",
    });
    const list = await request(
      "https://www.googleapis.com/calendar/v3/calendars/primary/events?" +
        params,
      { headers },
    );
    return (list.items || [])
      .filter(
        (x) =>
          x.status !== "cancelled" &&
          !x.attendees?.some((a) => a.self && a.responseStatus === "declined"),
      )
      .map((x) => ({
        id: x.id,
        title: x.summary || "Busy",
        from:
          x.location ||
          x.organizer?.displayName ||
          x.organizer?.email ||
          "Google Calendar",
        date: x.start.dateTime || x.start.date + "T00:00:00",
        end: x.end.dateTime || x.end.date + "T00:00:00",
        allDay: !!x.start.date,
        text: clean(x.description?.replace(/<[^>]*>/g, " ")),
        url: x.htmlLink,
        join:
          x.hangoutLink ||
          x.conferenceData?.entryPoints?.find(
            (e) => e.entryPointType === "video",
          )?.uri,
      }));
  }
  if (source === "slack") {
    const user = await request(slack + "/auth.test", {
      method: "POST",
      headers,
    });
    const results = await Promise.all(
      ["<@" + user.user_id + ">", "is:dm"].map((query) =>
        request(
          slack +
            "/search.messages?" +
            new URLSearchParams({
              query,
              sort: "timestamp",
              sort_dir: "desc",
              count: "30",
            }),
          { headers },
        ),
      ),
    );
    const unique = new Map();
    for (const item of results.flatMap((x) => x.messages?.matches || [])) {
      if (item.user === user.user_id) continue;
      const id = item.channel.id + "-" + item.ts;
      unique.set(id, {
        id,
        title: item.username || item.user || "Slack",
        from:
          item.channel.is_im || item.channel.id.startsWith("D")
            ? "Direct message"
            : "#" + item.channel.name,
        date: iso(Number(item.ts) * 1000),
        text: clean(item.text).replaceAll("<@" + user.user_id + ">", "@you"),
        url: item.permalink,
      });
    }
    return [...unique.values()];
  }
  const result = await request(notion + "/search", {
    method: "POST",
    headers: {
      ...headers,
      "Notion-Version": "2022-06-28",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      filter: { property: "object", value: "page" },
      sort: { direction: "descending", timestamp: "last_edited_time" },
      page_size: 40,
    }),
  });
  return result.results
    .filter((x) => !x.archived)
    .map((page) => ({
      id: page.id,
      title:
        Object.values(page.properties || {})
          .find((p) => p.type === "title")
          ?.title?.map((t) => t.plain_text)
          .join("") || "Untitled page",
      date: page.last_edited_time,
      from: "Notion",
      url: page.url,
    }));
}
export function createWorkspace({
  home,
  safeStorage,
  openExternal,
  request = json,
}) {
  const file = path.join(home, "connections.bin");
  const cache = new Map(),
    pending = new Map(),
    access = new Map();
  let config;
  function load() {
    if (!safeStorage.isEncryptionAvailable())
      throw Error("Unlock the Mac keychain first.");
    if (!config)
      config = fs.existsSync(file)
        ? JSON.parse(safeStorage.decryptString(fs.readFileSync(file)))
        : {};
    return config;
  }
  function save(next) {
    fs.writeFileSync(
      file + ".tmp",
      safeStorage.encryptString(JSON.stringify(next)),
      { mode: 0o600 },
    );
    fs.renameSync(file + ".tmp", file);
    config = next;
  }
  async function bearer(c) {
    if (c.token) return c.token;
    const saved = access.get(c);
    if (saved && saved.until > Date.now()) return saved.token;
    const { mode, ...auth } = c;
    const value = await googleToken({ ...auth, grant_type: "refresh_token" });
    access.set(c, {
      token: value.access_token,
      until: Date.now() + 1000 * (value.expires_in - 90),
    });
    return value.access_token;
  }
  async function collect(source, c) {
    const rows =
      c.mode === "apple"
        ? await native(source)
        : await fetchItems(source, await bearer(c), request);
    return {
      source,
      mode: c.mode,
      synced: Date.now(),
      items: rows.map((x) => ({
        ...x,
        source,
        url: serviceLink(x.url),
        join: serviceLink(x.join),
      })),
    };
  }
  async function refresh(source, c, force) {
    if (!c) return { source, items: [] };
    const prior = cache.get(c);
    if (!force && prior && Date.now() - prior.synced < 115000) return prior;
    if (!pending.has(c))
      pending.set(
        c,
        collect(source, c)
          .then((value) => {
            if (config[source] === c) cache.set(c, value);
            return value;
          })
          .catch((err) => ({
            ...prior,
            source,
            items: prior?.items || [],
            mode: c.mode,
            error: err.message,
          }))
          .finally(() => pending.delete(c)),
      );
    const data = await pending.get(c);
    return config[source] === c ? data : { source, items: [] };
  }
  return async function work(b) {
    const { source, op, mode } = b;
    const current = load();
    if (op === "workFeed")
      return {
        enabled: true,
        feeds: await Promise.all(
          sources.map((s) => refresh(s, current[s], b.force)),
        ),
      };
    if (!sources.includes(source)) throw Error("Unknown service");
    const c = current[source];
    if (op === "workDisconnect") {
      const next = { ...current };
      delete next[source];
      save(next);
      cache.delete(c);
      access.delete(c);
      return true;
    }
    if (op === "workConnect") {
      let candidate;
      if (["calendar", "mail"].includes(source)) {
        if (mode === "apple") candidate = { mode };
        else candidate = await authorize(source, b.credentials, openExternal);
      } else {
        const token = b.credentials?.trim();
        if (!token || token.length > 4000 || /\s/.test(token))
          throw Error("Enter a valid integration token.");
        if (source === "slack" && !token.startsWith("xoxp-"))
          throw Error("Use a Slack user OAuth token with search:read.");
        candidate = { mode: "api", token };
      }
      const feed = await collect(source, candidate);
      save({ ...load(), [source]: candidate });
      cache.delete(c);
      access.delete(c);
      cache.set(candidate, feed);
      return true;
    }
    const item = cache.get(c)?.items.find((i) => i.id === b.item);
    if (!item) throw Error("Refresh this service to load the item.");
    if (op === "workOpen") {
      const target = b.join ? item.join : item.url;
      if (!target) throw Error("No link available.");
      await openExternal(target);
      return true;
    }
    if (op === "workRead") {
      if (source === "mail" && c.mode === "apple")
        return native(source, item.id);
      if (source === "mail") {
        const data = await request(
          gmail + "/messages/" + encodeURIComponent(item.id) + "?format=full",
          { headers: { Authorization: "Bearer " + (await bearer(c)) } },
        );
        return {
          text:
            plain(data.payload).slice(0, 75000) ||
            clean(data.snippet) ||
            "Open Gmail for HTML content.",
        };
      }
      if (source === "notion") {
        const result = await request(
          notion +
            "/blocks/" +
            encodeURIComponent(item.id) +
            "/children?page_size=100",
          {
            headers: {
              Authorization: "Bearer " + c.token,
              "Notion-Version": "2022-06-28",
            },
          },
        );
        return {
          text:
            result.results
              .map(
                (x) =>
                  x[x.type]?.rich_text?.map((t) => t.plain_text).join("") ||
                  x[x.type]?.title ||
                  "",
              )
              .filter(Boolean)
              .join("\n\n")
              .slice(0, 75000) || "Open the page to see embedded content.",
        };
      }
      return { text: item.text };
    }
    throw Error("Unknown operation");
  };
}
