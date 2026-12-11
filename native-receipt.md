# Orca companion: native receipt (person-run leg)

**Status: NOT RUN.** This is the native open, launch-join and disable receipt that #1198 O1 asks for. It cannot be
produced by code or by an agent: it needs a person to install the plugin into an **isolated** Orca
profile and use it. Until the fields below are filled in by that person, nothing in this repository
claims a native result, and the action counts in [README.md](README.md) are procedure counts only.

Do not use your everyday Orca profile for this. Do not record workspace names, folder paths, terminal
contents, one-time links or task text in this file: ids and counts only.

## Before you start (isolation)

1. Isolate a profile with a separate user-data directory. On Orca 1.4.290 (2026-12-05) `ORCA_USER_DATA_PATH`
   alone does not separate the app: the launch hands over to the running Orca. What worked is below: the app
   gets `--user-data-dir` and `ORCA_USER_DATA_PATH`, the CLI gets the same `ORCA_USER_DATA_PATH` and is called by
   its full path, and both run under `env -i`, because a terminal inside Orca carries `ORCA_USER_DATA_PATH` and
   other `ORCA_*` variables of the everyday Orca (the CLI also follows `ORCA_ENVIRONMENT` and `ORCA_PAIRING_CODE`
   when set). `ahub`'s folder stays on the app's `PATH`, or the panel cannot find `ahub`. The folder is set once
   and always quoted, so a path with spaces works:

   ```sh
   T="$(mktemp -d)" && [ -d "$T" ] || { echo "no throwaway folder: stop here"; T=""; }
   AHUB_DIR=""; AHUB="$(command -v ahub)" && AHUB_DIR="$(dirname "$AHUB"):" \
     || echo "ahub is not on PATH: fine for RELEASE.md step 6, but the panel steps below need it"
   # iorca refuses to run without the throwaway folder, so it can never reach the everyday Orca
   iorca() { [ -n "$T" ] && [ -d "$T" ] || { echo "iorca: no throwaway folder, nothing run"; return 1; }
     env -i HOME="$HOME" USER="$USER" LANG=en_US.UTF-8 PATH=/usr/bin:/bin ORCA_USER_DATA_PATH="$T" \
       /Applications/Orca.app/Contents/Resources/bin/orca "$@"; }
   if [ -n "$T" ]; then                               # nothing launches without the folder
     env -i HOME="$HOME" USER="$USER" LANG=en_US.UTF-8 PATH="${AHUB_DIR}/usr/bin:/bin" ORCA_USER_DATA_PATH="$T" \
       /Applications/Orca.app/Contents/MacOS/Orca --user-data-dir="$T" &
     ORCA_PID=$!                                      # that Orca's process id, for stopping it later
     for i in $(seq 1 60); do [ -f "$T/orca-runtime.json" ] && break; sleep 1; done   # wait until it is up
     iorca plugin list                                # only Orca's bundled plugins
   fi
   ```

   Use `iorca` for every `orca` command meant for the isolated instance, including RELEASE.md step 6. Confirm
   Orca shows none of your plugins or workspaces (first-run onboarding, `iorca plugin list` shows only bundled
   plugins), then continue. If you cannot confirm isolation, stop and record that here. In the steps below,
   every `orca` command runs as `iorca` (the `--version` in step 2 too). When done, stop that Orca with
   `kill "$ORCA_PID"`. Its terminal host can outlive it: list what still runs from the throwaway folder with
   `ps -axo pid=,args= | grep -F -- "$T/" | grep -v grep`, look at each line, and stop only those with `kill <pid>`.
2. Record: Orca version (`orca --version`), macOS version, ahub version (`ahub --version`).
3. Have an initialized project whose hub is running (`ahub up`), registered as a workspace in that profile.
   The companion starts nothing and bootstraps nothing.

## Steps and what to record

| # | Step | Record |
| --- | --- | --- |
| 1 | `orca plugin validate .` and `orca plugin inspect .` | exit codes; access matches README "Capabilities asked for" (yes / no); `agent:read` and `agent.status.changed` are listed; `agent.launch.before` is listed with pass-on-error and no new capability (yes / no; a local Orca CLI 1.4.304 run is in [receipts/2026-12-11-28-launch-join-inspect.md](receipts/2026-12-11-28-launch-join-inspect.md); CI runs the pinned CLI) |
| 2 | `orca plugin dev load .`, then `--approve <fingerprint>` | approval needed (yes / no); loaded (yes / no) |
| 3 | Leave both host settings at their defaults ("Other host ids that mean this Mac" empty, "Treat a missing host id as this Mac" off), and use a workspace whose host id is `local` (`orca host list --json` names this machine `local`). If the only local workspace has no host id (a project-group folder can be like that), turn on "Treat a missing host id as this Mac" and say so here | the host id of the workspace used is `local` or null (state which; record no other value) |
| 4 | Open the agent-hub panel | the workspace is listed and selectable (yes / no); a refusal sentence if not. A `local` workspace must be selectable with both settings at their defaults (#12) |
| 5 | Select the workspace, click **Open dashboard** | actions counted after selection: ___; browser opened by ahub (yes / no); a one-time link button appeared (yes / no); Orca consent prompt appeared (yes / no) |
| 6 | Click **Open console** | actions counted after selection, including selecting the new terminal tab: ___; the existing console is visible (yes / no) |
| 7 | Click **Open family console** | actions counted: ___; visible (yes / no) |
| 8 | Select a workspace, then in Orca rename or remove it (or re-point its folder) and click an entry | refused with a visible sentence (yes / no); nothing ran (yes / no) |
| 8a | Click **Show status** for the selected workspace (hub running) | the panel shows the version, task counts and peer states for the same project you selected (yes / no); no title, path or task text appears (yes / no) |
| 8b | Stop the hub yourself (`ahub down` or equivalent) and click **Show status** again | the panel says offline and names `ahub up` (yes / no); nothing was started (yes / no) |
| 8c | Leave a reading on screen for over a minute without clicking | it is labelled stale and nothing re-read it (yes / no) |
| 8d | With agent-hub 0.53.0 or newer, start an agent in that workspace with `ahub claude` in an Orca terminal, let it change state once, then click **Show status** | that peer is marked **Orca agent here** (yes / no); a peer started outside Orca is not (yes / no) |
| 8e | With ahub 0.58.0 or newer, leave launch joining off and start an agent from Orca; then select the same workspace, enable **Join Claude and Codex launches to agent-hub**, and start a new Claude or Codex agent from Orca with a normal model option | both agents start (yes / no); only the opted-in launch appears in `ahub status` as a peer (yes / no); the model option is preserved (yes / no); in a worktree workspace, the opted-in launch joined, or the panel showed a notice (joined / notice / neither); no command, path, prompt or peer id recorded |
| 9 | Before disabling: note running agents, worktrees and open terminals (counts only) | agents ___; worktrees ___; terminals ___ |
| 10 | `orca plugin disable local.agent-hub-companion` | disabled (yes / no) |
| 11 | After disabling: same counts as step 9 | agents ___; worktrees ___; terminals ___; unchanged (yes / no) |
| 12 | With the plugin disabled, run `ahub console` and `ahub ui` yourself in a terminal in that workspace, and use Orca normally | both worked (yes / no); Orca unaffected (yes / no) |
| 13 | `orca plugin dev unload .` (or uninstall) | removed (yes / no); `orca plugin list` no longer shows it (yes / no) |
| 14 | `orca plugin logs local.agent-hub-companion` before removal | the log holds only lines like `entry.open: ok` and no path, name, link or output (yes / no) |

## Terminal focus (person-run leg)

**Status: NOT RUN.** Use Orca 1.4.259 or newer (host API 1.7) and a plugin revision
that includes #19. Run this leg after steps 6 and 7, before disabling the plugin.
Use the same isolated profile and two selectable local demo workspaces. Call the
workspace used in steps 6 and 7 A, and the second workspace B. Record counts and
yes/no answers only.

| Step | What to do | Record |
| --- | --- | --- |
| F1 | In A, open another terminal yourself and leave it visible. With A selected in the panel, click **Open console** again. | The console from step 6 is shown (yes / no). The terminal you opened was focused by the click (yes / no, expected no). New terminals in A: ___ (expected 0). |
| F2 | Close the companion console in A. With A still selected, click **Open console** and select the new terminal tab. | A replacement console is visible (yes / no). New terminals in A: ___ (expected 1). |
| F3 | With the replacement console visible, click **Open family console**, then **Open console**. | The first click shows the family console from step 7 (yes / no). The second shows the replacement console from F2 (yes / no). New terminals in A: ___ (expected 0). |
| F4 | Select B and click **Open console**. Select its new console tab, then reselect A in the panel and click **Open console**. Compare B's terminals before and after the click for A. | The click for A shows the console from F2 (yes / no). B's console stayed open without being focused by that click (yes / no). New terminals in B after the click for A: ___ (expected 0). |

## Result

- Who ran it and when: ___
- Isolation confirmed how: ___
- Overall: PASS / FAIL / PARTIAL, with the failing step numbers: ___
- Anything that surprised you: ___

The remote, Windows and mobile combinations are separate legs (O3) and are not covered here.
