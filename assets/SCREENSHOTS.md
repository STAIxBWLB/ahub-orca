# Listing assets: capture runbook and provenance

The plugin manifest can name a `cover` and up to six `screenshots`. They are not wired in
`orca-plugin.json` yet: they are added in a later change, only after the image files below exist in the
repository, because catalog CI reads them from the tagged commit.

Capturing needs the plugin **loaded and approved** in Orca. That is the person's step: an agent session
never passes `--approve` (see [AGENTS.md](../AGENTS.md) and [native-receipt.md](../native-receipt.md)).
Nothing here tags a release, adds the `orca-plugin` topic or lists the plugin.

## Requirements (Orca plugin-manifest reference)

| Asset | Rule |
| --- | --- |
| `cover` | 16:10, at least 800x500 |
| `screenshots` | at most 6, each at least 1280x800, optional `theme` (`light` or `dark`) |
| `icon` | already present: `assets/icon.png` |

`orca plugin shot` writes images in CSS pixels. A panel shot is only as large as the panel, so the
screenshots use `--window` (the whole Orca window, panel open). Size the Orca window to at least
1280x800 points before capturing, and check each file afterwards (`sips -g pixelWidth -g pixelHeight <file>`).

## Target files

| File | Panel state | Theme |
| --- | --- | --- |
| `assets/screenshot-list-light.png` | workspace list, nothing selected | light |
| `assets/screenshot-list-dark.png` | workspace list, nothing selected | dark |
| `assets/screenshot-status-light.png` | one row selected, Show status result visible | light |
| `assets/screenshot-status-dark.png` | one row selected, Show status result visible | dark |
| `assets/screenshot-refusal-light.png` | an unavailable remote row with its Copy command button | light |
| `assets/screenshot-refusal-dark.png` | an unavailable remote row with its Copy command button | dark |
| `assets/cover.png` | cropped or resized from `screenshot-status-light.png` to 1600x1000 (16:10) | light |

## Setup (once)

1. Use an **isolated Orca profile**, not your everyday one.
2. Create a **throwaway demo hub project** with neutral names, for example a folder `~/demo/ahub-demo`
   with `git init` and `ahub init`, and start only its hub daemon (`ahub up --no-agents --no-console`), so no agents or console add activity. Put in no real task text, peer
   names, paths or credentials. Add a second demo workspace for the list to look populated.
3. For the refusal state, add a demo workspace on a remote host. The panel lists it under the unavailable
   rows with its Copy command already shown. Check that command shows only demo paths.
4. Load the plugin from a checkout, in a terminal you run yourself:

   ```sh
   cd '/path/to/ahub-orca'
   orca plugin dev load .                         # prints the fingerprint
   orca plugin dev load . --approve '<fingerprint>'  # the person's step
   ```

5. Open the **agent-hub** panel in the right sidebar.

## Capture

The panel is an HTML panel, so `--act` is refused: set each state by hand in the panel, then hide or
minimize the Orca window (so `--theme` takes effect) and run the two commands for that state from the
checkout folder. Check `"themeApplied": true` and `"errors": []` in each JSON result.

Workspace list (nothing selected):

```sh
cd '/path/to/ahub-orca'
orca plugin shot . --window --theme light --out 'assets/screenshot-list-light.png' --json
orca plugin shot . --window --theme dark --out 'assets/screenshot-list-dark.png' --json
```

Selected row with status (select the demo project row, click **Show status**):

```sh
orca plugin shot . --window --theme light --out 'assets/screenshot-status-light.png' --json
orca plugin shot . --window --theme dark --out 'assets/screenshot-status-dark.png' --json
```

Refusal with Copy command (scroll so the unavailable remote demo row and its Copy command are in view; it cannot be selected and needs no click):

```sh
orca plugin shot . --window --theme light --out 'assets/screenshot-refusal-light.png' --json
orca plugin shot . --window --theme dark --out 'assets/screenshot-refusal-dark.png' --json
```

Cover (16:10, from the light status shot):

```sh
sips --cropToHeightWidth 800 1280 'assets/screenshot-status-light.png' --out 'assets/cover.png'
sips -z 1000 1600 'assets/cover.png'
sips -g pixelWidth -g pixelHeight assets/*.png
```

Before committing, look at every image: no real name, path, host or task text may appear.

## Provenance

Filled in by the person who captures. One row per file.

| File | Date | Orca version | Profile | Demo project |
| --- | --- | --- | --- | --- |
| | | | | |
