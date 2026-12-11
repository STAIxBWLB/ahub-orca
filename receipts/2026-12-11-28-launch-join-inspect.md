# Receipt: #28 launch join hook, local inspect

Run on 2026-12-11 with Orca CLI 1.4.304 on macOS. `orca plugin validate .` and `orca plugin check .` both exited 0. This is a local CLI receipt; the CI-pinned Orca CLI 1.4.255 run is pending. The inspect content hash below describes the tree before this receipt was added. Adding this receipt changes the inspected tree.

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
      "version": "0.2.1",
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
    "contentHash": "40d7fb2862a0122f61695509c7cfdd5f83ae4fd7e5b0adc21c90f5d5b4f0e5a4",
    "fileCount": 56,
    "totalBytes": 468829
  }
}
```

Not run: CI-pinned Orca CLI validation and inspect, plus native loading and launch behavior in an isolated Orca profile; those remain CI and person-run legs.
