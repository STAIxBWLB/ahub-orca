import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FakeOrcaCompanionHost } from "./helpers/orca-companion-host.ts";
import { FakeOrcaCompanionCli, type OrcaCompanionFixtureCliResponse } from "./fakes/orca-companion-cli.ts";

// #17: the opt-in launch rewrite (agent.launch.before) and the pane markers, against a fake host, an in-memory store and a fake `ahub`. Nothing here reaches a real Orca or a real hub.
// @ts-ignore TS7016: untyped plain JavaScript by design
const worker: any = await import("../src/worker.mjs");
const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

class StoreHost {
  readonly calls: string[] = []; readonly store = new Map<string, unknown>();
  constructor(readonly fake: FakeOrcaCompanionHost) {}
  has(method: string) { return method.startsWith("storage.") || this.fake.has(method); }
  async call(method: string, params?: any) {
    this.calls.push(method);
    if (method === "storage.get") return { value: this.store.has(params.key) ? structuredClone(this.store.get(params.key)) : null };
    if (method === "storage.set") { this.store.set(params.key, structuredClone(params.value)); return { ok: true }; }
    return this.fake.call(method, params);
  }
}
const STATUS = (version: string, peers: Record<string, unknown> = {}) => ({ stdout: JSON.stringify({ version, projectId: "p", cwd: "/x", tasks: {}, peers, needs: { act: 0, watch: 0, state: "idle" } }), exitCode: 0 });
const LINE = { command: "ahub claude", env: { AGENTHUB_PROJECT_DIR: "/p", AGENTHUB_STATE_DIR: "/p/.agenthub", AGENTHUB_PEER_ID: "claude" } };
function setup(ahub: OrcaCompanionFixtureCliResponse[] = [], hostId = "local", extra: { settings?: Record<string, unknown>; now?: () => number } = {}) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "ahub-orca-launch-"))); dirs.push(base);
  const a = join(base, "a b"), b = join(base, "b"); mkdirSync(a); mkdirSync(b);
  const fake = new FakeOrcaCompanionHost({ offeredMethods: ["workspace.list"], surface: "worker", capabilities: ["workspace:read"],
    workspaces: [{ id: "ws-a", kind: "worktree", name: "a", path: a, branch: "main", hostId }, { id: "ws-b", kind: "folder", name: "b", path: b, branch: null, hostId }] });
  const host = new StoreHost(fake), cli = new FakeOrcaCompanionCli({ hostId, scripted: ahub }), logs: string[] = [];
  const port = async (call: any) => { const r = await cli.run(call); return { ...r, stderr: "", stderrSaysNoHub: r.stderr.startsWith("ahub: no hub running for ") }; };
  const instance = worker.createCompanion({ host, readSettings: async () => extra.settings ?? { localHostIds: "local" }, spawnCli: port, log: (l: string) => logs.push(l), now: extra.now });
  const event = (over: Record<string, unknown> = {}) => ({ agent: "claude", workspaceId: "ws-a", workspaceKind: "worktree", command: "claude", env: { KEEP: "1" }, ...over });
  return { a, b, host, cli, logs, instance, event, snapshot: { id: "ws-a", hostId, root: a, kind: "worktree" } };
}
const join_ = (s: ReturnType<typeof setup>) => s.instance.handlers["join.set"]({ snapshot: s.snapshot, on: true });

test("AC1: with joining off, every launch is passed on unchanged and nothing is run or even listed", async () => {
  const s = setup();
  for (const agent of ["claude", "codex", "kimi"]) expect(await s.instance.launch(s.event({ agent }))).toBeUndefined();
  expect(s.cli.calls).toEqual([]);
  expect(s.host.calls.filter(m => m !== "storage.get")).toEqual([]);
  expect(await s.instance.handlers["join.get"]({ snapshot: s.snapshot })).toEqual({ ok: true, on: false });
});

test("AC2: with joining on, a Claude or Codex launch carries the command and environment `ahub launch-line` printed, run in the workspace folder", async () => {
  const s = setup([STATUS("0.53.0"), { stdout: JSON.stringify(LINE), exitCode: 0 }, { stdout: JSON.stringify({ ...LINE, command: "ahub codex" }), exitCode: 0 }]);
  expect(await join_(s)).toEqual({ ok: true, on: true });
  expect(s.host.store.get("join")).toEqual([s.snapshot]);
  expect(await s.instance.launch(s.event())).toEqual({ command: "ahub claude", env: { KEEP: "1", ...LINE.env } });
  expect(await s.instance.launch(s.event({ agent: "codex", command: "'/usr/local/bin/codex'" }))).toMatchObject({ command: "ahub codex" });
  expect(s.cli.calls.map(c => [c.argv, c.cwd])).toEqual([[["status", "--json"], s.a], [["launch-line", "claude", "--json"], s.a], [["launch-line", "codex", "--json"], s.a]]);
  // Orca waits 2 s for a hook: the run is bounded well inside it
  expect(s.cli.calls[1]!.timeoutMs).toBeLessThan(2000);
  // only the opted-in workspace is rewritten; another workspace and an agent kind launch-line does not answer for are left alone
  expect(await s.instance.launch(s.event({ workspaceId: "ws-b" }))).toBeUndefined();
  expect(await s.instance.launch(s.event({ agent: "kimi" }))).toBeUndefined();
  expect(s.cli.calls).toHaveLength(3);
  expect(s.logs.filter(l => l.startsWith("launch."))).toEqual(["launch.join: ok", "launch.join: ok"]);
  expect(s.logs.join("\n")).not.toMatch(/ahub claude|AGENTHUB|\/p/);
  // turning it off needs no hub and stops the rewrite at once
  expect(await s.instance.handlers["join.set"]({ snapshot: s.snapshot, on: false })).toEqual({ ok: true, on: false });
  expect(await s.instance.launch(s.event())).toBeUndefined();
  expect(s.cli.calls).toHaveLength(3);
});

test("AC3: a failed, slow or unreadable `launch-line` leaves the launch unchanged and one notice, kept until the panel says it showed it", async () => {
  const cases: [OrcaCompanionFixtureCliResponse, string][] = [
    [{ stdout: "", stderr: "ahub: no hub running for /secret", exitCode: 1 }, "did not succeed"],
    [{ stdout: "", exitCode: 0, timedOut: true }, "did not answer in time"],
    [{ stdout: "not json", exitCode: 0 }, "does not recognize"],
    [{ stdout: JSON.stringify({ command: "ahub claude", env: { AGENTHUB_PROJECT_DIR: "/p" } }), exitCode: 0 }, "does not recognize"],
    [{ stdout: JSON.stringify({ ...LINE, command: "ahub claude\nrm -rf ~" }), exitCode: 0 }, "does not recognize"],
    [{ stdout: JSON.stringify({ ...LINE, env: { ...LINE.env, "BAD NAME": "x" } }), exitCode: 0 }, "does not recognize"],
  ];
  for (const [answer, words] of cases) {
    const s = setup([STATUS("0.53.0"), answer]);
    await join_(s);
    expect(await s.instance.launch(s.event())).toBeUndefined();
    const got = await s.instance.handlers["join.get"]({ snapshot: s.snapshot });
    expect(got.on).toBe(true); expect(got.notice).toContain(words); expect(got.notice).toContain("It started as usual.");
    expect(JSON.stringify(got) + s.logs.join("\n")).not.toContain("secret");
    // a reply the panel dropped (a newer selection) loses nothing: the notice is still there
    expect((await s.instance.handlers["join.get"]({ snapshot: s.snapshot })).noticeId).toBe(got.noticeId);
    // a stale acknowledgement clears nothing; the shown one clears it
    expect((await s.instance.handlers["join.get"]({ snapshot: s.snapshot, shown: got.noticeId + 1 })).notice).toBe(got.notice);
    expect((await s.instance.handlers["join.get"]({ snapshot: s.snapshot, shown: got.noticeId })).notice).toBeUndefined();
  }
});

test("an opt-in list the store could not read is never overwritten, and the hook then runs nothing", async () => {
  const s = setup([STATUS("0.53.0")]);
  s.host.store.set("join", [s.snapshot, { id: "ws-b", hostId: "local", root: s.b, kind: "folder" }]);
  const call = s.host.call.bind(s.host);
  s.host.call = async (method: string, params?: any) => { if (method === "storage.get") throw Object.assign(Error("x"), { code: "unavailable" }); return call(method, params); };
  expect(await s.instance.handlers["join.set"]({ snapshot: s.snapshot, on: false })).toMatchObject({ ok: false, refusal: "not_offered" });
  expect(await s.instance.handlers["join.get"]({ snapshot: s.snapshot })).toMatchObject({ ok: false, refusal: "not_offered" });
  expect(await s.instance.launch(s.event())).toBeUndefined();
  expect(s.host.store.get("join")).toHaveLength(2);
  expect(s.cli.calls).toEqual([]);
});

test("AC4: a remote workspace, a hub older than 0.53.0 and a stopped hub never get joining turned on, and a workspace that changed is never rewritten", async () => {
  const remote = setup([], "ssh:box");
  expect(await remote.instance.handlers["join.set"]({ snapshot: remote.snapshot, on: true })).toMatchObject({ ok: false, refusal: "remote" });
  // even a stored entry for a remote workspace is never acted on
  remote.host.store.set("join", [remote.snapshot]);
  expect(await remote.instance.launch(remote.event())).toBeUndefined();
  expect(remote.cli.calls).toEqual([]);
  const old = setup([STATUS("0.52.0")]);
  expect(await join_(old)).toMatchObject({ ok: false, refusal: "needs_v2" });
  expect(old.host.store.has("join")).toBe(false);
  const pre = setup([STATUS("0.53.0-rc.1")]);
  expect(await join_(pre)).toMatchObject({ ok: false, refusal: "needs_v2" });
  const down = setup([{ stdout: "", stderr: "ahub: no hub running for /x", exitCode: 1 }]);
  expect(await join_(down)).toMatchObject({ ok: false, refusal: "offline" });
  // an opted-in binding whose folder no longer matches is not the workspace the person chose
  const moved = setup([STATUS("0.53.0")]);
  await join_(moved);
  moved.host.store.set("join", [{ ...moved.snapshot, root: moved.b }]);
  expect(await moved.instance.launch(moved.event())).toBeUndefined();
  expect(moved.cli.calls).toHaveLength(1);
  // a workspace Orca does not list (a remote one's raw id is never a list id) matches nothing
  expect(await moved.instance.launch(moved.event({ workspaceId: "ssh:box::/a" }))).toBeUndefined();
  expect(await moved.instance.launch(moved.event({ workspaceId: null }))).toBeUndefined();
});

test("AC5: a peer Orca started is marked by its pane key in the selected workspace only, and neither the key nor any free text leaves", async () => {
  const peers = { claude: { state: "busy", queued: 0, orcaPaneKey: "tab-1:leaf-1", accountLabel: "work@example.com" }, codex: { state: "idle", queued: 1, orcaPaneKey: "tab-9:leaf-9" }, kimi: { state: "idle", queued: 0 } };
  const s = setup([STATUS("0.53.0", peers)]);
  s.instance.notePane({ workspaceId: "raw-a", workspaceListId: "ws-a", paneKey: "tab-1:leaf-1", state: "working", receivedAt: 1 });
  s.instance.notePane({ workspaceId: "ws-b", paneKey: "tab-9:leaf-9", state: "working", receivedAt: 1 });
  const reading = await s.instance.status({ snapshot: s.snapshot });
  expect(reading.peers).toEqual([
    { id: "claude", state: "busy", queued: 0, attached: true, orcaPane: true },
    { id: "codex", state: "idle", queued: 1, attached: true, orcaPane: false },
    { id: "kimi", state: "idle", queued: 0, attached: true },
  ]);
  expect(JSON.stringify(reading)).not.toMatch(/tab-|leaf-|example\.com/);
});

test("a configured ahub executable replaces only the bare `ahub` that starts the printed command", async () => {
  const real = { command: "ahub --project '/p q' claude", env: LINE.env };
  const s = setup([STATUS("0.53.0"), { stdout: JSON.stringify(real), exitCode: 0 }, { stdout: JSON.stringify({ ...real, command: "/opt/x/ahub --project '/p' claude" }), exitCode: 0 }],
    "local", { settings: { localHostIds: "local", ahubPath: "/Users/me/my tools/ahub" } });
  await join_(s);
  expect((await s.instance.launch(s.event())).command).toBe("'/Users/me/my tools/ahub' --project '/p q' claude");
  expect(s.cli.calls[1]!.executable).toBe("/Users/me/my tools/ahub");
  // a command that does not start with a bare `ahub` is passed as printed
  expect((await s.instance.launch(s.event())).command).toBe("/opt/x/ahub --project '/p' claude");
  // without the setting the printed command is passed as is
  const plain = setup([STATUS("0.53.0"), { stdout: JSON.stringify(real), exitCode: 0 }]);
  await join_(plain);
  expect((await plain.instance.launch(plain.event())).command).toBe(real.command);
});

test("a join read asked while a write is pending answers what the write left", async () => {
  const s = setup([STATUS("0.53.0")]);
  const writing = s.instance.handlers["join.set"]({ snapshot: s.snapshot, on: true });
  const reading = s.instance.handlers["join.get"]({ snapshot: s.snapshot });
  expect(await writing).toEqual({ ok: true, on: true });
  expect(await reading).toEqual({ ok: true, on: true });
});

test("the run is bounded from the hook's start: what the reads used is taken off, and too little left runs nothing and leaves a notice", async () => {
  let clock = 0, step = 0;
  const s = setup([STATUS("0.53.0"), { stdout: JSON.stringify(LINE), exitCode: 0 }], "local", { now: () => clock + step });
  await join_(s);
  clock = 10_000; step = 0;
  const call = s.host.call.bind(s.host);
  s.host.call = async (method: string, params?: any) => { if (method === "workspace.list") step = 600; return call(method, params); };
  expect(await s.instance.launch(s.event())).toMatchObject({ command: "ahub claude" });
  expect(s.cli.calls[1]!.timeoutMs).toBe(1_050); // 1.8 s budget, 0.6 s used by the reads, 0.15 s kept for the second check
  s.host.call = async (method: string, params?: any) => { if (method === "workspace.list") step = 1_600; return call(method, params); };
  step = 0;
  expect(await s.instance.launch(s.event())).toBeUndefined();
  expect(s.cli.calls).toHaveLength(2);
  expect((await s.instance.handlers["join.get"]({ snapshot: s.snapshot })).notice).toContain("did not answer in time");
});

test("a launch Orca gave its own options is passed on as it is, with a notice, and runs nothing", async () => {
  const s = setup([STATUS("0.53.0")]);
  await join_(s);
  for (const command of ["claude --model opus", "codex -c model_reasoning_effort=high", "claude --resume abc", "claude; rm -rf ~"]) expect(await s.instance.launch(s.event({ command }))).toBeUndefined();
  expect(s.cli.calls).toHaveLength(1);
  expect((await s.instance.handlers["join.get"]({ snapshot: s.snapshot })).notice).toContain("its own options");
});

test("an opt-out or a workspace change while ahub answers passes the launch on as it is", async () => {
  const s = setup([STATUS("0.53.0"), { stdout: JSON.stringify(LINE), exitCode: 0 }, { stdout: JSON.stringify(LINE), exitCode: 0 }]);
  await join_(s);
  const call = s.host.call.bind(s.host);
  // the person turns joining off while launch-line runs: the second store read sees it
  let gets = 0;
  s.host.call = async (method: string, params?: any) => { if (method === "storage.get" && ++gets === 2) s.host.store.set("join", []); return call(method, params); };
  expect(await s.instance.launch(s.event())).toBeUndefined();
  // the workspace's folder changes while launch-line runs: the second inventory read no longer binds the same way
  s.host.store.set("join", [s.snapshot]); gets = 0; let lists = 0;
  s.host.call = async (method: string, params?: any) => { const got: any = await call(method, params); return method === "workspace.list" && ++lists === 2 ? { ...got, workspaces: got.workspaces.map((w: any) => w.id === "ws-a" ? { ...w, path: s.b } : w) } : got; };
  expect(await s.instance.launch(s.event())).toBeUndefined();
  expect(s.cli.calls).toHaveLength(3);
});

test("a host read that stalls past the hook's deadline leaves a notice instead of nothing", async () => {
  const s = setup([STATUS("0.53.0")]);
  await join_(s);
  const call = s.host.call.bind(s.host);
  s.host.call = async (method: string, params?: any) => { if (method === "workspace.list") await new Promise(() => {}); return call(method, params); };
  const started = Date.now();
  expect(await s.instance.launch(s.event())).toBeUndefined();
  expect(Date.now() - started).toBeLessThan(2_000);
  expect((await s.instance.handlers["join.get"]({ snapshot: s.snapshot })).notice).toContain("did not answer the plugin in time");
});
