# Changelog

## Unreleased

New: you can opt in per workspace to join Claude or Codex launches from Orca to agent-hub. It is off by
default; ahub 0.58.0 or newer keeps the launch's options, and any refusal leaves Orca's launch unchanged.

- Launch join (#28): the trusted worker passes Orca's original command string to `ahub launch-line` as one
  argument, then rechecks the opt-in and exact local workspace binding before handing back ahub's command
  and environment. It never chooses a peer, role or account. Failures produce a separate panel notice.
- Contract: copied companion CLI v4 from agent-hub v0.58.0. No capability was added; the native launch leg
  remains person-run and NOT RUN.

## 0.2.2

New in 0.2.2: the plugin page shows a cover and screenshots of the panel. The plugin itself is unchanged: no new capability, so an update from 0.2.1 keeps its approval.

- Listing (#5): cover and four screenshots (workspace list and hub status, light and dark), captured with demo projects only.

## 0.2.1

New in 0.2.1: Show status works again with ahub 0.57.0, whose status response outgrew the 8 KiB limit.

- Status view (#40): accepts up to 1 MiB of ahub status output so current hub responses fit.

## 0.2.0

New in 0.2.0: the status panel marks hub peers running in the selected workspace's Orca panes. Orca asks you to approve the update again because `agent:read` lets the companion receive agent status events for those markers.

- Status view (#17): peers that run in one of the selected workspace's Orca panes are marked "Orca agent here", matched by the pane key in Orca's agent status events against the hub's `orcaPaneKey`; the key never reaches the panel. Adds the `agent.status.changed` event and the `agent:read` capability, so updating asks for approval again.
- Contract: the companion now reads companion CLI contract v2 (copied from agent-hub v0.53.0); a hub on v1 keeps working, without the marker.
- Console focus (#19): a complete terminal list now clears closed console IDs across both console types and previous bindings for the same workspace.
- Status view (#31): empty pane keys no longer produce a marker or occupy the pane cache.
- Verification docs (#33): added a person-run console focus procedure for Orca 1.4.259 or newer. Its native result remains NOT RUN.

## 0.1.2

New in 0.1.2: the panel fits more workspaces on screen, and the action buttons stay in view after you select one, however long the list is.

- Panel: compact rows (the branch only when it differs from the name, the folder on one line with a long path cut at the start, the host on the same line, the full path on hover), and the actions, the status box and the result kept in view at the panel's bottom, just above the help links, under a list of any length. The buttons sit in a 2 by 2 grid and give press feedback.

## 0.1.1

New in 0.1.1: a fresh install opens your local workspaces again. In 0.1.0 every workspace on this Mac was refused as remote until a host setting was filled; Orca's own `local` host now counts as this Mac with no setting. Clicking Open console again shows the console the plugin already opened instead of a second one (Orca 1.4.259 or newer), and a workspace on another host offers a copyable `cd '<folder>' && 'ahub' 'console'` for that host. No new capability: an update from 0.1.0 asks for the same five.

- Console focus (#16): Open console and Open family console show the terminal they created earlier, instead of opening a second one, while Orca still lists it in the same workspace and the workspace binding is unchanged. Uses Orca host API 1.7 `terminal.list` and `terminal.focus` (Orca 1.4.259 or newer, checked with `orca.host.has`), which fall under the `workspace:read` and `workspace:write` capabilities already granted: no new capability, and `engines.orca` stays `>=1.4.252`. Terminal ids are held in worker memory and never written to the plugin's storage, settings or log; Orca's audit log records the host calls with them. On an older Orca every click creates a terminal, as before.
- Remote rows (#16): a workspace refused as `remote` now carries `cd '<folder>' && 'ahub' 'console'` with its folder on that host, single-quoted, for Copy command. Only a POSIX absolute folder is used; anything else, and `unsupported_platform`, keep the plain `'ahub' 'console'`. Nothing of it runs on this Mac.
- Fix (#12): workspaces on Orca's own `local` host (the machine Orca and this plugin run on, per `orca host list`) are this Mac without any setting. Before, every workspace was refused as remote until "Host ids that mean this Mac" was filled, so a fresh install could open nothing. That setting is now "Other host ids that mean this Mac" and is usually left empty; SSH and unknown host ids, and a missing host id, are still refused as before.

## 0.1.0

New in 0.1.0: the first release. An agent-hub panel in Orca lists your workspaces, marks the ones whose hub is running, and opens the existing agent-hub console, dashboard or family console for the one you pick, on this Mac only. It remembers your pick for the palette commands and `Mod+Alt+Shift+H`. It approves, assigns and stops nothing. Install with `orca plugin install STAIxBWLB/ahub-orca@v0.1.0` and approve the five capabilities Orca lists. It reads agent-hub only through the companion CLI contract v1, first shipped with agent-hub 0.37.0 (see COMPATIBILITY.md).

- Entry points (#5 U4): the selected workspace is remembered in the plugin's own storage (new capability `storage:own`; worker handlers `selection.remember` and `selection.recall`, which verify the binding before every write and use and drop one that no longer verifies). The panel selects it again on open. Palette commands Open console / Open dashboard / Show status act on it (Open console also on `Mod+Alt+Shift+H`); with nothing remembered, or a workspace that changed, they run nothing, and they never return a one-time link. Orca's `workspace.created` / `workspace.removed` redraw the list without running `ahub` and keep a selection still drawn with the same binding; `workspace.changed` marks a single matching row "focused in Orca?" as a hint that never selects. The content hash changes.
- Panel (#5 U3): rows that are agent-hub projects get a `hub running` / `hub stopped` badge from `ahub projects --json` (new worker handler `projects.read`, asked once after a list is drawn and only when a workspace binds on this Mac; reads only `[].root` and `[].state`; every workspace on a project's folder is matched, and a badge goes only on a row whose id, host, kind and real root are the ones matched). A missing `ahub`, or host settings that leave nothing openable, show one setup notice naming the setting. Help, Troubleshooting and Report an issue links, and the version and contract in the footer. README "Use" and "Access and privacy" describe U2 and U3.
- Panel (#5 U2): styled from Orca's theme tokens in light and dark, a version label and a folded "What it never does" note. Whole rows are selectable by click, arrow keys and Enter or Space (`listbox`/`option`). A filter box appears above 8 workspaces. Workspaces that cannot be opened here fold under "N not available on this Mac" with their reason. A refusal that names a command shows it with a Copy command button. The status state is a badge, and peers show state badges.
- Worker: a `remote` or `unsupported_platform` refusal now carries the `'ahub' 'console'` command, on list rows as well as on open, so the panel holds no command text of its own.
- Docs (#5 U1): the README is rewritten for people installing and using the plugin (requirements, install, use, settings, access and privacy, troubleshooting, uninstall, known limitations). The previous README is kept as `docs/design.md`. Added `COMPATIBILITY.md` and `RELEASE.md`.
- Added the plugin icon (`assets/icon.png`, source `assets/icon.svg`) and `author` to `orca-plugin.json`. No behaviour change; the content hash changes.
- Brought up from `integrations/orca/` of STAIxBWLB/agent-hub at commit `16b8251657a2196a472aa3c578450489286637d7` (STAIxBWLB/agent-hub#1387, T1). No behaviour change.
- Added `repository` and `homepage` to `orca-plugin.json` (accepted by `orca plugin validate` 1.4.255).
- Added `contract/companion-cli-v1.json` (copied from agent-hub PR #1388 head `0c427dd06a600fb0003977a8bde75bec097eb3e9`, ahub 0.37.0 unreleased; see `contract/SOURCE.md`) and `test/companion-cli-contract.test.ts`: the `shellQuote` vectors, the argv forms, the no-hub prefix and every status field the reader touches are checked against it.
- Added CI: `bun test`, then `plugin validate`, `plugin check` and `plugin inspect` of a pinned Orca CLI, and a tag check against the manifest version.
