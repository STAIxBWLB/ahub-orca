import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FakeOrcaCompanionHost } from "./helpers/orca-companion-host.ts";
import { FakeOrcaCompanionCli } from "./fakes/orca-companion-cli.ts";

// #17 T1: the status view marks hub peers that run in the selected workspace's Orca panes, matched by the pane key Orca's agent.status.changed events carry. Fixtures only.
// @ts-ignore TS7016: untyped plain JavaScript by design
const worker: any = await import("../src/worker.mjs");
const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

function setup(peers: Record<string, unknown>) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "ahub-orca-markers-"))); dirs.push(base);
  const a = join(base, "a"); mkdirSync(a);
  const fake = new FakeOrcaCompanionHost({ offeredMethods: ["workspace.list"], surface: "worker", capabilities: ["workspace:read"],
    workspaces: [{ id: "ws-a", kind: "worktree", name: "a", path: a, branch: "main", hostId: "local" }] });
  const status = JSON.stringify({ version: "0.53.0", projectId: "p", cwd: "/x", tasks: {}, peers, needs: { act: 0, watch: 0, state: "idle" } });
  const cli = new FakeOrcaCompanionCli({ hostId: "local", scripted: [{ stdout: status, exitCode: 0 }] });
  const port = async (call: any) => ({ ...(await cli.run(call)), stderr: "", stderrSaysNoHub: false });
  const instance = worker.createCompanion({ host: fake, readSettings: async () => ({ localHostIds: "local" }), spawnCli: port, log: () => {} });
  return { instance, snapshot: { id: "ws-a", hostId: "local", root: a, kind: "worktree" } };
}

test("AC5: a peer Orca started is marked by its pane key in the selected workspace only, and neither the key nor any free text leaves", async () => {
  const s = setup({ claude: { state: "busy", queued: 0, orcaPaneKey: "tab-1:leaf-1", accountLabel: "work@example.com" }, codex: { state: "idle", queued: 1, orcaPaneKey: "tab-9:leaf-9" }, kimi: { state: "idle", queued: 0 } });
  s.instance.notePane({ workspaceId: "raw-a", workspaceListId: "ws-a", paneKey: "tab-1:leaf-1", state: "working", receivedAt: 1 });
  s.instance.notePane({ workspaceId: "raw-b", workspaceListId: "ws-b", paneKey: "tab-9:leaf-9", state: "working", receivedAt: 1 });
  const reading = await s.instance.status({ snapshot: s.snapshot });
  expect(reading.peers).toEqual([
    { id: "claude", state: "busy", queued: 0, attached: true, orcaPane: true },
    { id: "codex", state: "idle", queued: 1, attached: true, orcaPane: false },
    { id: "kimi", state: "idle", queued: 0, attached: true },
  ]);
  expect(JSON.stringify(reading)).not.toMatch(/tab-|leaf-|example\.com/);
});

test("a pane that moved workspace, an event without a list id (before host API 1.7, or none) and a malformed event never mark a peer here", async () => {
  const s = setup({ claude: { state: "busy", queued: 0, orcaPaneKey: "p1" }, codex: { state: "busy", queued: 0, orcaPaneKey: "p2" }, pi: { state: "busy", queued: 0, orcaPaneKey: "x\ny" } });
  s.instance.notePane({ workspaceListId: "ws-a", paneKey: "p1", state: "working", receivedAt: 1 });
  s.instance.notePane({ workspaceListId: "ws-z", paneKey: "p1", state: "working", receivedAt: 2 });
  // a raw id equal to the list id still marks nothing: only workspaceListId names a workspace.list row
  s.instance.notePane({ workspaceId: "ws-a", paneKey: "p2", state: "working", receivedAt: 1 });
  for (const bad of [null, "x", { paneKey: 7 }, { paneKey: "x".repeat(3000), workspaceId: "ws-a" }]) s.instance.notePane(bad);
  const reading = await s.instance.status({ snapshot: s.snapshot });
  expect(reading.peers.map((p: any) => [p.id, p.orcaPane])).toEqual([["claude", false], ["codex", false], ["pi", undefined]]);
});

test("#31: an empty peer pane key produces no marker field", async () => {
  const s = setup({ claude: { state: "busy", queued: 0, orcaPaneKey: "" } });
  const reading = await s.instance.status({ snapshot: s.snapshot });
  expect(reading.peers).toEqual([{ id: "claude", state: "busy", queued: 0, attached: true }]);
});

test("#31: an empty pane event does not occupy the bounded pane cache", async () => {
  const s = setup({
    claude: { state: "busy", queued: 0, orcaPaneKey: "pane-0" },
    codex: { state: "idle", queued: 0, orcaPaneKey: "" },
  });
  // Fill the 1024-entry cache. Storing the empty key would evict the first valid pane.
  for (let i = 0; i < 1024; i++) {
    s.instance.notePane({ workspaceListId: "ws-a", paneKey: `pane-${i}` });
  }
  s.instance.notePane({ workspaceListId: "ws-a", paneKey: "" });
  const reading = await s.instance.status({ snapshot: s.snapshot });
  expect(reading.peers).toEqual([
    { id: "claude", state: "busy", queued: 0, attached: true, orcaPane: true },
    { id: "codex", state: "idle", queued: 0, attached: true },
  ]);
});
