import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FakeOrcaCompanionHost } from "./helpers/orca-companion-host.ts";
import { FakeOrcaCompanionCli, type OrcaCompanionFixtureCliResponse } from "./fakes/orca-companion-cli.ts";

// @ts-ignore TS7016: plain JavaScript by design
const worker: any = await import("../src/worker.mjs");
const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

class StoreHost {
  readonly calls: { method: string; params?: any }[] = [];
  readonly store = new Map<string, unknown>();
  constructor(readonly fake: FakeOrcaCompanionHost, readonly terminals: Record<string, string[]>) {}
  has(method: string) { return method.startsWith("storage.") || method === "terminal.list" || this.fake.has(method); }
  async call(method: string, params?: any) {
    this.calls.push({ method, params: structuredClone(params) });
    if (method === "storage.get") return { value: this.store.has(params.key) ? structuredClone(this.store.get(params.key)) : null };
    if (method === "storage.set") { this.store.set(params.key, structuredClone(params.value)); return { ok: true }; }
    if (method === "terminal.list") return { terminals: (this.terminals[params.workspaceId] ?? []).map(id => ({ id })), truncated: false };
    return this.fake.call(method, params);
  }
}

const LAUNCH = {
  command: "/private/runtime /private/entry codex --model gpt-5 --resume 'session id'",
  env: { AGENTHUB_PROJECT_DIR: "/project", AGENTHUB_STATE_DIR: "/project/.agenthub", AGENTHUB_PEER_ID: "codex" },
};
const CLAUDE_LAUNCH = {
  command: "/private/runtime /private/entry claude --model opus",
  env: { AGENTHUB_PROJECT_DIR: "/project", AGENTHUB_STATE_DIR: "/project/.agenthub", AGENTHUB_PEER_ID: "claude" },
};
function setup(responses: OrcaCompanionFixtureCliResponse[] = [], extra: {
  hostId?: string;
  listId?: string;
  rawWorkspaceId?: string;
  terminalId?: string | null;
  terminals?: Record<string, string[]>;
  readSettings?: () => Promise<unknown>;
  spawnCli?: (call: any) => Promise<any>;
  now?: () => number;
  setTimeout?: typeof setTimeout;
  clearTimeout?: typeof clearTimeout;
} = {}) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "ahub-orca-launch-"))); dirs.push(base);
  const root = join(base, "project"), other = join(base, "other"); mkdirSync(root); mkdirSync(other);
  const hostId = extra.hostId ?? "local";
  const row = { id: extra.listId ?? "workspace-a", kind: "worktree", name: "workspace", path: root, branch: "main", hostId };
  const fake = new FakeOrcaCompanionHost({ offeredMethods: ["workspace.list"], surface: "worker",
    capabilities: ["workspace:read", "storage:own"], workspaces: [row] });
  const host = new StoreHost(fake, extra.terminals ?? { [row.id]: ["terminal-a"] });
  const cli = new FakeOrcaCompanionCli({ hostId, scripted: responses });
  const calls: any[] = [], logs: string[] = [];
  const spawnCli = extra.spawnCli ?? (async (call: any) => { calls.push({ ...call, argv: [...call.argv] }); return cli.run(call); });
  const instance = worker.createCompanion({
    host,
    readSettings: extra.readSettings ?? (async () => ({ localHostIds: "local" })),
    spawnCli,
    canonicalize: realpathSync,
    log: (line: string) => logs.push(line),
    ...(extra.now ? { now: extra.now } : {}),
    ...(extra.setTimeout ? { setTimeout: extra.setTimeout } : {}),
    ...(extra.clearTimeout ? { clearTimeout: extra.clearTimeout } : {}),
  });
  const snapshot = { id: row.id, hostId, root, kind: row.kind };
  const event = (over: Record<string, unknown> = {}) => ({
    agent: "codex", workspaceId: extra.rawWorkspaceId ?? row.id, workspaceKind: row.kind,
    ...(extra.terminalId === null ? {} : { terminalId: extra.terminalId ?? "terminal-a" }),
    command: "/opt/homebrew/bin/codex --model gpt-5 --resume 'session id'",
    env: { KEEP: "yes" }, ...over,
  });
  return { base, root, other, row, snapshot, fake, host, cli, calls, logs, instance, event };
}
const enable = (s: ReturnType<typeof setup>) => s.instance.handlers["join.set"]({ snapshot: s.snapshot, on: true });
const readNotice = (s: ReturnType<typeof setup>) => s.instance.handlers["join.get"]({ snapshot: s.snapshot });

test("AC1: opt-in off, unsupported kind, or missing exact workspace id runs no CLI command", async () => {
  const s = setup();
  expect(await s.instance.launch(s.event(), () => { throw Error("must pass unchanged"); })).toBeUndefined();
  expect(await s.instance.launch(s.event({ agent: "kimi" }), () => { throw Error("must pass unchanged"); })).toBeUndefined();
  expect(await s.instance.launch(s.event({ workspaceId: null }), () => { throw Error("must pass unchanged"); })).toBeUndefined();
  expect(s.calls).toEqual([]);
  expect(s.host.calls.map(call => call.method)).toEqual(["storage.get"]);
});

test("AC2: the original command is one --command argv item and ahub's launchLine is passed through by next", async () => {
  const s = setup([{ stdout: JSON.stringify(LAUNCH), exitCode: 0 }, { stdout: JSON.stringify(CLAUDE_LAUNCH), exitCode: 0 }]);
  expect(await enable(s)).toEqual({ ok: true, on: true });
  const continued: any[] = [];
  const result = await s.instance.launch(s.event(), (event: unknown) => { continued.push(event); return "continued"; });
  expect(result).toBe("continued");
  expect(continued).toHaveLength(1);
  expect(continued[0]).toEqual({
    ...s.event(),
    command: LAUNCH.command,
    env: { KEEP: "yes", ...LAUNCH.env },
  });
  expect(s.calls).toHaveLength(1);
  expect(s.calls[0].argv).toEqual([
    "launch-line", "codex", "--json", "--exec", "self", "--command",
    "/opt/homebrew/bin/codex --model gpt-5 --resume 'session id'",
  ]);
  expect(s.calls[0].cwd).toBe(s.root);
  expect(s.calls[0].timeoutMs).toBeGreaterThan(0);
  expect(s.calls[0].timeoutMs).toBeLessThanOrEqual(1500);
  const claudeEvent = s.event({ agent: "claude", command: "claude --model opus" });
  const claudeResult: any[] = [];
  await s.instance.launch(claudeEvent, (event: unknown) => claudeResult.push(event));
  expect(claudeResult).toEqual([{ ...claudeEvent, command: CLAUDE_LAUNCH.command, env: { KEEP: "yes", ...CLAUDE_LAUNCH.env } }]);
  expect(s.calls[1].argv).toEqual(["launch-line", "claude", "--json", "--exec", "self", "--command", "claude --model opus"]);
  expect(s.host.calls.filter(call => call.method === "workspace.list")).toHaveLength(5); // opt-in write and preflight/postflight for both launches
  expect(s.logs).toEqual(["join.set: ok", "launch.join: ok", "launch.join: ok"]);
});

test("AC2: a raw worktree id resolves to the opted-in workspace through Orca's exact terminal id", async () => {
  const s = setup([{ stdout: JSON.stringify(LAUNCH), exitCode: 0 }], {
    listId: "identity:repo-a:worktree-7",
    rawWorkspaceId: "worktree-7",
    terminalId: "terminal-a",
  });
  await enable(s);
  const rewritten: unknown[] = [];
  await s.instance.launch(s.event(), (event: unknown) => rewritten.push(event));
  expect(rewritten).toEqual([{ ...s.event(), command: LAUNCH.command, env: { KEEP: "yes", ...LAUNCH.env } }]);
  expect(s.host.calls.filter(call => call.method === "terminal.list").map(call => call.params)).toEqual([{ workspaceId: s.snapshot.id }]);
  expect(s.calls[0]!.cwd).toBe(s.root);
  expect((await readNotice(s)).notice).toBeUndefined();
});

test("a raw worktree id without a terminal match is not guessed from a name or path", async () => {
  const s = setup([{ stdout: JSON.stringify(LAUNCH), exitCode: 0 }], {
    listId: "identity:repo-a:worktree-7",
    rawWorkspaceId: "worktree-7",
    terminalId: "another-terminal",
  });
  await enable(s);
  expect(await s.instance.launch(s.event(), () => { throw Error("unmatched raw id was rewritten"); })).toBeUndefined();
  expect(s.calls).toEqual([]);
  expect(s.host.calls.filter(call => call.method === "terminal.list")).toHaveLength(1);
});

test("raw-id resolution uses the hook deadline and never starts ahub after terminal lookup times out", async () => {
  const s = setup([{ stdout: JSON.stringify(LAUNCH), exitCode: 0 }], {
    listId: "identity:repo-a:worktree-7",
    rawWorkspaceId: "worktree-7",
    terminalId: "terminal-a",
    setTimeout: ((callback: TimerHandler) => setTimeout(callback, 0)) as typeof setTimeout,
  });
  const originalCall = s.host.call.bind(s.host);
  s.host.call = (method: string, params?: any) => method === "terminal.list" ? new Promise(() => {}) : originalCall(method, params);
  await enable(s);
  expect(await s.instance.launch(s.event(), () => { throw Error("lookup timeout launch was rewritten"); })).toBeUndefined();
  expect(s.calls).toEqual([]);
});

test("AC3: refusal and stderr become one safe panel notice; stderr and command text never leave the worker", async () => {
  const s = setup([{ stdout: "", stderr: "running hub is older than 0.53.0; run ahub upgrade at /secret/project", exitCode: 1 }]);
  await enable(s);
  let continued = false;
  expect(await s.instance.launch(s.event(), () => { continued = true; })).toBeUndefined();
  expect(continued).toBe(false);
  expect(s.calls).toHaveLength(1);
  const notice = await readNotice(s);
  expect(notice.ok).toBe(true);
  expect(notice.notice).toContain("ahub did not accept this launch");
  expect(notice.notice).not.toContain("/secret/project");
  expect(notice.notice).not.toContain("codex --model");
  expect(s.logs.join("\n")).not.toMatch(/older than|secret|AGENTHUB|codex --model/);
});

for (const [name, response] of [
  ["timeout", { stdout: "", exitCode: null, timedOut: true }],
  ["out-of-contract JSON", { stdout: "not-json", exitCode: 0 }],
  ["blank command", { stdout: JSON.stringify({ ...LAUNCH, command: "  " }), exitCode: 0 }],
  ["non-string env value", { stdout: JSON.stringify({ ...LAUNCH, env: { ...LAUNCH.env, EXTRA: 1 } }), exitCode: 0 }],
  ["missing absolute project path", { stdout: JSON.stringify({ command: LAUNCH.command, env: { AGENTHUB_PROJECT_DIR: "relative", AGENTHUB_STATE_DIR: "/state" } }), exitCode: 0 }],
] as const) {
  test("AC3: " + name + " leaves the launch unchanged with one notice", async () => {
    const s = setup([response]);
    await enable(s);
    const continued: unknown[] = [];
    expect(await s.instance.launch(s.event(), (event: unknown) => continued.push(event))).toBeUndefined();
    expect(continued).toEqual([]);
    expect((await readNotice(s)).notice).toBeTypeOf("string");
  });
}

test("a launch whose merged env would pass Orca's 64-key limit is left unchanged with a notice", async () => {
  const s = setup([{ stdout: JSON.stringify(LAUNCH), exitCode: 0 }]);
  await enable(s);
  const crowded = Object.fromEntries(Array.from({ length: 62 }, (_, i) => ["OTHER_" + i, "x"]));
  const continued: unknown[] = [];
  expect(await s.instance.launch(s.event({ env: crowded }), (event: unknown) => continued.push(event))).toBeUndefined();
  expect(continued).toEqual([]);
  expect((await readNotice(s)).notice).toContain("too many environment variables");
});

test("AC3: only the newest notice is kept; it stays across reads and a joined launch or an opt-in change clears it", async () => {
  const s = setup([
    { stdout: "", stderr: "refusal", exitCode: 1 },
    { stdout: "", exitCode: null, timedOut: true },
    { stdout: JSON.stringify(LAUNCH), exitCode: 0 },
    { stdout: "", stderr: "refusal", exitCode: 1 },
  ]);
  await enable(s);
  await s.instance.launch(s.event(), () => {});
  await s.instance.launch(s.event(), () => {});
  expect((await readNotice(s)).notice).toContain("ahub did not answer in time");
  expect((await readNotice(s)).notice).toContain("ahub did not answer in time"); // a read does not acknowledge it
  await s.instance.launch(s.event(), () => "joined");
  expect((await readNotice(s)).notice).toBeUndefined();
  await s.instance.launch(s.event(), () => {});
  expect((await readNotice(s)).notice).toContain("did not accept");
  await enable(s);
  expect((await readNotice(s)).notice).toBeUndefined();
  expect(await s.instance.handlers["join.get"]({ snapshot: s.snapshot, shown: 1 })).toMatchObject({ ok: false });
});

test("a CLI run cut off by the hook deadline is noted as an ahub timeout, not a slow host", async () => {
  const s = setup([], {
    spawnCli: () => new Promise(() => {}),
    setTimeout: ((callback: TimerHandler) => setTimeout(callback, 0)) as typeof setTimeout,
  });
  await enable(s);
  expect(await s.instance.launch(s.event(), () => { throw Error("timed out launch was rewritten"); })).toBeUndefined();
  expect((await readNotice(s)).notice).toContain("ahub did not answer in time");
});

test("AC4: remote, changed binding and changed opt-in never receive a rewritten launch", async () => {
  const remote = setup();
  await enable(remote);
  remote.fake.setRoster([{ ...remote.row, hostId: "another-host" }]);
  expect(await remote.instance.launch(remote.event(), () => { throw Error("remote launch was rewritten"); })).toBeUndefined();
  expect(remote.calls).toEqual([]);

  const movedCalls: any[] = [];
  let movedFake: FakeOrcaCompanionHost, movedRow: any, movedOther: string;
  const moved = setup([], {
    spawnCli: async call => {
      movedCalls.push(call);
      movedFake.setRoster([{ ...movedRow, path: movedOther }]);
      return { stdout: JSON.stringify(LAUNCH), stderr: "", exitCode: 0, timedOut: false, truncated: false };
    },
  });
  movedFake = moved.fake; movedRow = moved.row; movedOther = moved.other;
  await enable(moved);
  expect(await moved.instance.launch(moved.event(), () => { throw Error("changed binding launch was rewritten"); })).toBeUndefined();
  expect(movedCalls).toHaveLength(1);
  expect((await readNotice(moved)).notice).toContain("workspace changed");

  const optedOutCalls: any[] = [];
  let optedOutHost: StoreHost;
  const optedOut = setup([], {
    spawnCli: async call => {
      optedOutCalls.push(call);
      optedOutHost.store.set("join", []);
      return { stdout: JSON.stringify(LAUNCH), stderr: "", exitCode: 0, timedOut: false, truncated: false };
    },
  });
  optedOutHost = optedOut.host;
  await enable(optedOut);
  expect(await optedOut.instance.launch(optedOut.event(), () => { throw Error("opted-out launch was rewritten"); })).toBeUndefined();
  expect(optedOutCalls).toHaveLength(1);
  expect((await readNotice(optedOut)).notice).toBeUndefined();
});

test("the settings and inventory reads share the hook budget with the CLI timeout, which leaves time for the recheck", async () => {
  let logicalNow = 0, budgetPhase = false;
  const s = setup([{ stdout: "", exitCode: null, timedOut: true }], {
    now: () => logicalNow,
    readSettings: async () => { if (budgetPhase) logicalNow += 350; return { localHostIds: "local" }; },
    setTimeout: ((callback: TimerHandler) => setTimeout(callback, 0)) as typeof setTimeout,
  });
  const originalCall = s.host.call.bind(s.host);
  s.host.call = async (method: string, params?: any) => {
    if (budgetPhase && method === "workspace.list") logicalNow += 450;
    return originalCall(method, params);
  };
  await enable(s);
  budgetPhase = true;
  await s.instance.launch(s.event(), () => { throw Error("timeout launch was rewritten"); });
  expect(s.calls[0].timeoutMs).toBe(1700 - 800 - 200);
  expect((await readNotice(s)).notice).toContain("ahub did not answer in time");
});

test("a hook read timeout passes through and records one notice without starting ahub", async () => {
  let hangNextRead = false;
  const s = setup([], {
    readSettings: () => {
      if (hangNextRead) { hangNextRead = false; return new Promise(() => {}); }
      return Promise.resolve({ localHostIds: "local" });
    },
    setTimeout: ((callback: TimerHandler) => setTimeout(callback, 0)) as typeof setTimeout,
  });
  await enable(s);
  hangNextRead = true;
  expect(await s.instance.launch(s.event(), () => { throw Error("timed out launch was rewritten"); })).toBeUndefined();
  expect(s.calls).toEqual([]);
  expect((await readNotice(s)).notice).toContain("did not answer the launch hook");
});
