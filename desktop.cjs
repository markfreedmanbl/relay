const {
  app,
  BrowserWindow,
  Menu,
  dialog,
  systemPreferences,
  nativeTheme,
} = require("electron");
const os = require("node:os");
const { randomUUID } = require("node:crypto");
const path = require("node:path");
const origin = "http://127.0.0.1:43317";
const key = randomUUID();
let win;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    win?.show();
    win?.focus();
  });
  app.on("window-all-closed", () => app.quit());
  app
    .whenReady()
    .then(async () => {
      const home = os.homedir();
      process.env.PATH = [
        path.join(home, ".local/bin"),
        path.join(home, ".npm-global/bin"),
        "/opt/homebrew/bin",
        "/usr/local/bin",
        "/Applications/Codex.app/Contents/Resources",
        process.env.PATH,
      ].join(":");
      Object.assign(process.env, {
        PORT: "43317",
        RELAY_DESKTOP: "1",
        RELAY_APP_KEY: key,
        RELAY_HOME: path.join(app.getPath("userData"), "sessions"),
      });
      delete process.env.RELAY_HOST;
      delete process.env.RELAY_DEVICE;
      process.env.RELAY_ARCHIVE = path.join(__dirname, "Relay.zip");
      await import("./server.mjs");
      nativeTheme.themeSource = "light";
      const glass =
        process.platform === "darwin" &&
        parseInt(os.release()) >= 25 &&
        !systemPreferences.getUserDefault("reduceTransparency", "boolean");
      win = new BrowserWindow({
        title: "Relay",
        width: 1340,
        height: 900,
        minWidth: 880,
        minHeight: 620,
        show: false,
        titleBarStyle: "hiddenInset",
        trafficLightPosition: { x: 20, y: 16 },
        transparent: glass,
        backgroundColor: glass ? "#00000000" : "#e5f3f2",
        ...(!glass && process.platform === "darwin"
          ? { vibrancy: "sidebar" }
          : {}),
        webPreferences: {
          contextIsolation: true,
          sandbox: true,
          nodeIntegration: false,
          backgroundThrottling: false,
        },
      });
      const contents = win.webContents;
      contents.session.webRequest.onBeforeSendHeaders(
        { urls: ["<all_urls>"] },
        (details, done) => {
          if (
            details.webContentsId === contents.id &&
            new URL(details.url).origin === origin
          )
            details.requestHeaders["X-Relay-Desktop"] = key;
          done({ requestHeaders: details.requestHeaders });
        },
      );
      contents.session.setPermissionRequestHandler((wc, permission, done) =>
        done(
          wc === contents &&
            ["local-network-access", "loopback-network"].includes(permission),
        ),
      );
      contents.setWindowOpenHandler(() => ({ action: "deny" }));
      contents.on("will-navigate", (event, url) => {
        if (url !== origin + "/Relay.zip") event.preventDefault();
      });
      const sendKey = (key) => {
        for (const type of ["keyDown", "keyUp"])
          contents.sendInputEvent({ type, keyCode: key, modifiers: ["meta"] });
      };
      Menu.setApplicationMenu(
        Menu.buildFromTemplate([
          { role: "appMenu" },
          {
            label: "Workspace",
            submenu: [
              {
                label: "New Session",
                accelerator: "Command+N",
                click: () => sendKey("N"),
              },
              {
                label: "Search",
                accelerator: "Command+K",
                click: () => sendKey("K"),
              },
              {
                label: "Connections",
                accelerator: "Command+,",
                click: () => sendKey(","),
              },
            ],
          },
          { role: "editMenu" },
          { role: "viewMenu" },
          { role: "windowMenu" },
        ]),
      );
      win.setWindowButtonVisibility(true);
      await win.loadURL(origin + "/?mac");
      if (glass) {
        try {
          const lib = require("electron-liquid-glass");
          const id = (lib.default || lib).addView(win.getNativeWindowHandle(), {
            cornerRadius: 22,
          });
          if (!(id >= 0)) throw Error("Unsupported glass effect");
        } catch {
          win.setVibrancy("sidebar");
        }
      }
      win.show();
    })
    .catch((e) => {
      dialog.showErrorBox("Relay could not start", e.message);
      app.quit();
    });
}
