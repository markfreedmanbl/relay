import React, { useState } from "react";
import { Keyboard, X } from "lucide-react";

const groups = [
  [
    "Workspace",
    [
      ["Show or hide shortcuts", "⌘ /"],
      ["Search the workspace", "⌘ K"],
      ["New session", "⌘ N"],
      ["Connections", "⌘ ,"],
      ["Close a dialog", "Esc"],
    ],
  ],
  [
    "Chat board",
    [
      ["Focus a chat by its position", "⌘ 1–6"],
      ["Focus the shared composer", "⌘ ⇧ B"],
      ["Send to selected chats", "⌘ Enter"],
    ],
  ],
  [
    "Writing messages",
    [
      ["Send or queue in one chat", "Enter"],
      ["Insert a new line", "⇧ Enter"],
      ["Copy selected text", "⌘ C"],
      ["Paste text or attach an image", "⌘ V"],
      ["Undo typing", "⌘ Z"],
      ["Redo typing", "⌘ ⇧ Z"],
    ],
  ],
];
export default function Shortcuts() {
  const [query, set] = useState("");
  const matches = groups
    .map(([group, items]) => [
      group,
      items.filter(([name, keys]) =>
        (
          group +
          " " +
          name +
          " " +
          keys +
          " " +
          keys.replace("⌘", "command").replace("⇧", "shift")
        )
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
      ),
    ])
    .filter(([, items]) => items.length);
  return (
    <dialog
      id="shortcuts"
      aria-labelledby="help-title"
      onClose={() => set("")}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <div className="key-guide">
        <div className="heading">
          <Keyboard />
          <h2 id="help-title">Keyboard shortcuts</h2>
          <div className="space" />
          <button
            className="icon"
            aria-label="Close shortcuts"
            onClick={() => document.getElementById("shortcuts").close()}
          >
            <X />
          </button>
        </div>
        <input
          aria-label="Find a shortcut"
          placeholder="Find a shortcut…"
          value={query}
          onChange={(e) => set(e.target.value)}
        />
        {matches.map(([group, items]) => (
          <div className="key-group" key={group}>
            <h3>{group}</h3>
            {items.map(([name, keys]) => (
              <div key={name}>
                <span>{name}</span>
                <div>
                  {keys.split(" ").map((key) => (
                    <kbd key={key}>{key}</kbd>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ))}
        {!matches.length && <p>No matching shortcuts</p>}
        <p>⌘ Command · ⇧ Shift · ↵ Enter</p>
      </div>
    </dialog>
  );
}
export function toggleGuide() {
  const dialog = document.getElementById("shortcuts");
  if (dialog.open) dialog.close();
  else {
    dialog.showModal();
    dialog.querySelector("input").focus();
    dialog.scrollTop = 0;
  }
}
