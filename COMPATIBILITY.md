# Compatibility

| Plugin | Orca (`engines.orca`) | Checked with Orca CLI | Platform | ahub CLI contract | ahub |
| --- | --- | --- | --- | --- | --- |
| 0.2.2 | `>=1.4.252` (console focus and markers need 1.4.259) | 1.4.255 (CI pin) | macOS, local workspaces | [companion-cli v2](contract/companion-cli-v2.json) | 0.53.0 or newer for markers; v1 remains compatible for the other features. Use plugin 0.2.1 or newer with ahub 0.57.0 and later for Show status (responses exceed 8 KiB). |
| 0.2.1 | `>=1.4.252` (console focus and markers need 1.4.259) | 1.4.255 (CI pin) | macOS, local workspaces | [companion-cli v2](contract/companion-cli-v2.json) | 0.53.0 or newer for markers; v1 remains compatible for the other features. Use plugin 0.2.1 or newer with ahub 0.57.0 and later for Show status (responses exceed 8 KiB). |
| 0.2.0 | `>=1.4.252` (console focus and markers need 1.4.259) | 1.4.255 (CI pin) | macOS, local workspaces | [companion-cli v2](contract/companion-cli-v2.json) | 0.53.0 or newer for markers; v1 remains compatible for the other features |
| 0.1.2 | `>=1.4.252` (console focus needs 1.4.259) | 1.4.255 (CI pin), 1.4.290 (local) | macOS, local workspaces | [companion-cli v1](contract/companion-cli-v1.json) | 0.37.0 (ships contract v1) and later v1 releases |
| 0.1.1 | `>=1.4.252` (console focus needs 1.4.259) | 1.4.255 (CI pin), 1.4.290 (local) | macOS, local workspaces | [companion-cli v1](contract/companion-cli-v1.json) | 0.37.0 (ships contract v1) and later v1 releases |
| 0.1.0 | `>=1.4.252` | 1.4.255 (CI pin) | macOS, local workspaces | [companion-cli v1](contract/companion-cli-v1.json) | 0.37.0 (ships contract v1) and later v1 releases |

- **Orca.** `engines.orca` is the oldest Orca the manifest may load on. CI runs `plugin validate`, `check` and
  `inspect` with the pinned CLI in `.github/workflows/ci.yml` (`ORCA_VERSION`). No version is claimed as
  natively verified until [native-receipt.md](native-receipt.md) is run.
- **ahub.** The companion reads only the commands and fields listed in the contract copy under `contract/`
  (source and hash in [contract/SOURCE.md](contract/SOURCE.md)). An older ahub that does not report a status
  field shows "unavailable version" in the status view instead of a wrong value. The open buttons use
  `ahub ui`, `ahub console` and `acon ui`, which predate the contract.
- **Optional launch join (#28, unreleased).** It reads companion-cli v4 and needs ahub 0.58.0 or newer.
  Older daemons refuse in ahub; Orca's original launch continues unchanged. The other features continue to
  use their listed v1/v2 contract paths.
- **Orca agent markers (#17, added in 0.2.0).** Use Orca's `agent.status.changed` event and its `workspaceListId`
  (host API 1.7); an older Orca loads the plugin but marks no peer, so `engines.orca` stays `>=1.4.252`, and ahub 0.53.0 or newer
  (contract v2 `peers.<id>.orcaPaneKey`); an older hub shows no marker.
- **Platforms.** Only `macos-local-desktop` is in scope, and it is checked against fixtures only. Every
  combination and its verdict is in [support-matrix.json](support-matrix.json).

A row is added for each released version. When `engines.orca` is raised, the previous row stays.
