import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The contract copy (contract/companion-cli-v4.json, source in contract/SOURCE.md) is all this companion may assume about ahub's CLI.
// These tests hold the companion's own code to it: its shellQuote against the vectors, and every command, stderr prefix and status field its reader touches against the listed ones.
// @ts-ignore TS7016: untyped plain JavaScript by design
const companion: any = await import("../src/companion.mjs");
const ROOT = join(import.meta.dir, "..");
const contract = JSON.parse(readFileSync(join(ROOT, "contract/companion-cli-v4.json"), "utf8"));
const v2 = JSON.parse(readFileSync(join(ROOT, "contract/companion-cli-v2.json"), "utf8"));
const v1 = JSON.parse(readFileSync(join(ROOT, "contract/companion-cli-v1.json"), "utf8"));
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");

test("the v4 contract copy and its v0.58.0 provenance are exact", () => {
  expect(contract.contract).toBe("companion-cli");
  expect(contract.version).toBe(4);
  expect(contract.since).toBe("0.58.0");
  const source = readFileSync(join(ROOT, "contract/SOURCE.md"), "utf8");
  expect(source).toContain("56c1f94876dbe6cd5db88d78c3c3a65d41644f23");
  expect(source).toContain("9d96bc7acbf6a39eff01450708720608d0ef1645063f56ee39b4d8e538743230");
  expect(createHash("sha256").update(readFileSync(join(ROOT, "contract/companion-cli-v4.json"))).digest("hex"))
    .toBe("9d96bc7acbf6a39eff01450708720608d0ef1645063f56ee39b4d8e538743230");
});

test("v4 preserves the v2 paths apart from its documented launch-line extension", () => {
  // v1 stays supported: every v1 command and status path is still listed.
  expect(v1.version).toBe(1);
  for (const c of v1.commands) expect(contract.commands, JSON.stringify(c)).toContainEqual(c);
  for (const path of Object.keys(v1.status)) expect(contract.status[path], path).toEqual(v1.status[path]);
  expect(contract.noHub).toEqual(v1.noHub);
  // v4 changes only the launch-line argv grammar and tightens its command field to disallow blank output.
  expect(contract.contract).toBe(v2.contract);
  expect(contract.types).toEqual(v2.types);
  for (const c of v2.commands.filter((item: { reads?: string }) => item.reads !== "launchLine")) expect(contract.commands).toContainEqual(c);
  const launchCommand = contract.commands.find((item: { reads?: string }) => item.reads === "launchLine");
  expect(launchCommand.argv.join(" ")).toContain("launch-line <kind> --json");
  expect(launchCommand.argv.join(" ")).toContain("--command");
  expect(launchCommand.argv).toContain("--");
  expect(contract.noHub).toEqual(v2.noHub);
  expect(contract.status).toEqual(v2.status);
  expect(contract.projects).toEqual(v2.projects);
  expect(contract.shellQuote).toEqual(v2.shellQuote);
  expect(contract.launchLine.kinds).toEqual(v2.launchLine.kinds);
  expect(contract.launchLine.startsProcess).toBe(v2.launchLine.startsProcess);
  expect(contract.launchLine.response.command.type).toBe(v2.launchLine.response.command.type);
  expect(contract.launchLine.response.command.presence).toMatch(/never empty or blank/);
  for (const path of ["env", "env.AGENTHUB_PROJECT_DIR", "env.AGENTHUB_STATE_DIR"]) {
    expect(contract.launchLine.response[path], path).toEqual(v2.launchLine.response[path]);
  }
  expect(contract.launchLine.input["--command"].values).toMatch(/one launch command string/);
  expect(contract.launchLine.input["--exec"].values).toContain("self");
  expect(contract.launchLine.minDaemon).toBe("0.53.0");
  expect(contract.launchLine.refusals.exit).toBe(1);
  expect(contract.launchLine.refusals.stdout).toContain("empty for every refusal");
});

test("launchLine reads exactly the v4 response fields and passes non-contract shapes through", () => {
  const response = { command: "runtime /absolute/entry codex --model gpt-5", env: { AGENTHUB_PROJECT_DIR: "/project", AGENTHUB_STATE_DIR: "/state", AGENTHUB_PEER_ID: "codex" } };
  expect(companion.readLaunchLine(JSON.stringify(response))).toEqual(response);
  for (const invalid of [
    { ...response, command: " \n " },
    { command: response.command, env: { AGENTHUB_PROJECT_DIR: "relative", AGENTHUB_STATE_DIR: "/state" } },
    { command: response.command, env: { AGENTHUB_PROJECT_DIR: "/project" } },
    { command: response.command, env: [] },
    null,
  ]) expect(companion.readLaunchLine(JSON.stringify(invalid))).toBeUndefined();
});

test("shellQuote gives every golden vector of the contract", () => {
  expect(contract.shellQuote.length).toBeGreaterThanOrEqual(11);
  for (const vector of contract.shellQuote) expect(companion.shellQuote(vector.in), JSON.stringify(vector.in)).toBe(vector.out);
});

test("every ahub command the companion runs or types is a listed argv form", () => {
  const listed = (bin: string, argv: string[]) => contract.commands.some((c: { bin?: string; argv: string[] }) => (c.bin ?? "ahub") === bin && JSON.stringify(c.argv) === JSON.stringify(argv));
  // the status read and the projects read (#5 U3): fixed argvs run by the worker
  const worker = code(read("src/worker.mjs"));
  const run = [...worker.matchAll(/argv:\s*(\[[^\]]*\])/g)].filter(m => !/event\./.test(m[1]!)).map(m => JSON.parse(m[1]!.replace(/'/g, '"')) as string[]);
  expect(run).toEqual([["status", "--json"], ["projects", "--json"]]);
  expect(worker).toContain('argv: ["launch-line", event.agent, "--json", "--exec", "self", "--command", event.command]');
  expect(contract.commands.find((c: { reads?: string }) => c.reads === "launchLine")).toBeDefined();
  expect(contract.launchLine.input["--command"].effect).toContain("without expanding, evaluating or running");
  expect(contract.launchLine.input["--exec"].effect).toContain("self prints this ahub's runtime");
  for (const argv of run) expect(listed("ahub", argv), argv.join(" ")).toBe(true);
  // the entry points: the dashboard (CLI), the console and the family console (typed into a terminal)
  const source = code(read("src/companion.mjs"));
  expect(source).toContain('argv: ["ui"]');
  expect(source).toContain('argv: ["ahub", "console"]');
  expect(source).toContain('argv: ["acon", "ui"]');
  expect(listed("ahub", ["ui"])).toBe(true);
  expect(listed("ahub", ["console"])).toBe(true);
  expect(listed("acon", ["ui"])).toBe(true);
  // the companion never adds a flag or subcommand the contract does not list
  expect(source).not.toMatch(/--project|"projects"/);
});

test("the no-hub stderr prefix the worker tests for is the contract's, and exit code 1 is the one it relies on", () => {
  const prefix = /const NO_HUB_PREFIX = "([^"]+)"/.exec(read("src/worker.mjs"))?.[1];
  expect(prefix).toBe(contract.noHub.stderrPrefix);
  expect(contract.noHub.exitCode).toBe(1);
  expect(read("src/status.mjs")).toMatch(/exit 1/);
});

test("every status field the reader touches is a listed path, with a type that admits what the reader accepts", () => {
  const status = code(read("src/status.mjs"));
  const touched = new Set<string>();
  for (const m of status.matchAll(/\braw\.(\w+)/g)) touched.add(m[1]!);
  for (const m of status.matchAll(/\brow\.(\w+)/g)) touched.add(`peers.<id>.${m[1]}`);
  // a guard against the scan finding nothing: these are the paths the reader is known to use today
  expect([...touched].sort()).toEqual(["peers", "peers.<id>.attached", "peers.<id>.orcaPaneKey", "peers.<id>.queued", "peers.<id>.state", "tasks", "version"]);
  for (const path of touched) expect(contract.status[path], `${path} is not a listed status path`).toBeDefined();
  // the closed sets the reader recognises are exactly the contract's (it adds only `unknown` for a value outside them)
  // @ts-ignore TS7016: untyped plain JavaScript by design
  return import("../src/status.mjs").then((reader: any) => {
    expect(reader.PEER_STATES.filter((s: string) => s !== "unknown")).toEqual(contract.status["peers.<id>.state"].values);
    // `attached` is read as "false when the peer has no adapter, otherwise attached", which is how the contract states it
    expect(contract.status["peers.<id>.attached"].type).toBe("false");
    // the task states are read as any lowercase word, so a state the contract lists is always accepted
    for (const state of contract.status.tasks.values) expect(state).toMatch(/^[a-z_]{1,32}$/);
  });
});

test("every projects field the reader touches is a listed path, and its closed set is the contract's (#5 U3)", () => {
  const status = code(read("src/status.mjs"));
  const touched = new Set([...status.matchAll(/\bproject\.(\w+)/g)].map(m => `[].${m[1]}`));
  expect([...touched].sort()).toEqual(["[].root", "[].state"]);
  for (const path of touched) expect(contract.projects[path], `${path} is not a listed projects path`).toBeDefined();
  expect(contract.projects["[].state"].presence).toMatch(/running and stopped/);
  // @ts-ignore TS7016: untyped plain JavaScript by design
  return import("../src/status.mjs").then((reader: any) => expect(reader.HUB_STATES).toEqual(["running", "stopped"]));
});

test("the reader does not touch needs or any other path the contract lists but this companion does not use", () => {
  // only the readers in status.mjs see ahub's output (`.cwd` elsewhere is the spawn option), so a path used by a later change must be added to the lists above and to this scan's expectation
  expect(code(read("src/status.mjs"))).not.toMatch(/\.needs\b|\.projectId\b|\.cwd\b|\.needsReview\b|\.pullOnly\b|\.paused\b|\.stateDir\b|\.basePort\b|\.pid\b|\.instanceId\b/);
  // the worker hands parsed output to a reader and touches none of it itself
  expect(code(read("src/worker.mjs")) + code(read("src/companion.mjs"))).not.toMatch(/\bparsed\.|\blist\.[a-z]/);
});

