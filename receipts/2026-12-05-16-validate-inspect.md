# receipt: validate and inspect after console focus (#16)

Run: 2026-12-05, local Orca CLI 1.4.290, macOS, on the #16 branch before the PR. CI runs the same commands on Ubuntu with the pinned CLI 1.4.255.

What changed for Orca: the worker now calls `terminal.list` and `terminal.focus` (host API 1.7, Orca 1.4.259), guarded by `orca.host.has`. No capability, command, keybinding or setting changed. Capabilities: `workspace:read, workspace:write, terminal:send, settings:own, storage:own`. `validate` reports no warning.

Content hash of the working tree at the time of the run (`orca plugin inspect . --json`, `contentHash`): `5aed090be16f433e6c5a260cb48743ee9bf9ab899abfcddfc74171f7792dfa36`. Every later commit, including this receipt's, changes it; it is not a release claim ([RELEASE.md](../RELEASE.md)).

Not run: loading into a real Orca profile (`--approve` is the person's step), and focusing a real terminal. Focus, its fallbacks and the remote command are checked against fixtures only.

## `orca plugin validate .`

```
<repo>/orca-plugin.json: ok
local.agent-hub-companion 0.1.0 (trusted-worker)
  Runs its own code in a separate Node.js process on the Orca host, with your user account’s access to that machine.
  - Read your projects and workspaces (names, branches, paths and agent status) and the terminals in them, and get notified when they change
  - Open and rename your workspaces, hide projects from the sidebar or show them again, focus their terminals, open their files in Orca, and run its built-in commands
  - Open terminals, close the ones it opened or that are in your focused workspace, and type and run commands in your terminals, local and SSH
  - Read and change the plugin's own settings
  - Store data in the plugin's own storage folder
  adds panels: agent-hub
  adds commands: agent-hub: Open console (remembered workspace)
  adds commands: agent-hub: Open dashboard (remembered workspace)
  adds commands: agent-hub: Show status (remembered workspace)
  adds keybindings: Mod+Alt+Shift+H
  Loading or enabling it needs --approve <fingerprint>; Orca prints the fingerprint.
```
