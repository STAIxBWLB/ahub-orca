# agent-hub for Orca

<img src="assets/icon.png" alt="" width="64" align="right">

**Open your project's agent-hub console or dashboard from Orca's sidebar.** Pick a workspace, then open
its existing agent-hub screen in one click. It is optional and removable: ahub and Orca each keep all of
their own functionality without it.

[![Orca 1.4.252+](https://img.shields.io/badge/Orca-1.4.252%2B-0f766e)](COMPATIBILITY.md)
[![macOS](https://img.shields.io/badge/platform-macOS%20local-475569)](#known-limitations)
[![MIT license](https://img.shields.io/badge/license-MIT-475569)](LICENSE)
[![CI](https://github.com/STAIxBWLB/ahub-orca/actions/workflows/ci.yml/badge.svg)](https://github.com/STAIxBWLB/ahub-orca/actions/workflows/ci.yml)

Version **0.2.2**. See the [changelog](CHANGELOG.md).

## What it does

A panel in Orca's right sidebar lists Orca's workspaces. You select one, and it opens an **existing**
agent-hub screen for it:

| Button | What happens | Where it runs |
| --- | --- | --- |
| Open dashboard | runs `ahub ui` in the selected folder; ahub opens its own browser. If ahub only prints a one-time link, the panel shows an "Open the link" button | a short-lived child of the plugin worker |
| Open console | Orca creates a terminal in that workspace running `'ahub' 'console'`; clicking again shows that terminal while it is open | a terminal you can see and close |
| Open family console | the same, running `'acon' 'ui'` | a terminal you can see and close |
| Show status | reads the project's public status once and shows counts and states: agent-hub version, tasks by state, each peer's state and queue, and **Orca agent here** on a peer that runs in one of this workspace's Orca panes | read-only, only when you click |
| Join agent launches | when enabled for this workspace, passes ahub's joined command and environment to Orca for Claude and Codex launches, keeping the launch's options | only for an opted-in, locally bound workspace |

It never approves, assigns, completes, retries, stops or upgrades anything, starts a hub, or writes
configuration. Those decisions stay in the screens it opens.

## Requirements

- **Orca desktop 1.4.252 or newer** on macOS. Other platforms are refused; see [Known limitations](#known-limitations).
- **agent-hub (`ahub`) installed** on the same Mac, on `PATH` or set in the plugin's "ahub executable" setting.
  Existing screens read only what the [companion CLI contract v2](contract/companion-cli-v2.json) lists; a
  hub on contract v1 works too, without the **Orca agent here** marker. Optional launch joining reads
  [contract v4](contract/companion-cli-v4.json) and needs ahub 0.58.0 or newer. See
  [COMPATIBILITY.md](COMPATIBILITY.md) for versions.
- **An agent-hub project** in the workspace's folder. The console, dashboard and status need its hub
  running (`ahub up`); the companion never starts one.
- `acon` installed, only for "Open family console".

## Install

Nothing installs or enables itself, and `ahub setup` never turns it on. Orca shows the access the plugin
asks for, and you approve it before it runs.

**From a Git URL**:

1. Open **Settings → Plugins**.
2. Choose **Add plugin → From a Git URL...** and enter `https://github.com/STAIxBWLB/ahub-orca#v0.2.2`.
   Keep `#v0.2.2` at the end so the release tag is installed.
3. Review and approve the **trusted worker** and the six capabilities Orca lists for v0.2.2. See
   [Access and privacy](#access-and-privacy) for what each capability allows.

Or from a terminal: `orca plugin install STAIxBWLB/ahub-orca@v0.2.2`. It stops at the approval
step and prints the fingerprint to approve.

**From a local checkout** (development, or before the first tag). Use an isolated Orca profile for a first run:

```sh
orca plugin validate .                     # offline check
orca plugin inspect .                      # the access it asks for and its content hash
orca plugin dev load .                     # prints the fingerprint and exits 3 until approved
orca plugin dev load . --approve <fingerprint>
```

It is not listed in a plugin catalog yet.

## Use

1. Open **agent-hub** from the layers icon in Orca's right sidebar.
2. Select a workspace: click its row, or move with the arrow keys and press Enter. The row shows its name,
   its branch when that differs from the name, its real folder (a long path cut at the start; hover the row for
   the full path) and host, and a **hub running** or **hub stopped** badge when the
   folder is an agent-hub project. With more than 8 workspaces, type in the filter box to narrow the list.
3. Choose **Open console**, **Open dashboard**, **Open family console** or **Show status**. These buttons and
   the result stay in view at the bottom of the panel, just above the help links, however long the list is.
4. To join new Claude or Codex launches to the hub, turn on **Join Claude and Codex launches to agent-hub
   for this workspace** after selecting it. It is off by default for every workspace. If ahub refuses the
   command, takes too long, or the workspace changes, Orca starts the agent as usual and the panel shows one
   notice. The companion passes the launch command through as one value; ahub decides whether it can
   preserve the command and its options.

Open console creates a new terminal in the background; select its tab to see it. Clicking Open console (or
Open family console) again shows the terminal it created, as long as that terminal is still open, instead of
opening a second one (Orca 1.4.259 or newer). "Refresh workspaces"
reads Orca's list again. Status is read only when you click; an old reading is marked stale and is not
refreshed for you.

Workspaces that cannot be opened on this Mac are folded under "N not available on this Mac", each with
its reason. When the fix is a command to run elsewhere, **Copy command** copies it. A setup problem (no
`ahub` found, or host settings that leave nothing openable) is shown once above the list with the
setting to change. **Help**, **Troubleshooting** and **Report an issue** at the bottom open this
repository's pages.

The panel remembers the workspace you chose last and selects it again when you reopen the panel, if Orca
still lists it with the same id, host, kind and folder. Orca's own workspace events (one created or
removed) redraw the list without reading `ahub`; your selection stays if that workspace is still there.
When Orca reports a focused workspace and exactly one row has its name and branch, that row is marked
**focused in Orca?** and is where Tab lands while nothing is selected. It is a hint: it never selects.

From the command palette, **agent-hub: Open console (remembered workspace)**, **Open dashboard** and
**Show status** act on the remembered workspace (Open console also on **Cmd+Alt+Shift+H**). Each checks the
workspace again first and runs nothing if it changed; a dashboard that needs a one-time link must be opened
from the panel, since a command cannot open a link.

## Settings

Under **Settings → Plugins → agent-hub**:

| Setting | Default | Set it when |
| --- | --- | --- |
| Other host ids that mean this Mac (`localHostIds`) | empty | usually never. Orca's own id for this machine, `local`, always counts. List any other ids that are this Mac, comma separated. A workspace on any other host is treated as remote and nothing is run for it here |
| Treat a missing host id as this Mac (`trustNullHostAsLocal`) | off | Orca leaves the host id empty and **all** your workspaces are on this Mac |
| ahub executable (`ahubPath`) | empty (uses `ahub` from `PATH`) | Orca's environment cannot find `ahub`. Give the absolute path to a file named `ahub` |

## Access and privacy

This build asks for six capabilities, and nothing else:

| Capability | Used for |
| --- | --- |
| `workspace:read` | listing Orca's workspaces, and checking that a console terminal it created is still open (`terminal.list`) |
| `workspace:write` | showing the selected workspace in Orca, and showing a console terminal it created again (`terminal.focus`) |
| `terminal:send` | creating the console terminal (Orca requires it for `terminal.create`) |
| `settings:own` | reading the three settings above |
| `storage:own` | remembering the selected workspace and each workspace's optional launch-join setting |
| `agent:read` | hearing Orca's agent status events, only to know which pane each agent runs in, for the **Orca agent here** marker |

- **Only workspace bindings and transient notices are kept.** The plugin's own storage holds the selected
  workspace and any launch-join opt-ins as id, host, kind and real folder, written only after the worker
  verifies them. The newest launch notice of each workspace stays in worker memory until a later launch there
  joins or its opt-in changes. No CLI output, launch
  command, one-time link, task text or credential is written to storage, a setting or the log. A one-time
  dashboard link is held in memory for at most 55 seconds, then dropped. The
  ids of the console terminals the plugin created are held in the plugin's memory until Orca stops it, and never
  written to its storage, settings or log. Orca's own audit log records the plugin's host calls, these ids included.
- **Status is a closed projection.** Only counts, ids and fixed state words are copied out of `ahub status --json`;
  no task title, peer activity line, notice, account label or path is read. A peer's Orca pane key is compared
  with the panes Orca reported in the selected workspace and never leaves the worker; which pane is in which
  workspace is held in the plugin's memory only.
- **Project badges read two fields.** When the list shows a workspace this Mac can open, the worker runs
  `ahub projects --json` once and reads only each project's folder and hub state; only the matched
  workspaces, as Orca listed them, and their states reach the panel, which badges a row only if it is still
  that same workspace. A list with nothing openable here runs nothing.
- **Selection is exact.** A workspace is chosen by Orca's workspace id, never by name or branch. Before every
  action the worker re-reads the list and requires the same id, host, kind and real folder; otherwise it
  refuses and runs nothing.
- **Launch joining stays opt-in.** The hook reads no launch setting until the launch has an exact workspace
  id and is for Claude or Codex. It runs no CLI command while joining is off, and it runs ahub only after
  the selected binding is verified as local. A second binding and opt-in read must still match after ahub
  answers before Orca receives the rewritten command.
- A trusted worker is full-access code once approved; Orca does not confine its files or child processes.
  Treat it as code you run.

## Troubleshooting

For panel actions, every refusal says what happened and nothing is run. A refused launch rewrite leaves
the launch unchanged, so Orca starts the agent as usual and the panel shows one notice.

| Code | The panel says | Do this |
| --- | --- | --- |
| `host_unknown` | Orca left this workspace's host id empty | if every workspace with an empty host id is on this Mac, turn on "Treat a missing host id as this Mac", then click Refresh workspaces. "Other host ids that mean this Mac" does not help here: it lists ids, and this row has none |
| `remote` | This workspace is on another host | copy the command shown (`cd '<folder>' && 'ahub' 'console'`) and run it in a terminal on that host |
| `cli_missing` | The ahub command was not found | set "ahub executable" to the absolute path of `ahub` |
| `invalid_setting` | A plugin setting is not valid | "ahub executable" must be an absolute path to a file named `ahub` |
| `cli_failed` | ahub did not succeed | start the project's hub with `ahub up` in a terminal, then try again |
| `cli_timeout` | ahub did not answer in time | check that `ahub status` answers in a terminal in the project, then try again |
| `cli_output_too_large` | ahub printed more than expected | run the same command (`ahub ui` or `ahub status`) in a terminal to see what it prints; the installed ahub may not match [COMPATIBILITY.md](COMPATIBILITY.md) |
| `unrecognized_output` | ahub answered in a form this companion does not recognize | run `ahub ui` in a terminal; check the ahub version against [COMPATIBILITY.md](COMPATIBILITY.md) |
| `not_offered` | This Orca does not offer what that needs | update Orca; until then, open a terminal in the workspace and run the command shown |
| `unsupported_platform` | This companion is not qualified on this operating system | open a terminal in the workspace and run `ahub console` |
| `missing` | That workspace is no longer in Orca's list | click Refresh workspaces and select it again |
| `changed` | That workspace changed (its id, host, kind or root) | select it again; if a folder link was re-pointed, check it first |
| `unreal_root` | The workspace's folder is not a real absolute folder on this Mac | check the workspace's folder in Orca; a missing or relative folder cannot be used |
| `inventory_unavailable` | Orca did not list its workspaces | close and reopen the panel; if it repeats, restart the plugin (`orca plugin restart <plugin key>`) |
| `truncated` | Orca's workspace list was cut short | click Refresh workspaces; if it repeats, report it with `orca plugin logs <plugin key>` |
| `malformed` | Orca returned a workspace this companion cannot read exactly | check that Orca matches [COMPATIBILITY.md](COMPATIBILITY.md); report it with `orca plugin logs <plugin key>` |
| `duplicate` | Two workspaces share one id | fix or remove the duplicate workspace in Orca, then click Refresh workspaces |
| `bad_request` | That request was not valid | reopen the panel; if it repeats, report it with `orca plugin logs <plugin key>` |
| status `offline` | No agent-hub is running for this project | run `ahub up` in the project |
| status `unavailable_version` | This project's agent-hub is too old | upgrade it with `ahub upgrade` |
| status `unknown` | The reading has no time | click Show status again |
| status `failed` | ahub did not answer the status request | run `ahub status` in a terminal in the project to see why |
| status `timeout` | ahub did not answer in time | as `cli_timeout` |
| status `too_large` | ahub printed more than expected | as `cli_output_too_large` |
| none | The companion did not answer | disable and re-enable the plugin in Settings → Plugins, then check `orca plugin logs <plugin key>` |

The plugin key is `local.agent-hub-companion` for a development folder and `<publisher>.agent-hub-companion` for an install.

## Uninstall

```sh
orca plugin disable <publisher>.agent-hub-companion     # keep it installed, turn it off
orca plugin uninstall <publisher>.agent-hub-companion   # remove it
orca plugin dev unload .                                # remove a development folder
```

Removing it stops no agent, removes no worktree, edits no hub state and restores no setting,
because it never changed any. Its own storage holds the remembered workspace and launch-join bindings
(id, host, kind and folder); what Orca does with a removed plugin's storage is Orca's.

## Known limitations

[`support-matrix.json`](support-matrix.json) gives each combination its own verdict. A combination becomes
`supported` only when its **person-run** receipt has been run. None has been run yet, so even macOS is
checked against fixtures only.

| Combination | Verdict | What happens | Receipt (person-run, NOT RUN) |
| --- | --- | --- | --- |
| `macos-local-desktop` | fixture only | everything above, checked against fixtures and real scripts | [native-receipt.md](native-receipt.md) |
| `macos-local-launch-join` | fixture only | launch rewriting is checked with a fake Orca host and ahub; no native launch has been run | [native-receipt.md](native-receipt.md) |
| `remote-workspace` | unsupported | refused before anything runs; you are shown `cd '<folder>' && 'ahub' 'console'`, with the workspace's folder there, to run on that host | [receipts/remote.md](receipts/remote.md) |
| `windows-desktop` | unsupported | every workspace is refused with `unsupported_platform` | [receipts/windows.md](receipts/windows.md) |
| `browser-or-mobile-client` | unsupported | no link is held or shown; it says to run `ahub ui` on the machine that runs the project | [receipts/browser-mobile.md](receipts/browser-mobile.md) |
| `linux-desktop` | unsupported | never exercised and not claimed | none |

- **Focus only for its own consoles.** Open console shows a console terminal again only if the plugin created
  it since Orca last started the plugin, it is still open, and the workspace is unchanged. A console you
  started yourself, or one from before Orca restarted or reloaded the plugin, is not found, so a new one is
  created. On Orca older than 1.4.259 (no terminal focus in its plugin API) every click creates a new one.
  The plugin never reads or types into a terminal.
- **No background CLI refresh.** Status and project badges are read only when you click or refresh; Orca's
  workspace events redraw only Orca's list. Agent status events can refresh the launch notice line, without
  running a command.
- **Launch joining needs ahub 0.58.0 or newer.** Older daemons and commands ahub cannot preserve start the
  agent as usual and leave a notice. Remote workspaces are out of scope.
- **Some worktree launches are not tied to their workspace.** Orca's launch hook names a worktree by an id
  `workspace.list` does not use; the companion ties the two only through the terminal Orca made for the
  launch. A launch without one starts as usual, without joining and without a notice.
- **Orca agent markers need an event.** A pane is known once its agent has reported a status change to Orca
  since the plugin's worker last started; until then its peer is not marked. The worker keeps this in memory
  only, so when Orca restarts it (including stopping an idle worker and starting it again for the panel) the
  markers return with each agent's next status change. Markers need Orca's host API 1.7 (its events name
  the workspace by the id the workspace list uses); on an older Orca no peer is marked. Checked against fixtures
  only until the native receipt is run.
- **The focused hint is a guess.** Orca's focus event names a workspace by display name and branch, not by
  id, so two rows with the same name and branch get no hint.

## More

- [docs/design.md](docs/design.md): the design and verification record (selection rules, status states,
  action counts, what is not proven).
- [COMPATIBILITY.md](COMPATIBILITY.md): Orca, ahub and contract versions.
- [RELEASE.md](RELEASE.md): how a version is released.
- [assets/SCREENSHOTS.md](assets/SCREENSHOTS.md): how the listing cover and screenshots are captured (person-run), with their provenance.
- [host-contract-v1.md](host-contract-v1.md): the frozen Orca host contract the companion is built on.

## License

[MIT](LICENSE)
