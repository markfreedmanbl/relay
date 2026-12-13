# Relay for Mac

![Relay · Codex, Claude Code and GitHub](public/preview.png)

Relay is a personal Apple silicon desktop workspace built with Electron, React and a local Node service. It uses a native macOS window, the system traffic lights, and an NSGlassEffectView for Liquid Glass on supported macOS 26 systems, with sidebar vibrancy as a fallback. The desktop app runs locally. The browser version is optional.

## Today and work accounts

Today combines your inbox, upcoming events, coding sessions, pull requests and recent Notion pages. Use ⌘K to search loaded items, or open Inbox, Calendar, Notion and Saved from the sidebar. The app refreshes work feeds every two minutes while open. Saved keeps local identifiers and only displays items still in those feeds.

Open **Connections → Work accounts** on the Mac. Each source is optional and read-only within Relay. You can connect one provider per source.

- **Email and Calendar** can use the accounts already set up in Apple Mail and Calendar. Allow Automation when macOS prompts you. Relay requests up to 25 inbox messages and seven days of events. Apple Calendar scripting may omit recurring instances.
- **Gmail and Google Calendar** can also connect directly. Enable the Gmail and Google Calendar APIs in a Google Cloud project, configure the OAuth audience and add yourself as a test user if needed. Create a Desktop app OAuth client, download its JSON and select it separately for each source. Relay uses PKCE and requests gmail.readonly or calendar.events.readonly. Testing credentials may expire after a week. Direct Google sync covers 25 inbox messages and up to 250 primary calendar events over seven days.
- **Slack** requires a user OAuth token from a workspace-approved Slack app with the search:read user scope. Install the app to your workspace and enter the user token in Relay. This permission allows broad search. Relay requests the latest 30 matches each for mentions and DMs, removes duplicates and skips your own messages.
- **Notion** requires an internal integration with read content access. Share the relevant pages with it and enter its secret in Relay. Relay shows up to 40 recently edited pages and previews text from the first 100 top-level blocks.

Mail and page previews are limited to 75,000 characters. Open the original for rich content or replies where available. Relay does not send messages, change read status through the APIs, edit pages or RSVP.

Connection settings are encrypted with Electron safeStorage backed by the Mac keychain. Feed contents are held in memory. Relay does not automatically send work items to agents or paired devices. Disconnect removes the local connection. Revoke provider access separately to invalidate a token. The standalone browser and device helper cannot connect work accounts.

## Mac setup

Use an Apple silicon Mac with Git, GitHub CLI, Codex CLI and Claude Code installed. Relay looks for your tools in standard Homebrew, local bin and Codex app locations. Sign in to GitHub with gh auth login and to Codex with codex login. In Relay, choose Connections, then Connect next to Claude Code and sign in using the official browser flow. Claude Code does not need a pasted password or token. If the Mac blocks an unnotarized build, build from source using the steps below.

To run from source, use Node 22.12+ and npm, then run the following in the repository.

```sh
npm ci
npm run desktop
```

Build a local Apple silicon application with npm run mac. The result is dist/Relay-darwin-arm64/Relay.app. Distribution via Developer ID signing and Apple notarization is a separate step. The optional native glass module is installed in the packaging stage.

Choose **Shortcuts** in the sidebar or press **⌘/** to search the keyboard guide. Use ⌘N to start work, ⌘K to search and ⌘, for Connections. The desktop service binds to loopback on port 43317 and accepts requests with a per-launch app key. Session state lives in the application support folder. Stop running sessions before quitting.

## Chat and session management

Choose a model and reasoning effort under the prompt in New session or in each chat. Defaults defer to the installed CLI. Relay reads visible Codex model IDs and supported efforts from the host's model cache when present. Otherwise it offers common suggestions. Claude Code offers Sonnet, Opus and Haiku aliases. Choose Custom ID for other models. Your account, CLI version and model determine which combinations work. The caption under your message records requested settings. Changes apply to the next send, including a queued turn.

Use the paperclip, drop images on the composer or paste with ⌘V. Add a prompt and up to four PNG, JPEG, GIF or WebP images. Relay converts a still frame to JPEG at up to 2048 pixels on the longest edge. Shared images go to each selected recipient, with each chat's own settings. Update paired helpers before sending attachments or overrides. Relay records the attachment count in chat history. Codex receives temporary files removed after the turn and Claude Code receives images through stream input. Agents and providers may retain images in their own histories.

Use the pin beside any chat to move it to the top, then select Pinned to narrow the list. Pins and chat preferences are local to this installation.

**Connections → Agent connectors** lists MCP server names from the local Codex CLI and Claude Code user and project settings. Open a single Claude Code conversation to inspect connector status when reported by a Relay-run turn. Cloud-only apps, dynamic tools and all project-specific configuration may not appear. Manage MCP credentials and permissions with the provider. Work accounts are separate and do not grant tools to coding agents.

**Sessions** combines local conversations and chats from online paired computers. Search by title, repository, agent or device. Pin frequent chats, rename them or archive them without deleting provider history. Select a conversation to see its messages and activity, inspect changes or send a follow-up. Enter sends and Shift+Enter inserts a line break. A running agent accepts one queued message. It runs after success and is cancelled if the preceding task stops or fails.

**Chat board** puts up to six conversations side by side. At six chats the list collapses to give the board more room. The panel button brings it back. Press ⌘1 through ⌘6 to focus a numbered chat. Drag sessions from the list or use the plus button. Drag a card by its header to reorder. Create named boards with the plus beside the board selector. Removing a card or clearing a board leaves the agents running. Each chat has its own message field. Click a recipient checkbox to exclude a chat from shared prompts.

Press **⌘⇧B** on a board to focus the shared composer and **⌘Enter** to send to checked, available sessions. Use Ctrl instead of Command on other platforms. Read-only, offline and already queued chats are skipped. Saved sessions require confirmation before resuming in their original project directories. Review the recipient count before sending. Avoid asking multiple agents to edit the same files concurrently.

Board membership, titles, pins and archive preferences are local to this installation. Drafts last until the app or page closes. Temporary device links change on re-pairing, so re-add any disconnected cards from a previous pairing. Update the companion on other computers for queue support.

## Existing sessions and other computers

Relay discovers top-level JSONL conversations under the local Codex sessions and Claude projects directories. Saved conversations with a usable ID and an existing directory offer **Resume in original project**. Wait for the original session to go idle and close that client before resuming. The new turn runs with the original conversation ID and may edit the existing directory. The app displays sampled user and assistant text. It does not infer process status from file timestamps.

Relay can stop runs it owns and recognized Claude background jobs listed by the installed CLI. A transcript alone cannot give Relay control of a running terminal. Cloud-only conversations, sessions without a local transcript and logs on unpaired devices may be missing. Claude authorization is per computer.

To add another trusted computer, follow **Connections → Paired computers**. The Mac app uses a local SSH tunnel to the other computer's helper. The other computer needs Node, its own signed-in tools and existing SSH access from the Mac. Each helper uses a different forwarded port. Pairing is temporary. Keep the helper, SSH tunnel and desktop app running. Closing them ends live access. The optional hosted browser dashboard pairs through a tab on the source computer instead of SSH. A suspended tab may disconnect. A device drops off the list after 45 seconds without a heartbeat.

Only pair with your own trusted workspace. Pairing grants access to session names, requested transcripts, project paths and agent control. Device CLI credentials stay on the source computer. The helper uses its own local GitHub connection to launch fresh repository checkouts. Disconnecting does not stop already submitted work.

## Optional browser version

Use macOS or Linux with Node.js 22 or newer, Git, GitHub CLI and the Codex CLI installed. Claude Code is included as a project dependency. Install packages and sign in to the services you plan to use. Skip login commands for accounts already connected.

```sh
npm ci
gh auth login
codex login
npx claude auth login
npm start
```

Open [Relay](http://localhost:3000). Go to Connections to check the accounts and set your display name. Use the refresh icon after signing in. Use Cmd+K or Ctrl+K to search the loaded data.

## Working in Relay

- **Sessions** shows work started in Relay and discovered local Codex and Claude Code logs. The local view samples text at the beginning and end of each log. Provider support determines which controls are available.
- **New session** clones a branch into its own directory under ~/.relay and runs the selected CLI. Work only with trusted code. Agents can run commands and write files with the permissions of the local account. Separate directories do not provide security isolation. Stop, follow up or inspect tracked changes from Sessions. The status list also identifies untracked files. If the Codex home is read-only, new prompts in a checkout start fresh without previous model context.
- **Pull requests and Issues** list up to 100 open items of each kind involving the signed-in GitHub account. Counts show GitHub search totals. A detail view includes the first 100 comments and up to 100 changed files. GitHub can omit or truncate patches. Reviews, comments, merges, closing and creation are real GitHub operations subject to permissions. New PRs require an already published branch in the same repository. Relay does not automatically commit or push changes. Fork branches may need a separate checkout.
- **Repositories** lists up to 100 recently pushed accessible repositories. **Actions** shows 25 runs for the selected repository, with jobs, steps and a rerun control. Use the repository selector to change the feed. The overview starts with the most recently pushed repository.
- GitHub data refreshes every two minutes. Relay polls managed sessions every four seconds. An agent login indicator reflects CLI sign-in, not a model inference or billing check.

## Privacy and storage

Keep Relay private. The default server binds to loopback. It relies on the computer's access controls and has no multi-user authentication. Do not expose it publicly. Anyone with access to the server can read session content, launch agents and act with the connected GitHub account. A private preview may prevent social crawlers from retrieving the preview image.

Session output and checkouts stay on disk. RELAY_HOME overrides ~/.relay. Keep it outside your project and protect it like a source checkout. Stop running sessions before shutting down the server. If you restart during a run, the session is marked interrupted. Local logs are read from CODEX_HOME/sessions and CLAUDE_CONFIG_DIR/projects, defaulting to ~/.codex and ~/.claude for those homes.

## Development

Run npm run build to bundle React, local fonts and icons. Run npm test to exercise the server against local CLI fixtures. Tokens live in tokens.css, and Landscape.jsx draws the banner. The static preview image is public/preview.png. Use the Node server to serve the app and populate its social metadata.
