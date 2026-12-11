# Receipt: #28 launch join hook, local inspect

Run on 2026-12-11 with Orca CLI 1.4.304 on macOS, on the PR #45 tree after the round-3 review fixes (manifest version 0.2.2). `orca plugin validate .` and `orca plugin check .` both exited 0. This is a local CLI receipt. The CI-pinned Orca CLI 1.4.255 ran validate, check and inspect on head 2ebeae5 (the commit before this refresh) and passed; CI on the final head is in the PR checks. The inspect content hash below describes the tree before this receipt was refreshed, since refreshing it changes the inspected tree.

The output is copied from `orca plugin inspect . --json` (exit 0); only the local checkout paths are replaced by `<repo>`. It shows the `agent.launch.before` hook and the existing six capabilities, with no new capability.

## `orca plugin inspect . --json` (exit 0)

```json
{
  "ok": true,
  "result": {
    "path": "<repo>",
    "file": "<repo>/orca-plugin.json",
    "kind": "plugin",
    "valid": true,
    "errors": [],
    "plugin": {
      "pluginKey": "local.agent-hub-companion",
      "name": "agent-hub",
      "version": "0.2.2",
      "needsApproval": true,
      "grants": {
        "execution": "trusted-worker",
        "executionDescription": "Runs its own code in a separate Node.js process on the Orca host, with your user account’s access to that machine.",
        "capabilities": [
          {
            "kind": "agent:read",
            "description": "Get notified when agent status changes"
          },
          {
            "kind": "workspace:read",
            "description": "Read your projects and workspaces (names, branches, paths and agent status) and the terminals in them, and get notified when they change"
          },
          {
            "kind": "workspace:write",
            "description": "Open and rename your workspaces, hide projects from the sidebar or show them again, focus their terminals, open their files in Orca, and run its built-in commands"
          },
          {
            "kind": "terminal:send",
            "description": "Open terminals, close the ones it opened or that are in your focused workspace, and type and run commands in your terminals, local and SSH"
          },
          {
            "kind": "settings:own",
            "description": "Read and change the plugin's own settings"
          },
          {
            "kind": "storage:own",
            "description": "Store data in the plugin's own storage folder"
          }
        ],
        "contributions": [
          {
            "kind": "panels",
            "name": "agent-hub"
          },
          {
            "kind": "commands",
            "name": "agent-hub: Open console (remembered workspace)"
          },
          {
            "kind": "commands",
            "name": "agent-hub: Open dashboard (remembered workspace)"
          },
          {
            "kind": "commands",
            "name": "agent-hub: Show status (remembered workspace)"
          },
          {
            "kind": "events",
            "name": "agent.status.changed"
          },
          {
            "kind": "hooks",
            "name": "agent.launch.before"
          },
          {
            "kind": "keybindings",
            "name": "Mod+Alt+Shift+H",
            "detail": "open-console"
          }
        ]
      }
    },
    "contentHash": "13e25511ae4c79d907dc7962c8b51a5b20bca439f987247c9099a0a214b70951",
    "fileCount": 70,
    "totalBytes": 1244770
  }
}
```

Not run: native loading and launch behavior in an isolated Orca profile; that remains a person-run leg.
