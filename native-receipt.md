# Orca companion: native receipt (person-run leg)

**Status: NOT RUN.** This is the native open and disable receipt that #1198 O1 asks for. It cannot be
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
| 1 | `orca plugin validate .` and `orca plugin inspect .` | exit codes; the access shown matches README "Capabilities asked for" (yes / no) |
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
| 9 | Before disabling: note running agents, worktrees and open terminals (counts only) | agents ___; worktrees ___; terminals ___ |
| 10 | `orca plugin disable local.agent-hub-companion` | disabled (yes / no) |
| 11 | After disabling: same counts as step 9 | agents ___; worktrees ___; terminals ___; unchanged (yes / no) |
| 12 | With the plugin disabled, run `ahub console` and `ahub ui` yourself in a terminal in that workspace, and use Orca normally | both worked (yes / no); Orca unaffected (yes / no) |
| 13 | `orca plugin dev unload .` (or uninstall) | removed (yes / no); `orca plugin list` no longer shows it (yes / no) |
| 14 | `orca plugin logs local.agent-hub-companion` before removal | the log holds only lines like `entry.open: ok` and no path, name, link or output (yes / no) |
| 15 | Joining (#17), before step 10, with the project's hub running on agent-hub 0.53.0 or newer: start a Claude agent in the workspace from Orca's own new-agent action, with joining off | started unchanged (yes / no); `ahub status` lists no new peer for it (yes / no) |
| 16 | Turn on **Join Claude and Codex started here** for the selected workspace, then start a Claude agent from Orca again | the box stayed on (yes / no); `ahub status` lists the session as a peer (yes / no); **Show status** marks it **Orca agent here** (yes / no) |
| 17 | Stop the hub yourself (`ahub down`), start a Claude agent from Orca, then select the workspace again in the panel | the agent started as usual (yes / no); the panel showed one notice that it was not joined (yes / no) |
| 18 | Start a Claude agent from Orca in a second workspace where joining is off | started unchanged (yes / no) |
| 19 | Turn joining off, start a Claude agent from Orca | started unchanged (yes / no) |

## Terminal focus recheck (O4, person-run leg)

**Status: NOT RUN.** The 2026-11-09 read-only evidence recheck on Orca 1.4.254
left focus unsupported; no focus action was added. No terminal was switched or
driven and no plugin was loaded for that recheck. This is separate from the
native open/disable procedure above and is not native UX acceptance.

| Leg | Record |
| --- | --- |
| Exact plugin id to current same-host CLI handle mapping, workspace identity and runtime/incarnation freshness | NOT RUN; mapping unproven in installed declarations and CLI inventory |
| Focus the verified existing console in an isolated profile, without creation/replacement; count actions separately | NOT RUN; blocked until a safe mapping and guarded focus implementation exist |
| Stale, ambiguous and cross-host bindings retain the manual command and never switch another project's terminal | NOT RUN; no native focus implementation to exercise |

Use only an isolated profile and throwaway project for any later person-run
proof. Do not treat CLI inventory success as focus or UI proof. Record counts and
closed verdicts only, never terminal contents, paths, tickets or live identifiers.

## Result

- Who ran it and when: ___
- Isolation confirmed how: ___
- Overall: PASS / FAIL / PARTIAL, with the failing step numbers: ___
- Anything that surprised you: ___

The remote, Windows and mobile combinations are separate legs (O3) and are not covered here.
