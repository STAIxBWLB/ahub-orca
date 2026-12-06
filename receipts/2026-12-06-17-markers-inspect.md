# receipt: #17 contract v2 and Orca agent markers, inspect with the pinned CLI

Run: 2026-12-06, CI job "Plugin inspect" of run 47605975770 on PR #27 head `4e33a7150c138057969378cf30324096208a9db4`, Orca CLI 1.4.255 (the CI pin), Linux runner. The output is copied from the job log as it was; only the runner checkout path is replaced by `<repo>`. The capability list shows `agent:read` beside the five of v0.1.2, and the contributions show the `agent.status.changed` event.

The content hash is of that head. Later commits on the PR (the receipt itself, the drop of the pre-1.7 workspace id fallback) change it; CI runs the same inspect on every head.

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
      "version": "0.1.2",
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
            "description": "Read the name, branch, and terminal list of your focused workspace, and get notified when workspaces are created or removed"
          },
          {
            "kind": "workspace:write",
            "description": "Open your workspaces and their files in Orca, and run its built-in commands"
          },
          {
            "kind": "terminal:send",
            "description": "Type and run commands in your terminals, local and SSH"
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
            "kind": "keybindings",
            "name": "Mod+Alt+Shift+H",
            "detail": "open-console"
          }
        ]
      }
    },
    "contentHash": "3831e464c5fa557287a6fcfe5cb039aa2bae16017ff284472f5220c8a7e42a2b",
    "fileCount": 51,
    "totalBytes": 392936
  }
}
```

Not run: native delivery of `agent.status.changed` to this worker and the marker in a real Orca ([native-receipt.md](../native-receipt.md) step 8d), the person's step.
